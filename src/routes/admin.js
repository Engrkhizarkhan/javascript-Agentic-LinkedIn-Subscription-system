import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler, NotFoundError } from '../utils/errors.js';
import { USER_ROLE, TASK_STATUS, SUBSCRIPTION_PLAN } from '../config/constants.js';
import { directusService } from '../services/directus.js';
import { cacheManager, cacheKeys } from '../services/cache.js';
import { mcpServer } from '../mcp/server.js';
import logger from '../utils/logger.js';
import os from 'os';

const router = Router();

// All admin routes require ADMIN role
router.use(authenticate, authorize([USER_ROLE.ADMIN]));

/**
 * @route GET /api/v1/admin/stats
 * @desc Get comprehensive system statistics
 */
router.get('/stats',
  asyncHandler(async (req, res) => {
    const [users, tasks, subscriptions] = await Promise.all([
      directusService.getAllUsers(),
      directusService.getTasks({ page: 1, limit: 1 }),
      directusService.getSubscriptions({ page: 1, limit: 1 }),
    ]);

    // Calculate statistics
    const userStats = {
      total: users.length,
      byRole: users.reduce((acc, user) => {
        acc[user.role] = (acc[user.role] || 0) + 1;
        return acc;
      }, {}),
      active: users.filter(u => u.status === 'active').length,
    };

    const taskStats = {
      total: tasks.meta?.total || 0,
      byStatus: {},
    };

    const subscriptionStats = {
      total: subscriptions.meta?.total || 0,
      byPlan: {},
      revenue: {
        monthly: 0,
        yearly: 0,
      },
    };

    // Get cache stats
    const cacheStats = cacheManager.getStats();

    // Get MCP server stats
    const mcpStats = {
      connectedAgents: mcpServer.getConnectedAgents().length,
      activeConnections: mcpServer.getConnectionCount(),
    };

    res.json({
      success: true,
      data: {
        users: userStats,
        tasks: taskStats,
        subscriptions: subscriptionStats,
        cache: cacheStats,
        mcp: mcpStats,
        timestamp: new Date().toISOString(),
      },
    });
  })
);

/**
 * @route GET /api/v1/admin/users
 * @desc Get all users with pagination and filters
 */
router.get('/users',
  asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, role, status, search } = req.query;

    const users = await directusService.getAllUsers();

    let filteredUsers = users;

    if (role) {
      filteredUsers = filteredUsers.filter(u => u.role === role);
    }

    if (status) {
      filteredUsers = filteredUsers.filter(u => u.status === status);
    }

    if (search) {
      const searchLower = search.toLowerCase();
      filteredUsers = filteredUsers.filter(u => 
        u.email?.toLowerCase().includes(searchLower) ||
        u.name?.toLowerCase().includes(searchLower)
      );
    }

    const startIndex = (page - 1) * limit;
    const paginatedUsers = filteredUsers.slice(startIndex, startIndex + limit);

    res.json({
      success: true,
      data: paginatedUsers.map(u => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        status: u.status,
        createdAt: u.created_at,
        lastLogin: u.last_login,
      })),
      meta: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: filteredUsers.length,
        totalPages: Math.ceil(filteredUsers.length / limit),
      },
    });
  })
);

/**
 * @route PATCH /api/v1/admin/users/:id
 * @desc Update user details
 */
router.patch('/users/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { role, status, subscriptionId } = req.body;

    const updateData = {};
    if (role) updateData.role = role;
    if (status) updateData.status = status;
    if (subscriptionId) updateData.subscription_id = subscriptionId;

    const user = await directusService.updateUser(id, updateData);

    if (!user) {
      throw new NotFoundError('User');
    }

    logger.info({
      type: 'admin_user_updated',
      adminId: req.user.id,
      userId: id,
      changes: updateData,
    });

    res.json({
      success: true,
      data: user,
    });
  })
);

/**
 * @route DELETE /api/v1/admin/users/:id
 * @desc Delete a user
 */
router.delete('/users/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    // Prevent self-deletion
    if (id === req.user.id) {
      throw new Error('Cannot delete your own account');
    }

    await directusService.deleteUser(id);

    logger.info({
      type: 'admin_user_deleted',
      adminId: req.user.id,
      userId: id,
    });

    res.json({
      success: true,
      message: 'User deleted successfully',
    });
  })
);

