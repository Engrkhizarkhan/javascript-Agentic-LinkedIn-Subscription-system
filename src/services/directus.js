import axios from 'axios';
import config from '../config/index.js';
import logger, { logExternalCall } from '../utils/logger.js';
import { ExternalServiceError } from '../utils/errors.js';
import cacheService from './cache.js';

/**
 * Directus Client Service
 * BaaS integration for data management
 */

class DirectusClient {
  constructor() {
    this.baseUrl = config.directus.url;
    this.staticToken = config.directus.staticToken;
    this.client = axios.create({
      baseURL: this.baseUrl,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    this.setupInterceptors();
  }

  /**
   * Setup axios interceptors for logging and error handling
   */
  setupInterceptors() {
    // Request interceptor
    this.client.interceptors.request.use(
      (config) => {
        config.metadata = { startTime: Date.now() };
        
        // Add authentication
        if (this.staticToken) {
          config.headers.Authorization = `Bearer ${this.staticToken}`;
        }
        
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor
    this.client.interceptors.response.use(
      (response) => {
        const duration = Date.now() - response.config.metadata.startTime;
        logExternalCall('directus', response.config.url, duration, true);
        return response;
      },
      (error) => {
        const duration = error.config?.metadata 
          ? Date.now() - error.config.metadata.startTime 
          : 0;
        
        logExternalCall('directus', error.config?.url || 'unknown', duration, false, {
          status: error.response?.status,
          message: error.message,
        });
        
        return Promise.reject(error);
      }
    );
  }

  /**
   * Set user token for authenticated requests
   * @param {string} token - User access token
   */
  setUserToken(token) {
    this.userToken = token;
  }

  /**
   * Get headers with appropriate authentication
   * @param {boolean} useUserToken - Whether to use user token
   * @returns {Object} Headers object
   */
  getHeaders(useUserToken = false) {
    const token = useUserToken && this.userToken ? this.userToken : this.staticToken;
    return {
      Authorization: `Bearer ${token}`,
    };
  }

  // ==================== Users ====================

  /**
   * Get user by ID
   * @param {number} id - User ID
   * @returns {Promise<Object>} User object
   */
  async getUser(id) {
    const cacheKey = `user:${id}`;
    
    return cacheService.getOrSet('users', cacheKey, async () => {
      try {
        const response = await this.client.get(`/items/users/${id}`);
        return response.data.data;
      } catch (error) {
        throw new ExternalServiceError('directus', `Failed to get user: ${error.message}`);
      }
    });
  }

  /**
   * Get user by email
   * @param {string} email - User email
   * @returns {Promise<Object|null>} User object or null
   */
  async getUserByEmail(email) {
    try {
      const response = await this.client.get('/items/users', {
        params: {
          filter: { email: { _eq: email } },
          limit: 1,
        },
      });
      return response.data.data[0] || null;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to get user by email: ${error.message}`);
    }
  }

  /**
   * Create user
   * @param {Object} userData - User data
   * @returns {Promise<Object>} Created user
   */
  async createUser(userData) {
    try {
      const response = await this.client.post('/items/users', userData);
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to create user: ${error.message}`);
    }
  }

  /**
   * Update user
   * @param {number} id - User ID
   * @param {Object} userData - Updated data
   * @returns {Promise<Object>} Updated user
   */
  async updateUser(id, userData) {
    try {
      const response = await this.client.patch(`/items/users/${id}`, userData);
      cacheService.delete('users', `user:${id}`);
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to update user: ${error.message}`);
    }
  }

  // ==================== Subscriptions ====================

  /**
   * Get subscription by ID
   * @param {number} id - Subscription ID
   * @returns {Promise<Object>} Subscription object
   */
  async getSubscription(id) {
    const cacheKey = `subscription:${id}`;
    
    return cacheService.getOrSet('subscriptions', cacheKey, async () => {
      try {
        const response = await this.client.get(`/items/subscriptions/${id}`, {
          params: {
            fields: '*,user.*',
          },
        });
        return response.data.data;
      } catch (error) {
        throw new ExternalServiceError('directus', `Failed to get subscription: ${error.message}`);
      }
    });
  }

  /**
   * Get subscriptions for a user
   * @param {number} userId - User ID
   * @param {Object} options - Query options
   * @returns {Promise<Array>} Subscriptions array
   */
  async getUserSubscriptions(userId, options = {}) {
    try {
      const response = await this.client.get('/items/subscriptions', {
        params: {
          filter: { user: { _eq: userId } },
          limit: options.limit || 100,
          offset: options.offset || 0,
          sort: options.sort || '-created_at',
        },
      });
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to get user subscriptions: ${error.message}`);
    }
  }

  /**
   * Create subscription
   * @param {Object} subscriptionData - Subscription data
   * @returns {Promise<Object>} Created subscription
   */
  async createSubscription(subscriptionData) {
    try {
      const response = await this.client.post('/items/subscriptions', subscriptionData);
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to create subscription: ${error.message}`);
    }
  }

  /**
   * Update subscription
   * @param {number} id - Subscription ID
   * @param {Object} data - Updated data
   * @returns {Promise<Object>} Updated subscription
   */
  async updateSubscription(id, data) {
    try {
      const response = await this.client.patch(`/items/subscriptions/${id}`, data);
      cacheService.delete('subscriptions', `subscription:${id}`);
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to update subscription: ${error.message}`);
    }
  }

  // ==================== Tasks ====================

  /**
   * Get task by ID
   * @param {number} id - Task ID
   * @returns {Promise<Object>} Task object
   */
  async getTask(id) {
    try {
      const response = await this.client.get(`/items/tasks/${id}`, {
        params: {
          fields: '*,subscription.*',
        },
      });
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to get task: ${error.message}`);
    }
  }

  /**
   * Get tasks with filters
   * @param {Object} filters - Query filters
   * @returns {Promise<Array>} Tasks array
   */
  async getTasks(filters = {}) {
    try {
      const params = {
        limit: filters.limit || 100,
        offset: filters.offset || 0,
        sort: filters.sort || '-created_at',
        fields: '*,subscription.*',
      };

      if (filters.status) {
        params.filter = { ...params.filter, status: { _eq: filters.status } };
      }
      if (filters.subscriptionId) {
        params.filter = { ...params.filter, subscription: { _eq: filters.subscriptionId } };
      }

      const response = await this.client.get('/items/tasks', { params });
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to get tasks: ${error.message}`);
    }
  }

