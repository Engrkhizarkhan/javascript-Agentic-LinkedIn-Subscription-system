import { GraphQLScalarType, Kind } from 'graphql';
import bcrypt from 'bcryptjs';
import { pubsub, EVENTS } from './index.js';
import directusClient from '../../services/directus.js';
import openaiService from '../../services/openai.js';
import linkedinService from '../../services/linkedin.js';
import cacheService from '../../services/cache.js';
import { generateToken, generateRefreshToken } from '../../middleware/auth.js';
import { AuthenticationError, AuthorizationError, NotFoundError, ValidationError } from '../../utils/errors.js';
import { TASK_STATUS, USER_ROLE } from '../../config/constants.js';
import config from '../../config/index.js';
import logger from '../../utils/logger.js';

/**
 * GraphQL Resolvers
 * Implementation of all GraphQL operations
 */

// Custom scalars
const DateTimeScalar = new GraphQLScalarType({
  name: 'DateTime',
  description: 'ISO-8601 DateTime',
  serialize(value) {
    return value instanceof Date ? value.toISOString() : value;
  },
  parseValue(value) {
    return new Date(value);
  },
  parseLiteral(ast) {
    if (ast.kind === Kind.STRING) {
      return new Date(ast.value);
    }
    return null;
  },
});

const JSONScalar = new GraphQLScalarType({
  name: 'JSON',
  description: 'JSON object',
  serialize(value) {
    return value;
  },
  parseValue(value) {
    return value;
  },
  parseLiteral(ast) {
    switch (ast.kind) {
      case Kind.STRING:
        return JSON.parse(ast.value);
      case Kind.OBJECT:
        return ast.fields.reduce((obj, field) => {
          obj[field.name.value] = JSONScalar.parseLiteral(field.value);
          return obj;
        }, {});
      default:
        return null;
    }
  },
});

// Helper to check authentication
function requireAuth(context) {
  if (!context.user) {
    throw new AuthenticationError('Authentication required');
  }
  return context.user;
}

// Helper to check admin role
function requireAdmin(context) {
  const user = requireAuth(context);
  if (user.role !== USER_ROLE.ADMIN) {
    throw new AuthorizationError('Admin access required');
  }
  return user;
}

