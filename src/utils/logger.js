import pino from 'pino';
import config from '../config/index.js';

/**
 * Enterprise Logger Service
 * Structured logging with Pino for high-performance logging
 */

const loggerOptions = {
  level: config.logging.level,
  base: {
    service: 'agentic-linkedin-api',
    version: '1.0.0',
    env: config.env,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
};

// Add pretty printing in development
if (config.isDevelopment || config.logging.format === 'pretty') {
  loggerOptions.transport = {
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'SYS:standard',
      ignore: 'pid,hostname',
    },
  };
}

const logger = pino(loggerOptions);

/**
 * Create a child logger with additional context
 * @param {Object} context - Additional context to include in logs
 * @returns {pino.Logger} Child logger instance
 */
export function createChildLogger(context) {
  return logger.child(context);
}

/**
 * Request logger middleware context creator
 * @param {Object} req - Express request object
 * @returns {Object} Request context for logging
 */
export function getRequestContext(req) {
  return {
    requestId: req.id,
    method: req.method,
    path: req.path,
    ip: req.ip,
    userAgent: req.get('user-agent'),
    userId: req.user?.id,
  };
}

/**
 * Log task processing events
 * @param {string} taskId - Task ID
 * @param {string} event - Event name
 * @param {Object} data - Additional event data
 */
export function logTaskEvent(taskId, event, data = {}) {
  logger.info({
    type: 'task_event',
    taskId,
    event,
    ...data,
  });
}

/**
 * Log external service calls
 * @param {string} service - Service name
 * @param {string} operation - Operation name
 * @param {number} duration - Duration in milliseconds
 * @param {boolean} success - Whether the call was successful
 * @param {Object} metadata - Additional metadata
 */
export function logExternalCall(service, operation, duration, success, metadata = {}) {
  const level = success ? 'info' : 'error';
  logger[level]({
    type: 'external_call',
    service,
    operation,
    duration,
    success,
    ...metadata,
  });
}

/**
 * Log security events
 * @param {string} event - Security event name
 * @param {Object} data - Event data
 */
export function logSecurityEvent(event, data = {}) {
  logger.warn({
    type: 'security_event',
    event,
    ...data,
  });
}

/**
 * Log MCP events
 * @param {string} event - MCP event name
 * @param {Object} data - Event data
 */
export function logMcpEvent(event, data = {}) {
  logger.info({
    type: 'mcp_event',
    event,
    ...data,
  });
}

export default logger;
