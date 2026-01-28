import jwt from 'jsonwebtoken';
import config from '../config/index.js';
import { AuthenticationError, AuthorizationError } from '../utils/errors.js';
import logger, { logSecurityEvent } from '../utils/logger.js';
import { USER_ROLE } from '../config/constants.js';

/**
 * Authentication Middleware
 * JWT-based authentication with role-based access control
 */

/**
 * Extract JWT token from request
 * @param {Object} req - Express request object
 * @returns {string|null} JWT token or null
 */
function extractToken(req) {
  // Check Authorization header
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }

  // Check cookie
  if (req.cookies && req.cookies.accessToken) {
    return req.cookies.accessToken;
  }

  // Check query parameter (for WebSocket connections)
  if (req.query && req.query.token) {
    return req.query.token;
  }

  return null;
}

/**
 * Verify and decode JWT token
 * @param {string} token - JWT token
 * @returns {Object} Decoded token payload
 */
function verifyToken(token) {
  try {
    return jwt.verify(token, config.security.jwtSecret);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new AuthenticationError('Token has expired');
    }
    if (error.name === 'JsonWebTokenError') {
      throw new AuthenticationError('Invalid token');
    }
    throw error;
  }
}

/**
 * Generate JWT token
 * @param {Object} payload - Token payload
 * @param {Object} options - Token options
 * @returns {string} JWT token
 */
export function generateToken(payload, options = {}) {
  const defaultOptions = {
    expiresIn: config.security.jwtExpiresIn,
  };

  return jwt.sign(payload, config.security.jwtSecret, { ...defaultOptions, ...options });
}

/**
 * Generate refresh token
 * @param {Object} payload - Token payload
 * @returns {string} Refresh token
 */
export function generateRefreshToken(payload) {
  return jwt.sign(payload, config.security.jwtSecret, {
    expiresIn: '30d',
  });
}

/**
 * Authentication middleware
 * Verifies JWT token and attaches user to request
 */
export function authenticate(req, res, next) {
  try {
    const token = extractToken(req);

    if (!token) {
      throw new AuthenticationError('No authentication token provided');
    }

    const decoded = verifyToken(token);

    // Attach user to request
    req.user = {
      id: decoded.userId,
      email: decoded.email,
      role: decoded.role,
      subscriptionId: decoded.subscriptionId,
    };

    // Log successful authentication
    logger.debug({
      type: 'auth_success',
      userId: req.user.id,
      path: req.path,
    });

    next();
  } catch (error) {
    logSecurityEvent('auth_failure', {
      ip: req.ip,
      path: req.path,
      error: error.message,
    });
    next(error);
  }
}

/**
 * Optional authentication middleware
 * Attempts to authenticate but doesn't fail if no token
 */
export function optionalAuth(req, res, next) {
  try {
    const token = extractToken(req);

    if (token) {
      const decoded = verifyToken(token);
      req.user = {
        id: decoded.userId,
        email: decoded.email,
        role: decoded.role,
        subscriptionId: decoded.subscriptionId,
      };
    }

    next();
  } catch (error) {
    // Continue without authentication
    next();
  }
}

/**
 * Role-based authorization middleware
 * @param  {...string} allowedRoles - Roles allowed to access the endpoint
 * @returns {Function} Express middleware
 */
export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AuthenticationError('Authentication required'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      logSecurityEvent('authorization_failure', {
        userId: req.user.id,
        role: req.user.role,
        requiredRoles: allowedRoles,
        path: req.path,
      });
      return next(new AuthorizationError(`Access denied. Required roles: ${allowedRoles.join(', ')}`));
    }

    next();
  };
}

/**
 * Admin only middleware
 */
export const adminOnly = authorize(USER_ROLE.ADMIN);

/**
 * Check if user owns the resource
 * @param {Function} getResourceUserId - Function to extract user ID from resource
 * @returns {Function} Express middleware
 */
export function ownsResource(getResourceUserId) {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return next(new AuthenticationError('Authentication required'));
      }

      // Admins can access any resource
      if (req.user.role === USER_ROLE.ADMIN) {
        return next();
      }

      const resourceUserId = await getResourceUserId(req);

      if (resourceUserId !== req.user.id) {
        logSecurityEvent('resource_access_denied', {
          userId: req.user.id,
          resourceUserId,
          path: req.path,
        });
        return next(new AuthorizationError('You do not have access to this resource'));
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * API key authentication middleware
 * For service-to-service communication
 */
export function apiKeyAuth(req, res, next) {
  const apiKey = req.headers['x-api-key'];

  if (!apiKey) {
    return next(new AuthenticationError('API key required'));
  }

  // In production, validate against stored API keys
  if (apiKey !== config.security.encryptionKey) {
    logSecurityEvent('invalid_api_key', {
      ip: req.ip,
      path: req.path,
    });
    return next(new AuthenticationError('Invalid API key'));
  }

  req.isServiceCall = true;
  next();
}

export default {
  authenticate,
  optionalAuth,
  authorize,
  adminOnly,
  ownsResource,
  apiKeyAuth,
  generateToken,
  generateRefreshToken,
};