  /**
   * Get pending tasks for processing
   * @param {number} limit - Maximum tasks to fetch
   * @returns {Promise<Array>} Pending tasks
   */
  async getPendingTasks(limit = 10) {
    try {
      const response = await this.client.get('/items/tasks', {
        params: {
          filter: { status: { _eq: 'pending' } },
          sort: ['priority', '-created_at'],
          limit,
          fields: '*,subscription.*,subscription.user.*',
        },
      });
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to get pending tasks: ${error.message}`);
    }
  }

  /**
   * Create task
   * @param {Object} taskData - Task data
   * @returns {Promise<Object>} Created task
   */
  async createTask(taskData) {
    try {
      const response = await this.client.post('/items/tasks', {
        ...taskData,
        status: taskData.status || 'pending',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to create task: ${error.message}`);
    }
  }

  /**
   * Update task
   * @param {number} id - Task ID
   * @param {Object} data - Updated data
   * @returns {Promise<Object>} Updated task
   */
  async updateTask(id, data) {
    try {
      const response = await this.client.patch(`/items/tasks/${id}`, {
        ...data,
        updated_at: new Date().toISOString(),
      });
      cacheService.delete('tasks', `task:${id}`);
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to update task: ${error.message}`);
    }
  }

  // ==================== Logs ====================

  /**
   * Create log entry
   * @param {Object} logData - Log data
   * @returns {Promise<Object>} Created log
   */
  async createLog(logData) {
    try {
      const response = await this.client.post('/items/logs', {
        ...logData,
        created_at: new Date().toISOString(),
      });
      return response.data.data;
    } catch (error) {
      // Don't throw for logging failures
      logger.error({
        type: 'directus_log_failed',
        error: error.message,
        logData,
      });
      return null;
    }
  }

  /**
   * Get logs with filters
   * @param {Object} filters - Query filters
   * @returns {Promise<Array>} Logs array
   */
  async getLogs(filters = {}) {
    try {
      const params = {
        limit: filters.limit || 100,
        offset: filters.offset || 0,
        sort: filters.sort || '-created_at',
      };

      if (filters.taskId) {
        params.filter = { ...params.filter, task: { _eq: filters.taskId } };
      }
      if (filters.level) {
        params.filter = { ...params.filter, level: { _eq: filters.level } };
      }

      const response = await this.client.get('/items/logs', { params });
      return response.data.data;
    } catch (error) {
      throw new ExternalServiceError('directus', `Failed to get logs: ${error.message}`);
    }
  }

  // ==================== Health ====================

  /**
   * Check Directus health
   * @returns {Promise<Object>} Health status
   */
  async healthCheck() {
    try {
      const response = await this.client.get('/server/health');
      return {
        status: 'healthy',
        directus: response.data,
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        error: error.message,
      };
    }
  }
}

// Singleton instance
const directusClient = new DirectusClient();

export default directusClient;

export { DirectusClient };
