import rateLimit from 'express-rate-limit';
import config from '../config/index.js';
import { RateLimitError } from '../utils/errors.js';
import logger from '../utils/logger.js';

/**
 * Rate Limiting Middleware
 * Provides configurable rate limiting for API protection
 */

/**
 * Create a rate limiter with custom options
 * @param {Object} options - Rate limiter options
 * @returns {Function} Express rate limit middleware
 */
export function createRateLimiter(options = {}) {
  const defaultOptions = {
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.maxRequests,
    skipSuccessfulRequests: config.rateLimit.skipSuccessfulRequests,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      // Use user ID if authenticated, otherwise IP
      return req.user?.id || req.ip;
    },
    handler: (req, res, next, options) => {
      logger.warn({
        type: 'rate_limit_exceeded',
        ip: req.ip,
        userId: req.user?.id,
        path: req.path,
        limit: options.max,
        windowMs: options.windowMs,
      });

      throw new RateLimitError('Too many requests, please try again later', {
        retryAfter: Math.ceil(options.windowMs / 1000),
      });
    },
    skip: (req) => {
      // Skip rate limiting for health checks
      return req.path === '/health' || req.path === '/metrics';
    },
  };

  return rateLimit({ ...defaultOptions, ...options });
}

/**
 * Default API rate limiter
 * 100 requests per 15 minutes
 */
export const apiRateLimiter = createRateLimiter();

/**
 * Strict rate limiter for authentication endpoints
 * 5 requests per 15 minutes
 */
export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  message: 'Too many authentication attempts',
});

/**
 * Rate limiter for AI generation endpoints
 * 10 requests per minute
 */
export const aiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 10,
  message: 'Too many AI generation requests',
});

/**
 * Rate limiter for LinkedIn API endpoints
 * 30 requests per hour (to respect LinkedIn API limits)
 */
export const linkedinRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 30,
  message: 'LinkedIn API rate limit exceeded',
});

/**
 * Rate limiter for webhook endpoints
 * 1000 requests per minute (for high-volume webhook delivery)
 */
export const webhookRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 1000,
  skipSuccessfulRequests: true,
});

/**
 * Dynamic rate limiter based on subscription plan
 */
export function planBasedRateLimiter() {
  return (req, res, next) => {
    const planLimits = {
      free: 10,
      basic: 50,
      professional: 200,
      enterprise: 1000,
    };

    const plan = req.user?.subscription?.plan || 'free';
    const limit = planLimits[plan] || planLimits.free;

    return createRateLimiter({
      max: limit,
      windowMs: 60 * 60 * 1000, // 1 hour
      message: `Rate limit exceeded for ${plan} plan`,
    })(req, res, next);
  };
}

export default {
  createRateLimiter,
  apiRateLimiter,
  authRateLimiter,
  aiRateLimiter,
  linkedinRateLimiter,
  webhookRateLimiter,
  planBasedRateLimiter,
};
