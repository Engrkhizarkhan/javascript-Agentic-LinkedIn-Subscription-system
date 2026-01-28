import cors from 'cors';
import config from '../config/index.js';
import logger from '../utils/logger.js';

/**
 * CORS Middleware Configuration
 * Provides secure Cross-Origin Resource Sharing configuration
 */

const allowedOrigins = config.cors.origins;

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) {
      return callback(null, true);
    }

    if (allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
      callback(null, true);
    } else {
      logger.warn({
        type: 'cors_blocked',
        origin,
        allowedOrigins,
      });
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: config.cors.credentials,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'X-CSRF-Token',
    'X-Request-ID',
    'Accept',
    'Origin',
  ],
  exposedHeaders: [
    'X-Request-ID',
    'X-RateLimit-Limit',
    'X-RateLimit-Remaining',
    'X-RateLimit-Reset',
  ],
  maxAge: 86400, // 24 hours
  preflightContinue: false,
  optionsSuccessStatus: 204,
};

/**
 * Create CORS middleware
 * @returns {Function} Express CORS middleware
 */
export function createCorsMiddleware() {
  return cors(corsOptions);
}

/**
 * Strict CORS for sensitive endpoints
 */
export function strictCors() {
  return cors({
    ...corsOptions,
    origin: (origin, callback) => {
      // In production, only allow specific origins for sensitive endpoints
      if (config.isProduction) {
        if (!origin || !allowedOrigins.includes(origin)) {
          return callback(new Error('Not allowed'));
        }
      }
      callback(null, true);
    },
  });
}

export default createCorsMiddleware;