/**
 * @route GET /api/v1/admin/tasks
 * @desc Get all tasks with filters
 */
router.get('/tasks',
  asyncHandler(async (req, res) => {
    const { page = 1, limit = 50, status, userId, type } = req.query;

    const filters = {};
    if (status) filters.status = status;
    if (userId) filters.userId = userId;

    const result = await directusService.getTasks({
      ...filters,
      page: parseInt(page),
      limit: parseInt(limit),
    });

    res.json({
      success: true,
      data: result.data,
      meta: result.meta,
    });
  })
);

/**
 * @route POST /api/v1/admin/tasks/:id/retry
 * @desc Retry a failed task
 */
router.post('/tasks/:id/retry',
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const task = await directusService.updateTask(id, {
      status: TASK_STATUS.PENDING,
      retry_count: 0,
      error_message: null,
    });

    if (!task) {
      throw new NotFoundError('Task');
    }

    logger.info({
      type: 'admin_task_retried',
      adminId: req.user.id,
      taskId: id,
    });

    res.json({
      success: true,
      data: task,
    });
  })
);

/**
 * @route GET /api/v1/admin/subscriptions
 * @desc Get all subscriptions
 */
router.get('/subscriptions',
  asyncHandler(async (req, res) => {
    const { page = 1, limit = 50, plan, status } = req.query;

    const filters = {};
    if (plan) filters.plan = plan;
    if (status) filters.status = status;

    const result = await directusService.getSubscriptions({
      ...filters,
      page: parseInt(page),
      limit: parseInt(limit),
    });

    res.json({
      success: true,
      data: result.data,
      meta: result.meta,
    });
  })
);

/**
 * @route PATCH /api/v1/admin/subscriptions/:id
 * @desc Update subscription
 */
router.patch('/subscriptions/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { plan, status, expiresAt, usageLimit } = req.body;

    const updateData = {};
    if (plan) updateData.plan = plan;
    if (status) updateData.status = status;
    if (expiresAt) updateData.expires_at = expiresAt;
    if (usageLimit) updateData.usage_limit = usageLimit;

    const subscription = await directusService.updateSubscription(id, updateData);

    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    logger.info({
      type: 'admin_subscription_updated',
      adminId: req.user.id,
      subscriptionId: id,
      changes: updateData,
    });

    res.json({
      success: true,
      data: subscription,
    });
  })
);

/**
 * @route GET /api/v1/admin/agents
 * @desc Get connected MCP agents
 */
router.get('/agents',
  asyncHandler(async (req, res) => {
    const agents = mcpServer.getConnectedAgents();

    res.json({
      success: true,
      data: agents,
    });
  })
);

/**
 * @route POST /api/v1/admin/agents/:id/disconnect
 * @desc Disconnect an MCP agent
 */
router.post('/agents/:id/disconnect',
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const result = mcpServer.disconnectAgent(id);

    if (!result) {
      throw new NotFoundError('Agent');
    }

    logger.info({
      type: 'admin_agent_disconnected',
      adminId: req.user.id,
      agentId: id,
    });

    res.json({
      success: true,
      message: 'Agent disconnected successfully',
    });
  })
);

/**
 * @route GET /api/v1/admin/cache
 * @desc Get cache statistics
 */
router.get('/cache',
  asyncHandler(async (req, res) => {
    const stats = cacheManager.getStats();
    const keys = cacheManager.keys();

    res.json({
      success: true,
      data: {
        stats,
        keyCount: keys.length,
        keys: keys.slice(0, 100), // Limit to first 100 keys
      },
    });
  })
);

/**
 * @route DELETE /api/v1/admin/cache
 * @desc Clear all caches
 */
router.delete('/cache',
  asyncHandler(async (req, res) => {
    const { pattern } = req.query;

    if (pattern) {
      // Clear keys matching pattern
      const keys = cacheManager.keys();
      let cleared = 0;
      for (const key of keys) {
        if (key.includes(pattern)) {
          cacheManager.delete(key);
          cleared++;
        }
      }

      logger.info({
        type: 'admin_cache_pattern_cleared',
        adminId: req.user.id,
        pattern,
        cleared,
      });

      res.json({
        success: true,
        message: `Cleared ${cleared} cache entries`,
      });
    } else {
      cacheManager.clear();

      logger.info({
        type: 'admin_cache_cleared',
        adminId: req.user.id,
      });

      res.json({
        success: true,
        message: 'All caches cleared',
      });
    }
  })
);

