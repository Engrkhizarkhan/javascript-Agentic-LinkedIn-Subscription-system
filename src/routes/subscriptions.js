import { Router } from 'express';
import directusClient from '../services/directus.js';
import linkedinService from '../services/linkedin.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler, NotFoundError, AuthorizationError, ValidationError } from '../utils/errors.js';
import { validate, subscriptionSchemas } from '../utils/validation.js';
import { USER_ROLE, SUBSCRIPTION_STATUS } from '../config/constants.js';

const router = Router();

/**
 * @route GET /api/v1/subscriptions
 * @desc Get subscriptions for current user
 */
router.get('/',
  authenticate,
  asyncHandler(async (req, res) => {
    const { page = 1, limit = 20 } = req.query;

    let subscriptions;
    
    if (req.user.role === USER_ROLE.ADMIN) {
      // Admins can see all subscriptions
      subscriptions = await directusClient.getUserSubscriptions(null, {
        offset: (page - 1) * limit,
        limit,
      });
    } else {
      subscriptions = await directusClient.getUserSubscriptions(req.user.id, {
        offset: (page - 1) * limit,
        limit,
      });
    }

    res.json({
      success: true,
      data: {
        items: subscriptions,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: subscriptions.length,
          hasMore: subscriptions.length === parseInt(limit),
        },
      },
    });
  })
);

/**
 * @route GET /api/v1/subscriptions/:id
 * @desc Get subscription by ID
 */
router.get('/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const subscription = await directusClient.getSubscription(id);
    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    // Add stats
    const tasks = await directusClient.getTasks({ subscriptionId: id });
    subscription.stats = {
      totalTasks: tasks.length,
      pendingTasks: tasks.filter(t => t.status === 'pending').length,
      completedTasks: tasks.filter(t => t.status === 'completed').length,
      failedTasks: tasks.filter(t => t.status === 'failed').length,
    };

    // Check LinkedIn connection status
    subscription.linkedinConnected = !!subscription.linkedin_access_token;
    
    // Remove sensitive data
    delete subscription.linkedin_access_token;
    delete subscription.linkedin_refresh_token;

    res.json({
      success: true,
      data: subscription,
    });
  })
);

/**
 * @route POST /api/v1/subscriptions
 * @desc Create a new subscription
 */
router.post('/',
  authenticate,
  validate(subscriptionSchemas.create),
  asyncHandler(async (req, res) => {
    const { name, linkedinProfileUrl, plan } = req.body;

    const subscription = await directusClient.createSubscription({
      name,
      linkedin_profile_url: linkedinProfileUrl,
      plan: plan || 'free',
      status: SUBSCRIPTION_STATUS.ACTIVE,
      user: req.user.id,
    });

    res.status(201).json({
      success: true,
      data: subscription,
    });
  })
);

/**
 * @route PATCH /api/v1/subscriptions/:id
 * @desc Update a subscription
 */
router.patch('/:id',
  authenticate,
  validate(subscriptionSchemas.update),
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const subscription = await directusClient.getSubscription(id);
    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    // Convert camelCase to snake_case for Directus
    const updateData = {};
    if (req.body.name) updateData.name = req.body.name;
    if (req.body.linkedinProfileUrl) updateData.linkedin_profile_url = req.body.linkedinProfileUrl;
    if (req.body.plan) updateData.plan = req.body.plan;
    if (req.body.status) updateData.status = req.body.status;

    const updatedSubscription = await directusClient.updateSubscription(id, updateData);

    res.json({
      success: true,
      data: updatedSubscription,
    });
  })
);

/**
 * @route DELETE /api/v1/subscriptions/:id
 * @desc Cancel/delete a subscription
 */
router.delete('/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const subscription = await directusClient.getSubscription(id);
    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    // Soft delete - mark as cancelled
    await directusClient.updateSubscription(id, {
      status: SUBSCRIPTION_STATUS.CANCELLED,
    });

    res.json({
      success: true,
      message: 'Subscription cancelled successfully',
    });
  })
);

/**
 * @route GET /api/v1/subscriptions/:id/linkedin/profile
 * @desc Get LinkedIn profile for subscription
 */
router.get('/:id/linkedin/profile',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const subscription = await directusClient.getSubscription(id);
    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    if (!subscription.linkedin_access_token) {
      throw new ValidationError('LinkedIn not connected');
    }

    const profile = await linkedinService.getProfile(subscription.linkedin_access_token);

    res.json({
      success: true,
      data: profile,
    });
  })
);

/**
 * @route POST /api/v1/subscriptions/:id/linkedin/disconnect
 * @desc Disconnect LinkedIn from subscription
 */
router.post('/:id/linkedin/disconnect',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const subscription = await directusClient.getSubscription(id);
    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    await directusClient.updateSubscription(id, {
      linkedin_access_token: null,
      linkedin_refresh_token: null,
      linkedin_token_expires: null,
    });

    res.json({
      success: true,
      message: 'LinkedIn disconnected successfully',
    });
  })
);

/**
 * @route GET /api/v1/subscriptions/:id/tasks
 * @desc Get tasks for a subscription
 */
router.get('/:id/tasks',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status, page = 1, limit = 20 } = req.query;

    const subscription = await directusClient.getSubscription(id);
    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    const filters = {
      subscriptionId: id,
      offset: (page - 1) * limit,
      limit,
    };

    if (status) {
      filters.status = status;
    }

    const tasks = await directusClient.getTasks(filters);

    res.json({
      success: true,
      data: {
        items: tasks,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: tasks.length,
          hasMore: tasks.length === parseInt(limit),
        },
      },
    });
  })
);

/**
 * @route POST /api/v1/subscriptions/:id/upgrade
 * @desc Upgrade subscription plan
 */
router.post('/:id/upgrade',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { plan } = req.body;

    const validPlans = ['basic', 'professional', 'enterprise'];
    if (!validPlans.includes(plan)) {
      throw new ValidationError('Invalid plan');
    }

    const subscription = await directusClient.getSubscription(id);
    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    // In production, integrate with payment provider here

    const updatedSubscription = await directusClient.updateSubscription(id, {
      plan,
    });

    res.json({
      success: true,
      data: updatedSubscription,
      message: `Upgraded to ${plan} plan successfully`,
    });
  })
);

export default router;
