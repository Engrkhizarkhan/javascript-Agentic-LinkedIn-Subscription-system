import Joi from 'joi';
import { TASK_STATUS, SUBSCRIPTION_PLAN, SUBSCRIPTION_STATUS, USER_ROLE, LINKEDIN_POST_TYPE, DEFAULTS } from '../config/constants.js';

/**
 * Validation Schemas
 * Joi-based validation schemas for API request validation
 */

// Common schemas
const idSchema = Joi.number().integer().positive();
const uuidSchema = Joi.string().uuid({ version: 'uuidv4' });
const emailSchema = Joi.string().email().lowercase().trim();
const passwordSchema = Joi.string().min(8).max(128).pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/);
const urlSchema = Joi.string().uri({ scheme: ['http', 'https'] });

// Pagination schema
export const paginationSchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(DEFAULTS.MAX_PAGINATION_LIMIT).default(DEFAULTS.PAGINATION_LIMIT),
  sortBy: Joi.string().default('created_at'),
  sortOrder: Joi.string().valid('asc', 'desc').default('desc'),
});

// User schemas
export const userSchemas = {
  create: Joi.object({
    email: emailSchema.required(),
    password: passwordSchema.required(),
    firstName: Joi.string().min(1).max(100).trim(),
    lastName: Joi.string().min(1).max(100).trim(),
    role: Joi.string().valid(...Object.values(USER_ROLE)).default(USER_ROLE.USER),
  }),

  update: Joi.object({
    email: emailSchema,
    firstName: Joi.string().min(1).max(100).trim(),
    lastName: Joi.string().min(1).max(100).trim(),
    role: Joi.string().valid(...Object.values(USER_ROLE)),
  }).min(1),

  login: Joi.object({
    email: emailSchema.required(),
    password: Joi.string().required(),
  }),

  changePassword: Joi.object({
    currentPassword: Joi.string().required(),
    newPassword: passwordSchema.required(),
    confirmPassword: Joi.string().valid(Joi.ref('newPassword')).required()
      .messages({ 'any.only': 'Passwords do not match' }),
  }),
};

// Subscription schemas
export const subscriptionSchemas = {
  create: Joi.object({
    name: Joi.string().min(1).max(255).trim().required(),
    linkedinProfileUrl: urlSchema.required()
      .pattern(/linkedin\.com/)
      .messages({ 'string.pattern.base': 'Must be a valid LinkedIn profile URL' }),
    plan: Joi.string().valid(...Object.values(SUBSCRIPTION_PLAN)).default(SUBSCRIPTION_PLAN.FREE),
    status: Joi.string().valid(...Object.values(SUBSCRIPTION_STATUS)).default(SUBSCRIPTION_STATUS.ACTIVE),
  }),

  update: Joi.object({
    name: Joi.string().min(1).max(255).trim(),
    linkedinProfileUrl: urlSchema
      .pattern(/linkedin\.com/)
      .messages({ 'string.pattern.base': 'Must be a valid LinkedIn profile URL' }),
    plan: Joi.string().valid(...Object.values(SUBSCRIPTION_PLAN)),
    status: Joi.string().valid(...Object.values(SUBSCRIPTION_STATUS)),
  }).min(1),
};

// Task schemas
export const taskSchemas = {
  create: Joi.object({
    prompt: Joi.string().min(10).max(10000).trim().required(),
    subscriptionId: idSchema.required(),
    metadata: Joi.object().default({}),
    priority: Joi.number().integer().min(1).max(10).default(5),
    scheduledFor: Joi.date().iso().greater('now'),
  }),

  update: Joi.object({
    status: Joi.string().valid(...Object.values(TASK_STATUS)),
    result: Joi.string().max(50000),
    metadata: Joi.object(),
    priority: Joi.number().integer().min(1).max(10),
  }).min(1),

  query: paginationSchema.keys({
    status: Joi.string().valid(...Object.values(TASK_STATUS)),
    subscriptionId: idSchema,
    fromDate: Joi.date().iso(),
    toDate: Joi.date().iso().greater(Joi.ref('fromDate')),
  }),
};

// LinkedIn post schemas
export const linkedinSchemas = {
  post: Joi.object({
    content: Joi.string().min(1).max(DEFAULTS.LINKEDIN_POST_MAX_LENGTH).trim().required(),
    type: Joi.string().valid(...Object.values(LINKEDIN_POST_TYPE)).default(LINKEDIN_POST_TYPE.TEXT),
    visibility: Joi.string().valid('PUBLIC', 'CONNECTIONS').default('PUBLIC'),
    mediaUrls: Joi.array().items(urlSchema).max(10),
    hashtags: Joi.array().items(Joi.string().pattern(/^#?[\w]+$/)).max(30),
    scheduledFor: Joi.date().iso().greater('now'),
  }),

  engagement: Joi.object({
    postUrn: Joi.string().required(),
    type: Joi.string().valid('like', 'comment', 'share').required(),
    content: Joi.string().max(1250).when('type', {
      is: 'comment',
      then: Joi.required(),
      otherwise: Joi.forbidden(),
    }),
  }),
};

// AI generation schemas
export const aiSchemas = {
  generateContent: Joi.object({
    prompt: Joi.string().min(10).max(5000).trim().required(),
    type: Joi.string().valid('post', 'comment', 'article').default('post'),
    tone: Joi.string().valid('professional', 'casual', 'inspirational', 'educational').default('professional'),
    targetAudience: Joi.string().max(500),
    keywords: Joi.array().items(Joi.string().max(50)).max(10),
    maxLength: Joi.number().integer().min(100).max(DEFAULTS.LINKEDIN_POST_MAX_LENGTH).default(1500),
    includeHashtags: Joi.boolean().default(true),
    includeCallToAction: Joi.boolean().default(true),
  }),

  analyzeContent: Joi.object({
    content: Joi.string().min(1).max(10000).required(),
    aspects: Joi.array().items(
      Joi.string().valid('engagement', 'sentiment', 'readability', 'seo', 'suggestions')
    ).default(['engagement', 'suggestions']),
  }),
};

// Webhook schemas
export const webhookSchemas = {
  create: Joi.object({
    url: urlSchema.required(),
    events: Joi.array().items(
      Joi.string().valid('task.completed', 'task.failed', 'post.published', 'engagement.received')
    ).min(1).required(),
    secret: Joi.string().min(16).max(256),
    active: Joi.boolean().default(true),
  }),

  update: Joi.object({
    url: urlSchema,
    events: Joi.array().items(
      Joi.string().valid('task.completed', 'task.failed', 'post.published', 'engagement.received')
    ).min(1),
    secret: Joi.string().min(16).max(256),
    active: Joi.boolean(),
  }).min(1),
};

/**
 * Validate request data against a schema
 * @param {Object} schema - Joi schema
 * @param {string} property - Request property to validate ('body', 'query', 'params')
 * @returns {Function} Express middleware
 */
export function validate(schema, property = 'body') {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[property], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const details = error.details.map((detail) => ({
        field: detail.path.join('.'),
        message: detail.message,
      }));

      return res.status(400).json({
        error: {
          code: 'VAL_001',
          message: 'Validation failed',
          details,
          timestamp: new Date().toISOString(),
        },
      });
    }

    req[property] = value;
    next();
  };
}

export default {
  paginationSchema,
  userSchemas,
  subscriptionSchemas,
  taskSchemas,
  linkedinSchemas,
  aiSchemas,
  webhookSchemas,
  validate,
};
