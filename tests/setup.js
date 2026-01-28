import { jest } from '@jest/globals';

// Extend Jest matchers
expect.extend({
  toBeWithinRange(received, floor, ceiling) {
    const pass = received >= floor && received <= ceiling;
    if (pass) {
      return {
        message: () =>
          `expected ${received} not to be within range ${floor} - ${ceiling}`,
        pass: true,
      };
    } else {
      return {
        message: () =>
          `expected ${received} to be within range ${floor} - ${ceiling}`,
        pass: false,
      };
    }
  },
});

// Set test timeout
jest.setTimeout(30000);

// Mock environment variables for testing
process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.HOST = 'localhost';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing-only';
process.env.JWT_EXPIRES_IN = '1h';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test_db';
process.env.DIRECTUS_URL = 'http://localhost:8055';
process.env.DIRECTUS_ADMIN_EMAIL = 'admin@test.com';
process.env.DIRECTUS_ADMIN_PASSWORD = 'test-password';
process.env.OPENAI_API_KEY = 'test-openai-key';
process.env.LINKEDIN_CLIENT_ID = 'test-linkedin-client-id';
process.env.LINKEDIN_CLIENT_SECRET = 'test-linkedin-client-secret';
process.env.LINKEDIN_REDIRECT_URI = 'http://localhost:4000/api/v1/auth/linkedin/callback';
process.env.MCP_PORT = '8081';
process.env.LOG_LEVEL = 'error';

// Suppress console during tests unless there's an error
global.console = {
  ...console,
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: console.error,
};

// Global beforeAll
beforeAll(() => {
  // Any global setup
});

// Global afterAll
afterAll(() => {
  // Cleanup
});

// Global afterEach
afterEach(() => {
  jest.clearAllMocks();
});
