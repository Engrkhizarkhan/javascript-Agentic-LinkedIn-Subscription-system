import { Router } from 'express';
import directusClient from '../services/directus.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { planBasedRateLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler, NotFoundError, AuthorizationError } from '../utils/errors.js';
import { validate, taskSchemas } from '../utils/validation.js';
import { TASK_STATUS, USER_ROLE } from '../config/constants.js';
import { pubsub, EVENTS } from '../graphql/schema/index.js';

const router = Router();

/**
 * @route GET /api/v1/tasks
 * @desc Get tasks for current user
 */
router.get('/',
  authenticate,
  validate(taskSchemas.query, 'query'),
  asyncHandler(async (req, res) => {
    const { status, subscriptionId, page, limit, sortBy, sortOrder, fromDate, toDate } = req.query;

    const filters = {
      offset: ((page || 1) - 1) * (limit || 20),
      limit: limit || 20,
      sort: `${sortOrder === 'asc' ? '' : '-'}${sortBy || 'created_at'}`,
    };

    if (status) filters.status = status;
    if (subscriptionId) filters.subscriptionId = subscriptionId;

    // Non-admins can only see their own tasks
    if (req.user.role !== USER_ROLE.ADMIN) {
      const subscriptions = await directusClient.getUserSubscriptions(req.user.id);
      filters.subscriptionIds = subscriptions.map(s => s.id);
    }

    const tasks = await directusClient.getTasks(filters);

    res.json({
      success: true,
      data: {
        items: tasks,
        pagination: {
          page: page || 1,
          limit: limit || 20,
          total: tasks.length,
          hasMore: tasks.length === (limit || 20),
        },
      },
    });
  })
);

/**
 * @route GET /api/v1/tasks/:id
 * @desc Get task by ID
 */
router.get('/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const task = await directusClient.getTask(id);
    if (!task) {
      throw new NotFoundError('Task');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN) {
      const subscription = await directusClient.getSubscription(task.subscription);
      if (subscription.user !== req.user.id) {
        throw new AuthorizationError('Access denied');
      }
    }

    res.json({
      success: true,
      data: task,
    });
  })
);

/**
 * @route POST /api/v1/tasks
 * @desc Create a new task
 */
router.post('/',
  authenticate,
  planBasedRateLimiter(),
  validate(taskSchemas.create),
  asyncHandler(async (req, res) => {
    const { prompt, subscriptionId, metadata, priority, scheduledFor } = req.body;

    // Verify subscription ownership
    const subscription = await directusClient.getSubscription(subscriptionId);
    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    // Create task
    const task = await directusClient.createTask({
      prompt,
      subscription: subscriptionId,
      metadata,
      priority: priority || 5,
      scheduled_for: scheduledFor,
      status: TASK_STATUS.PENDING,
    });

    // Publish event
    pubsub.publish(EVENTS.TASK_CREATED, {
      taskCreated: task,
      subscriptionId,
    });

    res.status(201).json({
      success: true,
      data: task,
    });
  })
);

/**
 * @route PATCH /api/v1/tasks/:id
 * @desc Update a task
 */
router.patch('/:id',
  authenticate,
  validate(taskSchemas.update),
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const task = await directusClient.getTask(id);
    if (!task) {
      throw new NotFoundError('Task');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN) {
      const subscription = await directusClient.getSubscription(task.subscription);
      if (subscription.user !== req.user.id) {
        throw new AuthorizationError('Access denied');
      }
    }

    const updatedTask = await directusClient.updateTask(id, req.body);

    // Publish event
    pubsub.publish(EVENTS.TASK_UPDATED, {
      taskUpdated: updatedTask,
      taskId: id,
    });

    res.json({
      success: true,
      data: updatedTask,
    });
  })
);

/**
 * @route POST /api/v1/tasks/:id/cancel
 * @desc Cancel a pending task
 */
router.post('/:id/cancel',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const task = await directusClient.getTask(id);
    if (!task) {
      throw new NotFoundError('Task');
    }

    if (task.status !== TASK_STATUS.PENDING) {
      throw new Error('Can only cancel pending tasks');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN) {
      const subscription = await directusClient.getSubscription(task.subscription);
      if (subscription.user !== req.user.id) {
        throw new AuthorizationError('Access denied');
      }
    }

    const updatedTask = await directusClient.updateTask(id, {
      status: TASK_STATUS.CANCELLED,
    });

    res.json({
      success: true,
      data: updatedTask,
    });
  })
);

/**
 * @route POST /api/v1/tasks/:id/retry
 * @desc Retry a failed task
 */
router.post('/:id/retry',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const task = await directusClient.getTask(id);
    if (!task) {
      throw new NotFoundError('Task');
    }

    if (task.status !== TASK_STATUS.FAILED) {
      throw new Error('Can only retry failed tasks');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN) {
      const subscription = await directusClient.getSubscription(task.subscription);
      if (subscription.user !== req.user.id) {
        throw new AuthorizationError('Access denied');
      }
    }

    const updatedTask = await directusClient.updateTask(id, {
      status: TASK_STATUS.PENDING,
      result: null,
      metadata: {
        ...task.metadata,
        retriedAt: new Date().toISOString(),
      },
    });

    // Publish event
    pubsub.publish(EVENTS.TASK_CREATED, {
      taskCreated: updatedTask,
      subscriptionId: task.subscription,
    });

    res.json({
      success: true,
      data: updatedTask,
    });
  })
);

/**
 * @route DELETE /api/v1/tasks/:id
 * @desc Delete a task (admin only)
 */
router.delete('/:id',
  authenticate,
  authorize(USER_ROLE.ADMIN),
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const task = await directusClient.getTask(id);
    if (!task) {
      throw new NotFoundError('Task');
    }

    // In practice, we'd soft delete or mark as deleted
    await directusClient.updateTask(id, {
      status: TASK_STATUS.CANCELLED,
      metadata: {
        ...task.metadata,
        deletedAt: new Date().toISOString(),
        deletedBy: req.user.id,
      },
    });

    res.json({
      success: true,
      message: 'Task deleted successfully',
    });
  })
);

/**
 * @route GET /api/v1/tasks/:id/logs
 * @desc Get logs for a task
 */
router.get('/:id/logs',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const task = await directusClient.getTask(id);
    if (!task) {
      throw new NotFoundError('Task');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN) {
      const subscription = await directusClient.getSubscription(task.subscription);
      if (subscription.user !== req.user.id) {
        throw new AuthorizationError('Access denied');
      }
    }

    const logs = await directusClient.getLogs({ taskId: id });

    res.json({
      success: true,
      data: logs,
    });
  })
);

export default router;
