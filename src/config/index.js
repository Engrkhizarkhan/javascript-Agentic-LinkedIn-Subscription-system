import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../../.env') });

/**
 * Application configuration object
 * Centralized configuration management with validation
 */
const config = {
  // Environment
  env: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development',
  isTest: process.env.NODE_ENV === 'test',

  // Server
  server: {
    port: parseInt(process.env.PORT, 10) || 8000,
    host: process.env.HOST || '0.0.0.0',
    apiVersion: process.env.API_VERSION || 'v1',
  },

  // Security
  security: {
    jwtSecret: process.env.JWT_SECRET || 'fallback-secret-change-me',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
    csrfSecret: process.env.CSRF_SECRET || 'fallback-csrf-secret',
    encryptionKey: process.env.ENCRYPTION_KEY || 'fallback-encryption-key-32ch',
    bcryptRounds: 12,
  },

  // CORS
  cors: {
    origins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
    credentials: true,
  },

  // Database
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    name: process.env.DB_NAME || 'agentic_linkedin',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    ssl: process.env.DB_SSL === 'true',
    pool: {
      min: parseInt(process.env.DB_POOL_MIN, 10) || 2,
      max: parseInt(process.env.DB_POOL_MAX, 10) || 10,
    },
  },

  // Redis
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseInt(process.env.REDIS_DB, 10) || 0,
  },

  // Directus
  directus: {
    url: process.env.DIRECTUS_URL || 'http://localhost:8055',
    adminEmail: process.env.DIRECTUS_ADMIN_EMAIL,
    adminPassword: process.env.DIRECTUS_ADMIN_PASSWORD,
    staticToken: process.env.DIRECTUS_STATIC_TOKEN,
  },

  // OpenAI
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
    model: process.env.OPENAI_MODEL || 'gpt-4-turbo-preview',
    embeddingModel: process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small',
    maxTokens: parseInt(process.env.OPENAI_MAX_TOKENS, 10) || 4096,
    temperature: parseFloat(process.env.OPENAI_TEMPERATURE) || 0.7,
  },

  // LinkedIn
  linkedin: {
    clientId: process.env.LINKEDIN_CLIENT_ID,
    clientSecret: process.env.LINKEDIN_CLIENT_SECRET,
    callbackUrl: process.env.LINKEDIN_CALLBACK_URL,
    scopes: process.env.LINKEDIN_SCOPES?.split(',') || ['r_liteprofile', 'r_emailaddress', 'w_member_social'],
    maxPostsPerDay: parseInt(process.env.LINKEDIN_MAX_POSTS_PER_DAY, 10) || 5,
    minPostInterval: parseInt(process.env.LINKEDIN_MIN_POST_INTERVAL, 10) || 14400000, // 4 hours
  },

  // MCP Server
  mcp: {
    port: parseInt(process.env.MCP_PORT, 10) || 8080,
    maxConnections: parseInt(process.env.MCP_MAX_CONNECTIONS, 10) || 1000,
    heartbeatInterval: parseInt(process.env.MCP_HEARTBEAT_INTERVAL, 10) || 30000,
  },

  // GraphQL
  graphql: {
    path: process.env.GRAPHQL_PATH || '/graphql',
    subscriptionsPath: process.env.GRAPHQL_SUBSCRIPTIONS_PATH || '/graphql/subscriptions',
    introspection: process.env.GRAPHQL_INTROSPECTION !== 'false',
    playground: process.env.GRAPHQL_PLAYGROUND !== 'false',
  },

  // Cache
  cache: {
    defaultTtl: parseInt(process.env.CACHE_DEFAULT_TTL, 10) || 3600,
    maxSize: parseInt(process.env.CACHE_MAX_SIZE, 10) || 10000,
    embeddingsTtl: parseInt(process.env.EMBEDDINGS_CACHE_TTL, 10) || 86400,
  },

  // Rate Limiting
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 900000, // 15 minutes
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10) || 100,
    skipSuccessfulRequests: process.env.RATE_LIMIT_SKIP_SUCCESSFUL_REQUESTS === 'true',
  },

  // Logging
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    format: process.env.LOG_FORMAT || 'pretty',
  },

  // Monitoring
  monitoring: {
    healthCheckPath: process.env.HEALTH_CHECK_PATH || '/health',
    metricsEnabled: process.env.METRICS_ENABLED !== 'false',
    metricsPath: process.env.METRICS_PATH || '/metrics',
  },

  // Task Processing
  taskProcessing: {
    interval: parseInt(process.env.TASK_PROCESSING_INTERVAL, 10) || 5000,
    maxRetries: parseInt(process.env.TASK_MAX_RETRIES, 10) || 3,
    retryDelay: parseInt(process.env.TASK_RETRY_DELAY, 10) || 60000,
  },
};

/**
 * Validate required configuration
 */
export function validateConfig() {
  const required = [];

  if (config.isProduction) {
    if (!config.security.jwtSecret || config.security.jwtSecret.includes('fallback')) {
      required.push('JWT_SECRET');
    }
    if (!config.openai.apiKey) {
      required.push('OPENAI_API_KEY');
    }
    if (!config.linkedin.clientId) {
      required.push('LINKEDIN_CLIENT_ID');
    }
    if (!config.linkedin.clientSecret) {
      required.push('LINKEDIN_CLIENT_SECRET');
    }
    if (!config.directus.staticToken) {
      required.push('DIRECTUS_STATIC_TOKEN');
    }
  }

  if (required.length > 0) {
    throw new Error(`Missing required environment variables: ${required.join(', ')}`);
  }

  return true;
}

export default config;
