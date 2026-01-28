import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import {
  validate,
  userSchemas,
  taskSchemas,
  subscriptionSchemas,
  linkedinSchemas,
  webhookSchemas,
} from '../../src/utils/validation.js';

describe('Validation Middleware', () => {
  let mockReq;
  let mockRes;
  let mockNext;

  beforeEach(() => {
    mockReq = { body: {}, params: {}, query: {} };
    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    mockNext = jest.fn();
  });

  describe('validate middleware', () => {
    it('should call next on valid body data', () => {
      const schema = { body: userSchemas.register };
      mockReq.body = {
        email: 'test@example.com',
        password: 'SecurePass123!',
        name: 'Test User',
      };

      validate(schema)(mockReq, mockRes, mockNext);

      expect(mockNext).toHaveBeenCalledWith();
    });

    it('should return error on invalid data', () => {
      const schema = { body: userSchemas.register };
      mockReq.body = { email: 'invalid-email' };

      validate(schema)(mockReq, mockRes, mockNext);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'VALIDATION_ERROR',
        })
      );
    });
  });
});

describe('User Schemas', () => {
  describe('register', () => {
    it('should validate correct registration data', () => {
      const data = {
        email: 'user@example.com',
        password: 'ValidPass123!',
        name: 'John Doe',
      };
      const { error } = userSchemas.register.validate(data);
      expect(error).toBeUndefined();
    });

    it('should reject invalid email', () => {
      const data = { email: 'not-an-email', password: 'Pass123!', name: 'Test' };
      const { error } = userSchemas.register.validate(data);
      expect(error).toBeDefined();
      expect(error.details[0].path).toContain('email');
    });

    it('should reject weak password', () => {
      const data = { email: 'test@test.com', password: 'weak', name: 'Test' };
      const { error } = userSchemas.register.validate(data);
      expect(error).toBeDefined();
    });

    it('should require name with minimum length', () => {
      const data = { email: 'test@test.com', password: 'Pass123!', name: 'A' };
      const { error } = userSchemas.register.validate(data);
      expect(error).toBeDefined();
    });
  });

  describe('login', () => {
    it('should validate correct login data', () => {
      const data = { email: 'user@example.com', password: 'password123' };
      const { error } = userSchemas.login.validate(data);
      expect(error).toBeUndefined();
    });

    it('should require email and password', () => {
      const { error } = userSchemas.login.validate({});
      expect(error).toBeDefined();
    });
  });
});

describe('Task Schemas', () => {
  describe('create', () => {
    it('should validate correct task data', () => {
      const data = {
        prompt: 'Create a LinkedIn post about AI trends',
        taskType: 'linkedin_post',
      };
      const { error } = taskSchemas.create.validate(data);
      expect(error).toBeUndefined();
    });

    it('should reject empty prompt', () => {
      const data = { prompt: '', taskType: 'linkedin_post' };
      const { error } = taskSchemas.create.validate(data);
      expect(error).toBeDefined();
    });

    it('should reject invalid task type', () => {
      const data = { prompt: 'Test prompt', taskType: 'invalid_type' };
      const { error } = taskSchemas.create.validate(data);
      expect(error).toBeDefined();
    });

    it('should accept optional fields', () => {
      const data = {
        prompt: 'Test prompt',
        taskType: 'content_analysis',
        priority: 5,
        metadata: { key: 'value' },
      };
      const { error } = taskSchemas.create.validate(data);
      expect(error).toBeUndefined();
    });
  });

  describe('update', () => {
    it('should validate status update', () => {
      const data = { status: 'completed' };
      const { error } = taskSchemas.update.validate(data);
      expect(error).toBeUndefined();
    });

    it('should reject invalid status', () => {
      const data = { status: 'invalid_status' };
      const { error } = taskSchemas.update.validate(data);
      expect(error).toBeDefined();
    });
  });
});

describe('Subscription Schemas', () => {
  describe('create', () => {
    it('should validate correct subscription data', () => {
      const data = { plan: 'professional', userId: '123' };
      const { error } = subscriptionSchemas.create.validate(data);
      expect(error).toBeUndefined();
    });

    it('should reject invalid plan', () => {
      const data = { plan: 'invalid_plan', userId: '123' };
      const { error } = subscriptionSchemas.create.validate(data);
      expect(error).toBeDefined();
    });
  });
});

describe('LinkedIn Schemas', () => {
  describe('createPost', () => {
    it('should validate correct post data', () => {
      const data = { content: 'This is a LinkedIn post about technology.' };
      const { error } = linkedinSchemas.createPost.validate(data);
      expect(error).toBeUndefined();
    });

    it('should reject too long content', () => {
      const data = { content: 'a'.repeat(3001) };
      const { error } = linkedinSchemas.createPost.validate(data);
      expect(error).toBeDefined();
    });

    it('should reject empty content', () => {
      const data = { content: '' };
      const { error } = linkedinSchemas.createPost.validate(data);
      expect(error).toBeDefined();
    });
  });

  describe('generatePost', () => {
    it('should validate generation request', () => {
      const data = {
        topic: 'AI in Healthcare',
        tone: 'professional',
        style: 'thought_leadership',
      };
      const { error } = linkedinSchemas.generatePost.validate(data);
      expect(error).toBeUndefined();
    });

    it('should reject invalid tone', () => {
      const data = { topic: 'Test', tone: 'invalid_tone' };
      const { error } = linkedinSchemas.generatePost.validate(data);
      expect(error).toBeDefined();
    });
  });
});

describe('Webhook Schemas', () => {
  describe('create', () => {
    it('should validate correct webhook data', () => {
      const data = {
        url: 'https://example.com/webhook',
        events: ['task.created', 'task.completed'],
      };
      const { error } = webhookSchemas.create.validate(data);
      expect(error).toBeUndefined();
    });

    it('should reject invalid URL', () => {
      const data = { url: 'not-a-url', events: ['task.created'] };
      const { error } = webhookSchemas.create.validate(data);
      expect(error).toBeDefined();
    });

    it('should require at least one event', () => {
      const data = { url: 'https://example.com/webhook', events: [] };
      const { error } = webhookSchemas.create.validate(data);
      expect(error).toBeDefined();
    });
  });
});
