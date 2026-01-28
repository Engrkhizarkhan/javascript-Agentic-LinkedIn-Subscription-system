import { describe, it, expect, jest } from '@jest/globals';
import {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  RateLimitError,
  ExternalServiceError,
  createErrorResponse,
  asyncHandler,
  globalErrorHandler,
} from '../../src/utils/errors.js';

describe('Error Classes', () => {
  describe('AppError', () => {
    it('should create error with default values', () => {
      const error = new AppError('Test error');
      
      expect(error.message).toBe('Test error');
      expect(error.statusCode).toBe(500);
      expect(error.code).toBe('INTERNAL_ERROR');
      expect(error.isOperational).toBe(true);
    });

    it('should create error with custom values', () => {
      const error = new AppError('Custom error', 400, 'CUSTOM_CODE', { extra: 'data' });
      
      expect(error.message).toBe('Custom error');
      expect(error.statusCode).toBe(400);
      expect(error.code).toBe('CUSTOM_CODE');
      expect(error.details).toEqual({ extra: 'data' });
    });
  });

  describe('ValidationError', () => {
    it('should create validation error', () => {
      const error = new ValidationError('Invalid input', { field: 'email' });
      
      expect(error.statusCode).toBe(400);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.details).toEqual({ field: 'email' });
    });
  });

  describe('AuthenticationError', () => {
    it('should create authentication error with default message', () => {
      const error = new AuthenticationError();
      
      expect(error.message).toBe('Authentication required');
      expect(error.statusCode).toBe(401);
      expect(error.code).toBe('AUTHENTICATION_ERROR');
    });

    it('should create authentication error with custom message', () => {
      const error = new AuthenticationError('Token expired');
      
      expect(error.message).toBe('Token expired');
    });
  });

  describe('AuthorizationError', () => {
    it('should create authorization error', () => {
      const error = new AuthorizationError();
      
      expect(error.message).toBe('Access denied');
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe('AUTHORIZATION_ERROR');
    });
  });

  describe('NotFoundError', () => {
    it('should create not found error', () => {
      const error = new NotFoundError('User');
      
      expect(error.message).toBe('User not found');
      expect(error.statusCode).toBe(404);
      expect(error.code).toBe('NOT_FOUND');
    });
  });

  describe('RateLimitError', () => {
    it('should create rate limit error', () => {
      const error = new RateLimitError(60);
      
      expect(error.message).toBe('Rate limit exceeded. Try again in 60 seconds');
      expect(error.statusCode).toBe(429);
      expect(error.code).toBe('RATE_LIMIT_EXCEEDED');
    });
  });

  describe('ExternalServiceError', () => {
    it('should create external service error', () => {
      const error = new ExternalServiceError('LinkedIn', 'Connection timeout');
      
      expect(error.message).toBe('Connection timeout');
      expect(error.statusCode).toBe(502);
      expect(error.code).toBe('EXTERNAL_SERVICE_ERROR');
      expect(error.details).toEqual({ service: 'LinkedIn' });
    });
  });
});

describe('createErrorResponse', () => {
  it('should create error response from AppError', () => {
    const error = new ValidationError('Invalid email', { field: 'email' });
    const response = createErrorResponse(error);
    
    expect(response.success).toBe(false);
    expect(response.error).toBe('VALIDATION_ERROR');
    expect(response.message).toBe('Invalid email');
    expect(response.details).toEqual({ field: 'email' });
  });

  it('should create error response from generic Error', () => {
    const error = new Error('Something went wrong');
    const response = createErrorResponse(error);
    
    expect(response.success).toBe(false);
    expect(response.error).toBe('INTERNAL_ERROR');
    expect(response.message).toBe('Something went wrong');
  });
});

describe('asyncHandler', () => {
  it('should call next with error on rejection', async () => {
    const error = new Error('Async error');
    const handler = asyncHandler(async () => {
      throw error;
    });
    
    const req = {};
    const res = {};
    const next = jest.fn();
    
    await handler(req, res, next);
    
    expect(next).toHaveBeenCalledWith(error);
  });

  it('should not call next on success', async () => {
    const handler = asyncHandler(async (req, res) => {
      res.json({ success: true });
    });
    
    const req = {};
    const res = { json: jest.fn() };
    const next = jest.fn();
    
    await handler(req, res, next);
    
    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(next).not.toHaveBeenCalled();
  });
});

describe('globalErrorHandler', () => {
  const mockReq = {
    method: 'POST',
    path: '/api/test',
    requestId: 'test-123',
  };
  const mockRes = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
    headersSent: false,
  };
  const mockNext = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockRes.headersSent = false;
  });

  it('should handle AppError', () => {
    const error = new ValidationError('Bad input');
    
    globalErrorHandler(error, mockReq, mockRes, mockNext);
    
    expect(mockRes.status).toHaveBeenCalledWith(400);
    expect(mockRes.json).toHaveBeenCalledWith(expect.objectContaining({
      success: false,
      error: 'VALIDATION_ERROR',
    }));
  });

  it('should handle JWT errors', () => {
    const error = new Error('jwt malformed');
    error.name = 'JsonWebTokenError';
    
    globalErrorHandler(error, mockReq, mockRes, mockNext);
    
    expect(mockRes.status).toHaveBeenCalledWith(401);
  });

  it('should handle TokenExpiredError', () => {
    const error = new Error('jwt expired');
    error.name = 'TokenExpiredError';
    
    globalErrorHandler(error, mockReq, mockRes, mockNext);
    
    expect(mockRes.status).toHaveBeenCalledWith(401);
  });

  it('should call next if headers already sent', () => {
    mockRes.headersSent = true;
    const error = new Error('Test');
    
    globalErrorHandler(error, mockReq, mockRes, mockNext);
    
    expect(mockNext).toHaveBeenCalledWith(error);
    expect(mockRes.json).not.toHaveBeenCalled();
  });
});
