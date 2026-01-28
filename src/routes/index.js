import { Router } from 'express';
import authRoutes from './auth.js';
import taskRoutes from './tasks.js';
import subscriptionRoutes from './subscriptions.js';
import linkedinRoutes from './linkedin.js';
import healthRoutes from './health.js';
import webhookRoutes from './webhooks.js';
import adminRoutes from './admin.js';

const router = Router();

// API version prefix
const API_VERSION = '/api/v1';

// Mount routes
router.use(`${API_VERSION}/auth`, authRoutes);
router.use(`${API_VERSION}/tasks`, taskRoutes);
router.use(`${API_VERSION}/subscriptions`, subscriptionRoutes);
router.use(`${API_VERSION}/linkedin`, linkedinRoutes);
router.use(`${API_VERSION}/webhooks`, webhookRoutes);
router.use(`${API_VERSION}/admin`, adminRoutes);

// Health routes at root level
router.use('/health', healthRoutes);

// API info endpoint
router.get(`${API_VERSION}`, (req, res) => {
  res.json({
    name: 'Agentic LinkedIn Subscription System API',
    version: '1.0.0',
    description: 'AI-powered LinkedIn subscription management system',
    documentation: '/docs',
    endpoints: {
      auth: `${API_VERSION}/auth`,
      tasks: `${API_VERSION}/tasks`,
      subscriptions: `${API_VERSION}/subscriptions`,
      linkedin: `${API_VERSION}/linkedin`,
      webhooks: `${API_VERSION}/webhooks`,
      admin: `${API_VERSION}/admin`,
      graphql: '/graphql',
      health: '/health',
    },
  });
});

export default router;