/**
 * @route GET /api/v1/admin/system
 * @desc Get system information
 */
router.get('/system',
  asyncHandler(async (req, res) => {
    const uptime = process.uptime();
    const memoryUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();

    res.json({
      success: true,
      data: {
        node: {
          version: process.version,
          platform: process.platform,
          arch: process.arch,
          pid: process.pid,
        },
        system: {
          hostname: os.hostname(),
          type: os.type(),
          release: os.release(),
          cpus: os.cpus().length,
          totalMemory: os.totalmem(),
          freeMemory: os.freemem(),
        },
        process: {
          uptime,
          memoryUsage: {
            heapUsed: memoryUsage.heapUsed,
            heapTotal: memoryUsage.heapTotal,
            external: memoryUsage.external,
            rss: memoryUsage.rss,
          },
          cpuUsage: {
            user: cpuUsage.user,
            system: cpuUsage.system,
          },
        },
        timestamp: new Date().toISOString(),
      },
    });
  })
);

/**
 * @route GET /api/v1/admin/logs
 * @desc Get application logs
 */
router.get('/logs',
  asyncHandler(async (req, res) => {
    const { page = 1, limit = 100, level, type } = req.query;

    const logs = await directusService.getLogs({
      page: parseInt(page),
      limit: parseInt(limit),
      level,
      type,
    });

    res.json({
      success: true,
      data: logs.data,
      meta: logs.meta,
    });
  })
);

/**
 * @route POST /api/v1/admin/maintenance/enable
 * @desc Enable maintenance mode
 */
router.post('/maintenance/enable',
  asyncHandler(async (req, res) => {
    const { message } = req.body;

    // Store maintenance mode state (use Redis in production)
    global.maintenanceMode = {
      enabled: true,
      message: message || 'System is under maintenance',
      enabledAt: new Date().toISOString(),
      enabledBy: req.user.id,
    };

    logger.warn({
      type: 'maintenance_mode_enabled',
      adminId: req.user.id,
      message,
    });

    res.json({
      success: true,
      message: 'Maintenance mode enabled',
    });
  })
);

/**
 * @route POST /api/v1/admin/maintenance/disable
 * @desc Disable maintenance mode
 */
router.post('/maintenance/disable',
  asyncHandler(async (req, res) => {
    global.maintenanceMode = null;

    logger.info({
      type: 'maintenance_mode_disabled',
      adminId: req.user.id,
    });

    res.json({
      success: true,
      message: 'Maintenance mode disabled',
    });
  })
);

/**
 * @route GET /api/v1/admin/analytics
 * @desc Get analytics data
 */
router.get('/analytics',
  asyncHandler(async (req, res) => {
    const { startDate, endDate } = req.query;

    // Generate analytics data
    const analytics = {
      period: {
        start: startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        end: endDate || new Date().toISOString(),
      },
      metrics: {
        newUsers: 0,
        activeUsers: 0,
        tasksCreated: 0,
        tasksCompleted: 0,
        postsGenerated: 0,
        apiCalls: 0,
      },
      trends: {
        userGrowth: [],
        taskActivity: [],
        apiUsage: [],
      },
    };

    res.json({
      success: true,
      data: analytics,
    });
  })
);

/**
 * @route POST /api/v1/admin/broadcast
 * @desc Send broadcast message to all connected clients
 */
router.post('/broadcast',
  asyncHandler(async (req, res) => {
    const { message, type = 'info' } = req.body;

    if (!message) {
      throw new Error('Message is required');
    }

    const broadcast = {
      type: 'admin_broadcast',
      messageType: type,
      message,
      timestamp: new Date().toISOString(),
      adminId: req.user.id,
    };

    mcpServer.broadcast(broadcast);

    logger.info({
      type: 'admin_broadcast_sent',
      adminId: req.user.id,
      messageType: type,
    });

    res.json({
      success: true,
      message: 'Broadcast sent successfully',
    });
  })
);

export default router;
