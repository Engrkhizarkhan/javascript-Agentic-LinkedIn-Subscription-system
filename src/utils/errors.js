import { ERROR_CODE, HTTP_STATUS } from '../config/constants.js';
import logger from './logger.js';

/**
 * Custom Application Error Class
 * Provides structured error handling with error codes and HTTP status
 */
export class AppError extends Error {
  constructor(message, statusCode = HTTP_STATUS.INTERNAL_SERVER_ERROR, errorCode = ERROR_CODE.INTERNAL_ERROR, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
    this.isOperational = true;
    this.timestamp = new Date().toISOString();

    Error.captureStackTrace(this, this.constructor);
  }

  toJSON() {
    return {
      error: {
        code: this.errorCode,
        message: this.message,
        details: this.details,
        timestamp: this.timestamp,
      },
    };
  }
}

/**
 * Authentication Error
 */
export class AuthenticationError extends AppError {
  constructor(message = 'Authentication required', details = null) {
    super(message, HTTP_STATUS.UNAUTHORIZED, ERROR_CODE.UNAUTHORIZED, details);
    this.name = 'AuthenticationError';
  }
}

/**
 * Authorization Error
 */
export class AuthorizationError extends AppError {
  constructor(message = 'Insufficient permissions', details = null) {
    super(message, HTTP_STATUS.FORBIDDEN, ERROR_CODE.FORBIDDEN, details);
    this.name = 'AuthorizationError';
  }
}

/**
 * Validation Error
 */
export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details = null) {
    super(message, HTTP_STATUS.BAD_REQUEST, ERROR_CODE.VALIDATION_ERROR, details);
    this.name = 'ValidationError';
  }
}

/**
 * Not Found Error
 */
export class NotFoundError extends AppError {
  constructor(resource = 'Resource', details = null) {
    super(`${resource} not found`, HTTP_STATUS.NOT_FOUND, ERROR_CODE.NOT_FOUND, details);
    this.name = 'NotFoundError';
  }
}

/**
 * Conflict Error
 */
export class ConflictError extends AppError {
  constructor(message = 'Resource already exists', details = null) {
    super(message, HTTP_STATUS.CONFLICT, ERROR_CODE.CONFLICT, details);
    this.name = 'ConflictError';
  }
}

/**
 * Rate Limit Error
 */
export class RateLimitError extends AppError {
  constructor(message = 'Rate limit exceeded', details = null) {
    super(message, HTTP_STATUS.TOO_MANY_REQUESTS, ERROR_CODE.RATE_LIMIT_EXCEEDED, details);
    this.name = 'RateLimitError';
  }
}

/**
 * External Service Error
 */
export class ExternalServiceError extends AppError {
  constructor(service, message = 'External service error', details = null) {
    const errorCodeMap = {
      openai: ERROR_CODE.OPENAI_ERROR,
      linkedin: ERROR_CODE.LINKEDIN_ERROR,
      directus: ERROR_CODE.DIRECTUS_ERROR,
    };
    super(`${service}: ${message}`, HTTP_STATUS.SERVICE_UNAVAILABLE, errorCodeMap[service] || ERROR_CODE.INTERNAL_ERROR, details);
    this.name = 'ExternalServiceError';
    this.service = service;
  }
}

/**
 * Database Error
 */
export class DatabaseError extends AppError {
  constructor(message = 'Database operation failed', details = null) {
    super(message, HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODE.DATABASE_ERROR, details);
    this.name = 'DatabaseError';
  }
}

/**
 * Async error handler wrapper for Express routes
 * @param {Function} fn - Async route handler function
 * @returns {Function} Wrapped function that catches errors
 */
export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Global error handler middleware
 */
export function errorHandler(err, req, res, next) {
  // Log the error
  logger.error({
    type: 'error',
    error: {
      name: err.name,
      message: err.message,
      code: err.errorCode,
      stack: err.stack,
    },
    request: {
      method: req.method,
      path: req.path,
      requestId: req.id,
      userId: req.user?.id,
    },
  });

  // Handle operational errors
  if (err.isOperational) {
    return res.status(err.statusCode).json(err.toJSON());
  }

  // Handle Joi/Zod validation errors
  if (err.name === 'ValidationError' || err.isJoi) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      error: {
        code: ERROR_CODE.VALIDATION_ERROR,
        message: 'Validation failed',
        details: err.details || err.message,
        timestamp: new Date().toISOString(),
      },
    });
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      error: {
        code: err.name === 'TokenExpiredError' ? ERROR_CODE.TOKEN_EXPIRED : ERROR_CODE.INVALID_TOKEN,
        message: err.message,
        timestamp: new Date().toISOString(),
      },
    });
  }

  // Handle unknown/programming errors
  const statusCode = err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const message = process.env.NODE_ENV === 'production' 
    ? 'An unexpected error occurred' 
    : err.message;

  return res.status(statusCode).json({
    error: {
      code: ERROR_CODE.INTERNAL_ERROR,
      message,
      timestamp: new Date().toISOString(),
    },
  });
}

/**
 * Not found handler for undefined routes
 */
export function notFoundHandler(req, res) {
  res.status(HTTP_STATUS.NOT_FOUND).json({
    error: {
      code: ERROR_CODE.NOT_FOUND,
      message: `Route ${req.method} ${req.path} not found`,
      timestamp: new Date().toISOString(),
    },
  });
}

export default {
  AppError,
  AuthenticationError,
  AuthorizationError,
  ValidationError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  ExternalServiceError,
  DatabaseError,
  asyncHandler,
  errorHandler,
  notFoundHandler,
};
