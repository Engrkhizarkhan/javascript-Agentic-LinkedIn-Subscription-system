import { Router } from 'express';
import crypto from 'crypto';
import axios from 'axios';
import { authenticate, authorize, apiKeyAuth } from '../middleware/auth.js';
import { webhookRateLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler, NotFoundError, ValidationError } from '../utils/errors.js';
import { validate, webhookSchemas } from '../utils/validation.js';
import { USER_ROLE } from '../config/constants.js';
import logger from '../utils/logger.js';

const router = Router();

// In-memory webhook storage (use database in production)
const webhooks = new Map();

/**
 * @route GET /api/v1/webhooks
 * @desc Get all webhooks for current user
 */
router.get('/',
  authenticate,
  asyncHandler(async (req, res) => {
    const userWebhooks = [];
    
    for (const [id, webhook] of webhooks) {
      if (webhook.userId === req.user.id || req.user.role === USER_ROLE.ADMIN) {
        userWebhooks.push({
          id,
          url: webhook.url,
          events: webhook.events,
          active: webhook.active,
          createdAt: webhook.createdAt,
          lastTriggeredAt: webhook.lastTriggeredAt,
          deliveryCount: webhook.deliveryCount,
        });
      }
    }

    res.json({
      success: true,
      data: userWebhooks,
    });
  })
);

/**
 * @route POST /api/v1/webhooks
 * @desc Create a new webhook
 */
router.post('/',
  authenticate,
  validate(webhookSchemas.create),
  asyncHandler(async (req, res) => {
    const { url, events, secret } = req.body;

    const id = crypto.randomUUID();
    const webhookSecret = secret || crypto.randomBytes(32).toString('hex');

    const webhook = {
      id,
      url,
      events,
      secret: webhookSecret,
      active: true,
      userId: req.user.id,
      createdAt: new Date().toISOString(),
      lastTriggeredAt: null,
      deliveryCount: 0,
    };

    webhooks.set(id, webhook);

    logger.info({
      type: 'webhook_created',
      webhookId: id,
      userId: req.user.id,
      events,
    });

    res.status(201).json({
      success: true,
      data: {
        id,
        url,
        events,
        secret: webhookSecret,
        active: true,
        createdAt: webhook.createdAt,
      },
    });
  })
);

/**
 * @route PATCH /api/v1/webhooks/:id
 * @desc Update a webhook
 */
router.patch('/:id',
  authenticate,
  validate(webhookSchemas.update),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const webhook = webhooks.get(id);

    if (!webhook) {
      throw new NotFoundError('Webhook');
    }

    if (webhook.userId !== req.user.id && req.user.role !== USER_ROLE.ADMIN) {
      throw new Error('Access denied');
    }

    const { url, events, secret, active } = req.body;

    if (url) webhook.url = url;
    if (events) webhook.events = events;
    if (secret) webhook.secret = secret;
    if (typeof active === 'boolean') webhook.active = active;

    webhooks.set(id, webhook);

    res.json({
      success: true,
      data: {
        id,
        url: webhook.url,
        events: webhook.events,
        active: webhook.active,
      },
    });
  })
);

/**
 * @route DELETE /api/v1/webhooks/:id
 * @desc Delete a webhook
 */
router.delete('/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const webhook = webhooks.get(id);

    if (!webhook) {
      throw new NotFoundError('Webhook');
    }

    if (webhook.userId !== req.user.id && req.user.role !== USER_ROLE.ADMIN) {
      throw new Error('Access denied');
    }

    webhooks.delete(id);

    logger.info({
      type: 'webhook_deleted',
      webhookId: id,
      userId: req.user.id,
    });

    res.json({
      success: true,
      message: 'Webhook deleted successfully',
    });
  })
);

/**
 * @route POST /api/v1/webhooks/:id/test
 * @desc Test a webhook by sending a test payload
 */
