/**
 * Application Constants
 * Centralized constant definitions for the entire application
 */

// Task Statuses
export const TASK_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
};

// Subscription Plans
export const SUBSCRIPTION_PLAN = {
  FREE: 'free',
  BASIC: 'basic',
  PROFESSIONAL: 'professional',
  ENTERPRISE: 'enterprise',
};

// Subscription Status
export const SUBSCRIPTION_STATUS = {
  ACTIVE: 'active',
  PAUSED: 'paused',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
};

// User Roles
export const USER_ROLE = {
  ADMIN: 'admin',
  USER: 'user',
  API: 'api',
  VIEWER: 'viewer',
};

// Log Levels
export const LOG_LEVEL = {
  DEBUG: 'debug',
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error',
  FATAL: 'fatal',
};

// LinkedIn Post Types
export const LINKEDIN_POST_TYPE = {
  TEXT: 'text',
  IMAGE: 'image',
  VIDEO: 'video',
  ARTICLE: 'article',
  DOCUMENT: 'document',
};

// LinkedIn Engagement Types
export const LINKEDIN_ENGAGEMENT_TYPE = {
  LIKE: 'like',
  COMMENT: 'comment',
  SHARE: 'share',
  FOLLOW: 'follow',
};

// MCP Message Types
export const MCP_MESSAGE_TYPE = {
  REQUEST: 'request',
  RESPONSE: 'response',
  NOTIFICATION: 'notification',
  ERROR: 'error',
  HEARTBEAT: 'heartbeat',
};

// MCP Agent Types
export const MCP_AGENT_TYPE = {
  CONTENT_GENERATOR: 'content_generator',
  ENGAGEMENT_ANALYZER: 'engagement_analyzer',
  SCHEDULER: 'scheduler',
  ANALYTICS: 'analytics',
  ORCHESTRATOR: 'orchestrator',
};

// Cache Keys
export const CACHE_KEY = {
  USER: 'user',
  TASK: 'task',
  SUBSCRIPTION: 'subscription',
  EMBEDDING: 'embedding',
  LINKEDIN_PROFILE: 'linkedin_profile',
  TRENDING_TOPICS: 'trending_topics',
};

// API Error Codes
export const ERROR_CODE = {
  // Authentication Errors (1xxx)
  UNAUTHORIZED: 'AUTH_001',
  INVALID_TOKEN: 'AUTH_002',
  TOKEN_EXPIRED: 'AUTH_003',
  INVALID_CREDENTIALS: 'AUTH_004',
  
  // Authorization Errors (2xxx)
  FORBIDDEN: 'AUTHZ_001',
  INSUFFICIENT_PERMISSIONS: 'AUTHZ_002',
  
  // Validation Errors (3xxx)
  VALIDATION_ERROR: 'VAL_001',
  INVALID_INPUT: 'VAL_002',
  MISSING_REQUIRED_FIELD: 'VAL_003',
  
  // Resource Errors (4xxx)
  NOT_FOUND: 'RES_001',
  ALREADY_EXISTS: 'RES_002',
  CONFLICT: 'RES_003',
  
  // External Service Errors (5xxx)
  OPENAI_ERROR: 'EXT_001',
  LINKEDIN_ERROR: 'EXT_002',
  DIRECTUS_ERROR: 'EXT_003',
  
  // Rate Limiting (6xxx)
  RATE_LIMIT_EXCEEDED: 'RATE_001',
  QUOTA_EXCEEDED: 'RATE_002',
  
  // Internal Errors (9xxx)
  INTERNAL_ERROR: 'INT_001',
  SERVICE_UNAVAILABLE: 'INT_002',
  DATABASE_ERROR: 'INT_003',
};

// HTTP Status Codes
export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  ACCEPTED: 202,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
};

// Subscription Plan Limits
export const PLAN_LIMITS = {
  [SUBSCRIPTION_PLAN.FREE]: {
    postsPerDay: 1,
    tasksPerMonth: 10,
    aiGenerationsPerMonth: 5,
    analyticsRetentionDays: 7,
  },
  [SUBSCRIPTION_PLAN.BASIC]: {
    postsPerDay: 3,
    tasksPerMonth: 50,
    aiGenerationsPerMonth: 25,
    analyticsRetentionDays: 30,
  },
  [SUBSCRIPTION_PLAN.PROFESSIONAL]: {
    postsPerDay: 5,
    tasksPerMonth: 200,
    aiGenerationsPerMonth: 100,
    analyticsRetentionDays: 90,
  },
  [SUBSCRIPTION_PLAN.ENTERPRISE]: {
    postsPerDay: 10,
    tasksPerMonth: -1, // Unlimited
    aiGenerationsPerMonth: -1, // Unlimited
    analyticsRetentionDays: 365,
  },
};

// Default Values
export const DEFAULTS = {
  PAGINATION_LIMIT: 20,
  MAX_PAGINATION_LIMIT: 100,
  TASK_TIMEOUT_MS: 300000, // 5 minutes
  WEBHOOK_TIMEOUT_MS: 30000, // 30 seconds
  LINKEDIN_POST_MAX_LENGTH: 3000,
};

export default {
  TASK_STATUS,
  SUBSCRIPTION_PLAN,
  SUBSCRIPTION_STATUS,
  USER_ROLE,
  LOG_LEVEL,
  LINKEDIN_POST_TYPE,
  LINKEDIN_ENGAGEMENT_TYPE,
  MCP_MESSAGE_TYPE,
  MCP_AGENT_TYPE,
  CACHE_KEY,
  ERROR_CODE,
  HTTP_STATUS,
  PLAN_LIMITS,
  DEFAULTS,
};
