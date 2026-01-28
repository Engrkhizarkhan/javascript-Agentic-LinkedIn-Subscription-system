import { Router } from 'express';
import cacheService from '../services/cache.js';
import directusClient from '../services/directus.js';
import openaiService from '../services/openai.js';
import linkedinService from '../services/linkedin.js';
import mcpServer from '../mcp/server.js';
import taskProcessor from '../services/taskProcessor.js';
import config from '../config/index.js';

const router = Router();

/**
 * @route GET /health
 * @desc Basic health check
 */
router.get('/', async (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    environment: config.env,
  });
});

/**
 * @route GET /health/detailed
 * @desc Detailed health check with service statuses
 */
router.get('/detailed', async (req, res) => {
  const startTime = Date.now();

  // Check all services in parallel
  const [directusHealth, openaiHealth, linkedinHealth] = await Promise.allSettled([
    directusClient.healthCheck(),
    openaiService.healthCheck(),
    linkedinService.healthCheck(),
  ]);

  const services = {
    directus: directusHealth.status === 'fulfilled' ? directusHealth.value : { status: 'unhealthy', error: directusHealth.reason?.message },
    openai: openaiHealth.status === 'fulfilled' ? openaiHealth.value : { status: 'unhealthy', error: openaiHealth.reason?.message },
    linkedin: linkedinHealth.status === 'fulfilled' ? linkedinHealth.value : { status: 'unhealthy', error: linkedinHealth.reason?.message },
    cache: { status: 'healthy', stats: cacheService.getStats() },
    mcp: { status: 'healthy', stats: mcpServer.getStats() },
    taskProcessor: taskProcessor.getStatus(),
  };

  const allHealthy = Object.values(services).every(
    s => s.status === 'healthy' || s.status === 'configured' || s.isRunning
  );

  const responseTime = Date.now() - startTime;

  res.status(allHealthy ? 200 : 503).json({
    status: allHealthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    environment: config.env,
    uptime: process.uptime(),
    responseTime: `${responseTime}ms`,
    memory: {
      used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
      unit: 'MB',
    },
    services,
  });
});

/**
 * @route GET /health/ready
 * @desc Kubernetes readiness probe
 */
router.get('/ready', async (req, res) => {
  try {
    // Check critical services
    const directusHealth = await directusClient.healthCheck();
    
    if (directusHealth.status !== 'healthy') {
      return res.status(503).json({
        status: 'not_ready',
        reason: 'Directus not available',
      });
    }

    res.json({ status: 'ready' });
  } catch (error) {
    res.status(503).json({
      status: 'not_ready',
      error: error.message,
    });
  }
});

/**
 * @route GET /health/live
 * @desc Kubernetes liveness probe
 */
router.get('/live', (req, res) => {
  res.json({ status: 'alive' });
});

export default router;
