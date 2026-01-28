import express from 'express';
import http from 'http';
import compression from 'compression';
import { createTerminus } from '@godaddy/terminus';

import config from './config/index.js';
import logger from './utils/logger.js';
import { globalErrorHandler, NotFoundError } from './utils/errors.js';

// Middleware
import {
  corsMiddleware,
  helmetMiddleware,
  applySecurityMiddleware,
} from './middleware/security.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import { addRequestMetadata } from './middleware/auth.js';

// Routes
import routes from './routes/index.js';

// Services
import { databaseService } from './services/database.js';
import { directusService } from './services/directus.js';
import { cacheManager } from './services/cache.js';
import { taskProcessor } from './services/taskProcessor.js';
import { openaiService } from './services/openai.js';

// GraphQL
import { createApolloServer, applyGraphQL } from './graphql/schema/index.js';

// MCP Server
import { mcpServer } from './mcp/server.js';

/**
 * Create and configure Express application
 */
function createApp() {
  const app = express();

  // Trust proxy for accurate IP detection (required for rate limiting behind proxies)
  app.set('trust proxy', 1);

  // Request ID middleware
  app.use(addRequestMetadata);

  // Security middleware
  app.use(helmetMiddleware);
  app.use(corsMiddleware);

  // Body parsing
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Compression
  app.use(compression({
    filter: (req, res) => {
      if (req.headers['x-no-compression']) {
        return false;
      }
      return compression.filter(req, res);
    },
    level: 6,
  }));

  // Apply additional security middleware
  applySecurityMiddleware(app);

  // Rate limiting
  app.use('/api/', apiRateLimiter);

  // Maintenance mode check
  app.use((req, res, next) => {
    if (global.maintenanceMode?.enabled) {
      // Allow health checks during maintenance
      if (req.path.startsWith('/api/v1/health')) {
        return next();
      }
      
      return res.status(503).json({
        success: false,
        error: 'Service Unavailable',
        message: global.maintenanceMode.message || 'System is under maintenance',
      });
    }
    next();
  });

  // Request logging
  app.use((req, res, next) => {
    const start = Date.now();
    
    res.on('finish', () => {
      const duration = Date.now() - start;
      
      // Only log non-health-check requests or slow requests
      if (!req.path.includes('/health') || duration > 1000) {
        logger.info({
          type: 'http_request',
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          duration,
          ip: req.ip,
          requestId: req.requestId,
        });
      }
    });
    
    next();
  });

  // API Routes
  app.use('/api', routes);

  // Root endpoint
  app.get('/', (req, res) => {
    res.json({
      name: 'Agentic LinkedIn Subscription System',
      version: '1.0.0',
      status: 'operational',
      documentation: '/api/docs',
      healthCheck: '/api/v1/health',
    });
  });

  // 404 handler for API routes
  app.use('/api/*', (req, res, next) => {
    next(new NotFoundError('Endpoint'));
  });

  // Global error handler
  app.use(globalErrorHandler);

  return app;
}

/**
 * Initialize all services
 */
async function initializeServices() {
  logger.info('Initializing services...');

  // Initialize database
  await databaseService.initialize();
  logger.info('Database connection established');

  // Initialize Directus
  await directusService.initialize();
  logger.info('Directus service initialized');

  // Initialize cache
  cacheManager.clear();
  logger.info('Cache initialized');

  // Start task processor
  taskProcessor.start();
  logger.info('Task processor started');

  logger.info('All services initialized successfully');
}

/**
 * Create HTTP server with graceful shutdown
 */
async function createServer(app) {
  const httpServer = http.createServer(app);

  // Apply GraphQL
  await applyGraphQL(app, httpServer);
  logger.info('GraphQL server configured');

  // Start MCP WebSocket server
  mcpServer.start(httpServer);
  logger.info(`MCP WebSocket server ready on /mcp`);

  // Configure graceful shutdown with Terminus
  createTerminus(httpServer, {
    signal: 'SIGINT',
    signals: ['SIGTERM', 'SIGINT', 'SIGHUP'],
    timeout: 30000,
    
    healthChecks: {
      '/healthz': async () => {
        return {
          status: 'ok',
          timestamp: new Date().toISOString(),
        };
      },
      '/readyz': async () => {
        // Check all dependencies
        const dbHealthy = databaseService.isConnected();
        
        if (!dbHealthy) {
          throw new Error('Database not connected');
        }
        
        return {
          status: 'ok',
          database: 'connected',
          timestamp: new Date().toISOString(),
        };
      },
    },

    beforeShutdown: async () => {
      logger.info('Received shutdown signal, preparing for graceful shutdown...');
      
      // Give load balancers time to stop sending traffic
      await new Promise(resolve => setTimeout(resolve, 5000));
    },

    onSignal: async () => {
      logger.info('Shutting down services...');

      // Stop accepting new tasks
      taskProcessor.stop();
      logger.info('Task processor stopped');

      // Close MCP connections
      mcpServer.stop();
      logger.info('MCP server stopped');

      // Close database connections
      await databaseService.close();
      logger.info('Database connections closed');

      // Clear cache
      cacheManager.clear();
      logger.info('Cache cleared');

      logger.info('All services shut down successfully');
    },

    onShutdown: async () => {
      logger.info('Server has been shut down gracefully');
    },

    logger: (msg, err) => {
      if (err) {
        logger.error({ type: 'terminus_error', message: msg, error: err });
      } else {
        logger.info({ type: 'terminus', message: msg });
      }
    },
  });

  return httpServer;
}

/**
 * Main application entry point
 */
async function main() {
  try {
    logger.info({
      type: 'startup',
      message: 'Starting Agentic LinkedIn Subscription System',
      environment: config.env,
      nodeVersion: process.version,
    });

    // Initialize services
    await initializeServices();

    // Create Express app
    const app = createApp();

    // Create server with graceful shutdown
    const server = await createServer(app);

    // Start server
    server.listen(config.port, config.host, () => {
      logger.info({
        type: 'server_started',
        message: `Server is running on http://${config.host}:${config.port}`,
        port: config.port,
        host: config.host,
        environment: config.env,
        graphql: `http://${config.host}:${config.port}/graphql`,
        mcp: `ws://${config.host}:${config.port}/mcp`,
      });
    });

    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      logger.fatal({
        type: 'uncaught_exception',
        error: error.message,
        stack: error.stack,
      });
      process.exit(1);
    });

    // Handle unhandled rejections
    process.on('unhandledRejection', (reason, promise) => {
      logger.error({
        type: 'unhandled_rejection',
        reason: reason?.message || reason,
        stack: reason?.stack,
      });
    });

  } catch (error) {
    logger.fatal({
      type: 'startup_failed',
      error: error.message,
      stack: error.stack,
    });
    process.exit(1);
  }
}

// Start the application
main();

export { createApp, createServer };
