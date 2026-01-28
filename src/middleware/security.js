import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import config from '../config/index.js';
import logger from '../utils/logger.js';

/**
 * Security Middleware Collection
 * Comprehensive security middleware for enterprise-grade protection
 */

/**
 * Helmet configuration for HTTP security headers
 */
export const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", ...config.cors.origins],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: true,
  crossOriginOpenerPolicy: true,
  crossOriginResourcePolicy: { policy: 'same-site' },
  dnsPrefetchControl: { allow: false },
  frameguard: { action: 'deny' },
  hidePoweredBy: true,
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
  ieNoOpen: true,
  noSniff: true,
  originAgentCluster: true,
  permittedCrossDomainPolicies: { permittedPolicies: 'none' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xssFilter: true,
});

/**
 * Request ID middleware
 * Adds unique request ID for tracing
 */
export function requestId(req, res, next) {
  req.id = req.headers['x-request-id'] || uuidv4();
  res.setHeader('X-Request-ID', req.id);
  next();
}

/**
 * Request logging middleware
 */
export function requestLogger(req, res, next) {
  const startTime = Date.now();

  // Log request
  logger.info({
    type: 'request',
    requestId: req.id,
    method: req.method,
    path: req.path,
    query: req.query,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });

  // Log response on finish
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    const level = res.statusCode >= 400 ? 'warn' : 'info';

    logger[level]({
      type: 'response',
      requestId: req.id,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration,
    });
  });

  next();
}

/**
 * CSRF protection middleware
 */
export function csrfProtection(req, res, next) {
  // Skip CSRF for safe methods
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  // Skip for API key authenticated requests
  if (req.isServiceCall) {
    return next();
  }

  const csrfToken = req.headers['x-csrf-token'] || req.body?._csrf;
  const sessionCsrf = req.cookies?.csrfToken;

  if (!csrfToken || csrfToken !== sessionCsrf) {
    logger.warn({
      type: 'csrf_validation_failed',
      requestId: req.id,
      ip: req.ip,
      path: req.path,
    });

    return res.status(403).json({
      error: {
        code: 'CSRF_INVALID',
        message: 'Invalid CSRF token',
        timestamp: new Date().toISOString(),
      },
    });
  }

  next();
}

/**
 * Generate CSRF token
 */
export function generateCsrfToken(req, res, next) {
  if (!req.cookies?.csrfToken) {
    const token = uuidv4();
    res.cookie('csrfToken', token, {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: 'strict',
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
    });
  }
  next();
}

/**
 * Sanitize request body to prevent NoSQL injection
 */
export function sanitizeInput(req, res, next) {
  const sanitize = (obj) => {
    if (typeof obj !== 'object' || obj === null) return obj;

    for (const key in obj) {
      if (key.startsWith('$') || key.includes('.')) {
        delete obj[key];
      } else if (typeof obj[key] === 'object') {
        obj[key] = sanitize(obj[key]);
      }
    }
    return obj;
  };

  if (req.body) {
    req.body = sanitize(req.body);
  }
  if (req.query) {
    req.query = sanitize(req.query);
  }

  next();
}

/**
 * IP whitelist middleware for admin endpoints
 */
export function ipWhitelist(allowedIps) {
  return (req, res, next) => {
    const clientIp = req.ip || req.connection.remoteAddress;

    if (allowedIps.includes(clientIp) || allowedIps.includes('*')) {
      return next();
    }

    logger.warn({
      type: 'ip_blocked',
      ip: clientIp,
      path: req.path,
    });

    return res.status(403).json({
      error: {
        code: 'IP_BLOCKED',
        message: 'Access denied from this IP address',
        timestamp: new Date().toISOString(),
      },
    });
  };
}

/**
 * Request size limiter
 */
export function requestSizeLimiter(maxSize = '10mb') {
  return (req, res, next) => {
    const contentLength = parseInt(req.headers['content-length'], 10);
    const maxBytes = typeof maxSize === 'string' 
      ? parseInt(maxSize) * (maxSize.includes('mb') ? 1024 * 1024 : maxSize.includes('kb') ? 1024 : 1)
      : maxSize;

    if (contentLength && contentLength > maxBytes) {
      return res.status(413).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: `Request body exceeds maximum size of ${maxSize}`,
          timestamp: new Date().toISOString(),
        },
      });
    }

    next();
  };
}

/**
 * Security headers for API responses
 */
export function apiSecurityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
}

export default {
  helmetMiddleware,
  requestId,
  requestLogger,
  csrfProtection,
  generateCsrfToken,
  sanitizeInput,
  ipWhitelist,
  requestSizeLimiter,
  apiSecurityHeaders,
};