router.post('/:id/test',
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const webhook = webhooks.get(id);

    if (!webhook) {
      throw new NotFoundError('Webhook');
    }

    if (webhook.userId !== req.user.id && req.user.role !== USER_ROLE.ADMIN) {
      throw new Error('Access denied');
    }

    const testPayload = {
      event: 'webhook.test',
      timestamp: new Date().toISOString(),
      data: {
        message: 'This is a test webhook delivery',
      },
    };

    try {
      const result = await deliverWebhook(webhook, testPayload);
      
      res.json({
        success: true,
        data: {
          delivered: result.success,
          statusCode: result.statusCode,
          responseTime: result.responseTime,
        },
      });
    } catch (error) {
      res.json({
        success: false,
        error: error.message,
      });
    }
  })
);

/**
 * Deliver webhook payload
 * @param {Object} webhook - Webhook configuration
 * @param {Object} payload - Payload to deliver
 * @returns {Promise<Object>} Delivery result
 */
async function deliverWebhook(webhook, payload) {
  const timestamp = Date.now();
  const payloadString = JSON.stringify(payload);
  
  // Create signature
  const signature = crypto
    .createHmac('sha256', webhook.secret)
    .update(`${timestamp}.${payloadString}`)
    .digest('hex');

  const startTime = Date.now();

  try {
    const response = await axios.post(webhook.url, payload, {
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': `t=${timestamp},v1=${signature}`,
        'X-Webhook-ID': webhook.id,
        'X-Webhook-Event': payload.event,
      },
      timeout: 30000,
    });

    const responseTime = Date.now() - startTime;

    // Update webhook stats
    webhook.lastTriggeredAt = new Date().toISOString();
    webhook.deliveryCount++;
    webhooks.set(webhook.id, webhook);

    logger.info({
      type: 'webhook_delivered',
      webhookId: webhook.id,
      event: payload.event,
      statusCode: response.status,
      responseTime,
    });

    return {
      success: true,
      statusCode: response.status,
      responseTime,
    };
  } catch (error) {
    const responseTime = Date.now() - startTime;

    logger.error({
      type: 'webhook_delivery_failed',
      webhookId: webhook.id,
      event: payload.event,
      error: error.message,
      responseTime,
    });

    return {
      success: false,
      statusCode: error.response?.status,
      responseTime,
      error: error.message,
    };
  }
}

/**
 * Trigger webhooks for an event
 * @param {string} event - Event name
 * @param {Object} data - Event data
 * @param {number} userId - User ID to filter webhooks (optional)
 */
export async function triggerWebhooks(event, data, userId = null) {
  const payload = {
    event,
    timestamp: new Date().toISOString(),
    data,
  };

  const deliveries = [];

  for (const [, webhook] of webhooks) {
    if (!webhook.active) continue;
    if (!webhook.events.includes(event)) continue;
    if (userId && webhook.userId !== userId) continue;

    deliveries.push(deliverWebhook(webhook, payload));
  }

  const results = await Promise.allSettled(deliveries);
  
  return {
    total: deliveries.length,
    succeeded: results.filter(r => r.status === 'fulfilled' && r.value.success).length,
    failed: results.filter(r => r.status === 'rejected' || (r.status === 'fulfilled' && !r.value.success)).length,
  };
}

/**
 * @route POST /api/v1/webhooks/incoming/:endpoint
 * @desc Receive incoming webhooks from external services
 */
router.post('/incoming/:endpoint',
  webhookRateLimiter,
  asyncHandler(async (req, res) => {
    const { endpoint } = req.params;

    logger.info({
      type: 'incoming_webhook',
      endpoint,
      body: req.body,
    });

    // Process based on endpoint
    switch (endpoint) {
      case 'linkedin':
        // Handle LinkedIn webhooks
        break;
      case 'stripe':
        // Handle Stripe payment webhooks
        break;
      default:
        // Generic webhook handling
        break;
    }

    res.json({ received: true });
  })
);

export default router;