const resolvers = {
  // Scalars
  DateTime: DateTimeScalar,
  JSON: JSONScalar,

  // Queries
  Query: {
    // Health
    health: async () => {
      const startTime = process.hrtime();
      const [openaiHealth, linkedinHealth, directusHealth] = await Promise.all([
        openaiService.healthCheck(),
        linkedinService.healthCheck(),
        directusClient.healthCheck(),
      ]);

      return {
        status: 'healthy',
        version: '1.0.0',
        uptime: process.uptime(),
        services: {
          database: 'healthy', // Simplified
          cache: 'healthy',
          openai: openaiHealth.status,
          linkedin: linkedinHealth.status,
          directus: directusHealth.status,
        },
      };
    },

    // Users
    me: async (_, __, context) => {
      const user = requireAuth(context);
      return directusClient.getUser(user.id);
    },

    user: async (_, { id }, context) => {
      requireAdmin(context);
      return directusClient.getUser(id);
    },

    users: async (_, { pagination }, context) => {
      requireAdmin(context);
      // Implementation would fetch users from Directus
      return [];
    },

    // Subscriptions
    subscription: async (_, { id }, context) => {
      const user = requireAuth(context);
      const subscription = await directusClient.getSubscription(id);
      
      if (!subscription) {
        throw new NotFoundError('Subscription');
      }

      // Check ownership
      if (user.role !== USER_ROLE.ADMIN && subscription.user !== user.id) {
        throw new AuthorizationError('Access denied');
      }

      return subscription;
    },

    subscriptions: async (_, { pagination }, context) => {
      requireAdmin(context);
      const items = await directusClient.getUserSubscriptions(null, pagination);
      return {
        items,
        total: items.length,
        page: pagination?.page || 1,
        limit: pagination?.limit || 20,
        hasMore: false,
      };
    },

    mySubscriptions: async (_, __, context) => {
      const user = requireAuth(context);
      return directusClient.getUserSubscriptions(user.id);
    },

    // Tasks
    task: async (_, { id }, context) => {
      const user = requireAuth(context);
      const task = await directusClient.getTask(id);

      if (!task) {
        throw new NotFoundError('Task');
      }

      // Check ownership through subscription
      if (user.role !== USER_ROLE.ADMIN) {
        const subscription = await directusClient.getSubscription(task.subscription);
        if (subscription.user !== user.id) {
          throw new AuthorizationError('Access denied');
        }
      }

      return task;
    },

    tasks: async (_, { filter, pagination }, context) => {
      const user = requireAuth(context);
      
      const filters = {
        ...filter,
        ...pagination,
      };

      // Non-admins can only see their own tasks
      if (user.role !== USER_ROLE.ADMIN) {
        filters.userId = user.id;
      }

      const items = await directusClient.getTasks(filters);
      return {
        items,
        total: items.length,
        page: pagination?.page || 1,
        limit: pagination?.limit || 20,
        hasMore: false,
      };
    },

    // LinkedIn
    linkedinAuthUrl: async () => {
      const state = Math.random().toString(36).substring(7);
      return {
        url: linkedinService.getAuthorizationUrl(state),
        state,
      };
    },

    linkedinProfile: async (_, { subscriptionId }, context) => {
      const user = requireAuth(context);
      const subscription = await directusClient.getSubscription(subscriptionId);

      if (!subscription) {
        throw new NotFoundError('Subscription');
      }

      if (user.role !== USER_ROLE.ADMIN && subscription.user !== user.id) {
        throw new AuthorizationError('Access denied');
      }

      if (!subscription.linkedin_access_token) {
        throw new ValidationError('LinkedIn not connected');
      }

      return linkedinService.getProfile(subscription.linkedin_access_token);
    },

    // AI
    trendingTopics: async (_, { industry }, context) => {
      requireAuth(context);
      return openaiService.getTrendingTopics(industry);
    },

    contentIdeas: async (_, { topic, count }, context) => {
      requireAuth(context);
      return openaiService.generateContentIdeas(topic, count);
    },

    // Logs
    logs: async (_, { taskId, level, pagination }, context) => {
      requireAuth(context);
      return directusClient.getLogs({ taskId, level, ...pagination });
    },
  },

  // Mutations
  Mutation: {
    // Auth
    register: async (_, { input }) => {
      const existing = await directusClient.getUserByEmail(input.email);
      if (existing) {
        throw new ValidationError('Email already registered');
      }

      const hashedPassword = await bcrypt.hash(input.password, config.security.bcryptRounds);
      const user = await directusClient.createUser({
        ...input,
        password: hashedPassword,
      });

      const accessToken = generateToken({
        userId: user.id,
        email: user.email,
        role: user.role,
      });

      const refreshToken = generateRefreshToken({ userId: user.id });

      return {
        accessToken,
        refreshToken,
        expiresIn: 604800, // 7 days
        user,
      };
    },

    login: async (_, { email, password }) => {
      const user = await directusClient.getUserByEmail(email);
      if (!user) {
        throw new AuthenticationError('Invalid credentials');
      }

      const validPassword = await bcrypt.compare(password, user.password);
      if (!validPassword) {
        throw new AuthenticationError('Invalid credentials');
      }

      const accessToken = generateToken({
        userId: user.id,
        email: user.email,
        role: user.role,
      });

      const refreshToken = generateRefreshToken({ userId: user.id });

      return {
        accessToken,
        refreshToken,
        expiresIn: 604800,
        user,
      };
    },

    refreshToken: async (_, { refreshToken }) => {
      // Verify and decode refresh token
      // Generate new tokens
      throw new Error('Not implemented');
    },

    logout: async (_, __, context) => {
      requireAuth(context);
      // Invalidate token (would need token blacklist)
      return true;
    },

    // Users
    updateUser: async (_, { id, input }, context) => {
      const user = requireAuth(context);
      
      if (user.role !== USER_ROLE.ADMIN && user.id !== parseInt(id)) {
        throw new AuthorizationError('Cannot update other users');
      }

      return directusClient.updateUser(id, input);
    },

    changePassword: async (_, { currentPassword, newPassword }, context) => {
      const user = requireAuth(context);
      const userData = await directusClient.getUser(user.id);

      const validPassword = await bcrypt.compare(currentPassword, userData.password);
      if (!validPassword) {
        throw new AuthenticationError('Current password is incorrect');
      }

      const hashedPassword = await bcrypt.hash(newPassword, config.security.bcryptRounds);
      await directusClient.updateUser(user.id, { password: hashedPassword });

      return true;
    },

    deleteUser: async (_, { id }, context) => {
      requireAdmin(context);
      // Implementation
      return true;
    },

    // Subscriptions
    createSubscription: async (_, { input }, context) => {
      const user = requireAuth(context);
      
      const subscription = await directusClient.createSubscription({
        ...input,
        user: user.id,
        linkedin_profile_url: input.linkedinProfileUrl,
      });

      return subscription;
    },

    updateSubscription: async (_, { id, input }, context) => {
      const user = requireAuth(context);
      const subscription = await directusClient.getSubscription(id);

      if (!subscription) {
        throw new NotFoundError('Subscription');
      }

      if (user.role !== USER_ROLE.ADMIN && subscription.user !== user.id) {
        throw new AuthorizationError('Access denied');
      }

      return directusClient.updateSubscription(id, input);
    },

    deleteSubscription: async (_, { id }, context) => {
      const user = requireAuth(context);
      const subscription = await directusClient.getSubscription(id);

      if (!subscription) {
        throw new NotFoundError('Subscription');
      }

      if (user.role !== USER_ROLE.ADMIN && subscription.user !== user.id) {
        throw new AuthorizationError('Access denied');
      }

      // Mark as cancelled instead of deleting
      await directusClient.updateSubscription(id, { status: 'cancelled' });
      return true;
    },

    connectLinkedIn: async (_, { subscriptionId, code }, context) => {
      const user = requireAuth(context);
      const subscription = await directusClient.getSubscription(subscriptionId);

      if (!subscription) {
        throw new NotFoundError('Subscription');
      }

      if (user.role !== USER_ROLE.ADMIN && subscription.user !== user.id) {
        throw new AuthorizationError('Access denied');
      }

      const tokens = await linkedinService.exchangeCodeForToken(code);

      return directusClient.updateSubscription(subscriptionId, {
        linkedin_access_token: tokens.accessToken,
        linkedin_refresh_token: tokens.refreshToken,
        linkedin_token_expires: new Date(Date.now() + tokens.expiresIn * 1000).toISOString(),
      });
    },

    // Tasks
    createTask: async (_, { input }, context) => {
      const user = requireAuth(context);
      const subscription = await directusClient.getSubscription(input.subscriptionId);

      if (!subscription) {
        throw new NotFoundError('Subscription');
      }

      if (user.role !== USER_ROLE.ADMIN && subscription.user !== user.id) {
        throw new AuthorizationError('Access denied');
      }

      const task = await directusClient.createTask({
        prompt: input.prompt,
        subscription: input.subscriptionId,
        metadata: input.metadata,
        priority: input.priority,
        scheduled_for: input.scheduledFor,
        status: TASK_STATUS.PENDING,
      });

      // Publish event for subscriptions
      pubsub.publish(EVENTS.TASK_CREATED, {
        taskCreated: task,
        subscriptionId: input.subscriptionId,
      });

      return task;
    },

    updateTask: async (_, { id, input }, context) => {
      const user = requireAuth(context);
      const task = await directusClient.getTask(id);

      if (!task) {
        throw new NotFoundError('Task');
      }

      const subscription = await directusClient.getSubscription(task.subscription);
      if (user.role !== USER_ROLE.ADMIN && subscription.user !== user.id) {
        throw new AuthorizationError('Access denied');
      }

      const updatedTask = await directusClient.updateTask(id, input);

      pubsub.publish(EVENTS.TASK_UPDATED, {
        taskUpdated: updatedTask,
        taskId: id,
      });

      return updatedTask;
    },

    cancelTask: async (_, { id }, context) => {
      const user = requireAuth(context);
      const task = await directusClient.getTask(id);

      if (!task) {
        throw new NotFoundError('Task');
      }

      if (task.status !== TASK_STATUS.PENDING) {
        throw new ValidationError('Can only cancel pending tasks');
      }

      return directusClient.updateTask(id, { status: TASK_STATUS.CANCELLED });
    },

    retryTask: async (_, { id }, context) => {
      const user = requireAuth(context);
      const task = await directusClient.getTask(id);

      if (!task) {
        throw new NotFoundError('Task');
      }

      if (task.status !== TASK_STATUS.FAILED) {
        throw new ValidationError('Can only retry failed tasks');
      }

      return directusClient.updateTask(id, { 
        status: TASK_STATUS.PENDING,
        result: null,
      });
    },

    deleteTask: async (_, { id }, context) => {
      requireAdmin(context);
      // Implementation
      return true;
    },

    // LinkedIn Actions
    createPost: async (_, { input }, context) => {
      const user = requireAuth(context);
      const subscription = await directusClient.getSubscription(input.subscriptionId);

      if (!subscription) {
        throw new NotFoundError('Subscription');
      }

      if (user.role !== USER_ROLE.ADMIN && subscription.user !== user.id) {
        throw new AuthorizationError('Access denied');
      }

      if (!subscription.linkedin_access_token) {
        throw new ValidationError('LinkedIn not connected');
      }

      const profile = await linkedinService.getProfile(subscription.linkedin_access_token);
      const authorUrn = `urn:li:person:${profile.id}`;

      const post = await linkedinService.createPost(
        subscription.linkedin_access_token,
        authorUrn,
        {
          content: input.content,
          visibility: input.visibility,
          type: input.type,
        }
      );

      pubsub.publish(EVENTS.POST_PUBLISHED, {
        postPublished: post,
        subscriptionId: input.subscriptionId,
      });

      return post;
    },

    engageWithPost: async (_, { input }, context) => {
      const user = requireAuth(context);
      const subscription = await directusClient.getSubscription(input.subscriptionId);

      if (!subscription || !subscription.linkedin_access_token) {
        throw new ValidationError('LinkedIn not connected');
      }

      const profile = await linkedinService.getProfile(subscription.linkedin_access_token);
      const actorUrn = `urn:li:person:${profile.id}`;

      switch (input.type) {
        case 'like':
          await linkedinService.likePost(
            subscription.linkedin_access_token,
            actorUrn,
            input.postUrn
          );
          break;
        case 'comment':
          await linkedinService.commentOnPost(
            subscription.linkedin_access_token,
            actorUrn,
            input.postUrn,
            input.content
          );
          break;
        default:
          throw new ValidationError('Invalid engagement type');
      }

      return true;
    },

    // AI Generation
    generateContent: async (_, { input }, context) => {
      requireAuth(context);
      return openaiService.generateLinkedInPost({
        topic: input.topic,
        tone: input.tone,
        targetAudience: input.targetAudience,
        keywords: input.keywords,
        maxLength: input.maxLength,
        includeHashtags: input.includeHashtags,
        includeCallToAction: input.includeCallToAction,
      });
    },

    analyzeContent: async (_, { input }, context) => {
      requireAuth(context);
      const analysis = await openaiService.analyzeContent(input.content);
      return {
        score: analysis.score,
        readability: analysis.readability,
        engagementPotential: analysis.engagement_potential,
        sentiment: analysis.sentiment,
        strengths: analysis.strengths,
        improvements: analysis.improvements,
        optimizedVersion: analysis.optimized_version,
        hashtagSuggestions: analysis.hashtag_suggestions,
      };
    },

    generateAndPost: async (_, { subscriptionId, input }, context) => {
      const user = requireAuth(context);
      const subscription = await directusClient.getSubscription(subscriptionId);

      if (!subscription || !subscription.linkedin_access_token) {
        throw new ValidationError('LinkedIn not connected');
      }

      // Generate content
      const generated = await openaiService.generateLinkedInPost(input);
      
      // Create post
      const profile = await linkedinService.getProfile(subscription.linkedin_access_token);
      const authorUrn = `urn:li:person:${profile.id}`;

      let content = generated.post;
      if (generated.hashtags?.length > 0) {
        content += '\n\n' + generated.hashtags.map(h => h.startsWith('#') ? h : `#${h}`).join(' ');
      }

      const post = await linkedinService.createPost(
        subscription.linkedin_access_token,
        authorUrn,
        { content }
      );

      pubsub.publish(EVENTS.POST_PUBLISHED, {
        postPublished: post,
        subscriptionId,
      });

      return post;
    },
  },

  // Subscriptions (GraphQL real-time)
  Subscription: {
    taskCreated: {
      subscribe: (_, { subscriptionId }) => {
        return pubsub.asyncIterator([EVENTS.TASK_CREATED]);
      },
    },
    taskUpdated: {
      subscribe: (_, { taskId }) => {
        return pubsub.asyncIterator([EVENTS.TASK_UPDATED]);
      },
    },
    taskCompleted: {
      subscribe: (_, { subscriptionId }) => {
        return pubsub.asyncIterator([EVENTS.TASK_COMPLETED]);
      },
    },
    postPublished: {
      subscribe: (_, { subscriptionId }) => {
        return pubsub.asyncIterator([EVENTS.POST_PUBLISHED]);
      },
    },
    engagementReceived: {
      subscribe: (_, { subscriptionId }) => {
        return pubsub.asyncIterator([EVENTS.ENGAGEMENT_RECEIVED]);
      },
    },
  },

  // Field resolvers
  User: {
    subscriptions: async (user) => {
      return directusClient.getUserSubscriptions(user.id);
    },
  },

  Subscription: {
    user: async (subscription) => {
      return directusClient.getUser(subscription.user);
    },
    tasks: async (subscription) => {
      return directusClient.getTasks({ subscriptionId: subscription.id });
    },
    stats: async (subscription) => {
      const tasks = await directusClient.getTasks({ subscriptionId: subscription.id });
      return {
        totalTasks: tasks.length,
        completedTasks: tasks.filter(t => t.status === TASK_STATUS.COMPLETED).length,
        failedTasks: tasks.filter(t => t.status === TASK_STATUS.FAILED).length,
        totalPosts: 0, // Would need to track posts
        totalEngagements: 0,
      };
    },
  },

  Task: {
    subscription: async (task) => {
      return directusClient.getSubscription(task.subscription);
    },
    logs: async (task) => {
      return directusClient.getLogs({ taskId: task.id });
    },
  },

  Log: {
    task: async (log) => {
      if (!log.task) return null;
      return directusClient.getTask(log.task);
    },
  },
};

export default resolvers;
