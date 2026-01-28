import { WebSocket } from 'ws';
import { v4 as uuidv4 } from 'uuid';
import logger from '../../utils/logger.js';
import { MCP_MESSAGE_TYPE, MCP_AGENT_TYPE } from '../../config/constants.js';

/**
 * MCP Client
 * Client for connecting to MCP server as an agent
 */

class McpClient {
  constructor(options = {}) {
    this.serverUrl = options.serverUrl || 'ws://localhost:8080';
    this.agentType = options.agentType || MCP_AGENT_TYPE.ORCHESTRATOR;
    this.capabilities = options.capabilities || [];
    this.metadata = options.metadata || {};
    
    this.ws = null;
    this.clientId = null;
    this.agentId = null;
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = options.maxReconnectAttempts || 10;
    this.reconnectDelay = options.reconnectDelay || 1000;
    
    this.pendingRequests = new Map();
    this.eventHandlers = new Map();
  }

  /**
   * Connect to MCP server
   * @returns {Promise<void>}
   */
  async connect() {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.serverUrl);

        this.ws.on('open', async () => {
          this.isConnected = true;
          this.reconnectAttempts = 0;
          
          logger.info({
            type: 'mcp_client_connected',
            serverUrl: this.serverUrl,
          });

          // Register as agent
          try {
            const result = await this.registerAgent();
            this.agentId = result.agentId;
            resolve();
          } catch (error) {
            reject(error);
          }
        });

        this.ws.on('message', (data) => this.handleMessage(data));
        this.ws.on('close', () => this.handleClose());
        this.ws.on('error', (error) => this.handleError(error, reject));

      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Register as an agent
   * @returns {Promise<Object>}
   */
  async registerAgent() {
    return this.request('agent.register', {
      agentType: this.agentType,
      capabilities: this.capabilities,
      metadata: this.metadata,
    });
  }

  /**
   * Handle incoming message
   * @param {Buffer} data - Message data
   */
  handleMessage(data) {
    try {
      const message = JSON.parse(data.toString());

      switch (message.type) {
        case MCP_MESSAGE_TYPE.RESPONSE:
          this.handleResponse(message);
          break;
        case MCP_MESSAGE_TYPE.REQUEST:
          this.handleRequest(message);
          break;
        case MCP_MESSAGE_TYPE.NOTIFICATION:
          this.handleNotification(message);
          break;
        case MCP_MESSAGE_TYPE.ERROR:
          this.handleErrorMessage(message);
          break;
      }
    } catch (error) {
      logger.error({
        type: 'mcp_client_message_error',
        error: error.message,
      });
    }
  }

  /**
   * Handle response message
   * @param {Object} message - Response message
   */
  handleResponse(message) {
    const { id, result, error } = message;
    const pending = this.pendingRequests.get(id);

    if (!pending) return;

    clearTimeout(pending.timeout);
    this.pendingRequests.delete(id);

    if (error) {
      pending.reject(new Error(error.message));
    } else {
      pending.resolve(result);
    }
  }

  /**
   * Handle request message (task execution)
   * @param {Object} message - Request message
   */
  async handleRequest(message) {
    const { id, method, params } = message;

    try {
      const handler = this.eventHandlers.get(method);
      if (!handler) {
        throw new Error(`No handler for method: ${method}`);
      }

      const result = await handler(params);
      this.sendResponse(id, result);
    } catch (error) {
      this.sendError(id, 'EXECUTION_ERROR', error.message);
    }
  }

  /**
   * Handle notification message
   * @param {Object} message - Notification message
   */
  handleNotification(message) {
    const { event, data } = message;
    
    if (event === 'connected') {
      this.clientId = data.clientId;
      return;
    }

    const handlers = this.eventHandlers.get(`notification:${event}`);
    if (handlers) {
      handlers(data);
    }
  }

  /**
   * Handle error message
   * @param {Object} message - Error message
   */
  handleErrorMessage(message) {
    const { id, error } = message;
    const pending = this.pendingRequests.get(id);

    if (pending) {
      clearTimeout(pending.timeout);
      this.pendingRequests.delete(id);
      pending.reject(new Error(error.message));
    }
  }

  /**
   * Handle connection close
   */
  handleClose() {
    this.isConnected = false;
    this.agentId = null;

    logger.warn({
      type: 'mcp_client_disconnected',
      reconnectAttempts: this.reconnectAttempts,
    });

    // Attempt reconnection
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      setTimeout(() => {
        this.connect().catch((error) => {
          logger.error({
            type: 'mcp_reconnect_failed',
            error: error.message,
          });
        });
      }, this.reconnectDelay * this.reconnectAttempts);
    }
  }

  /**
   * Handle connection error
   * @param {Error} error - Error object
   * @param {Function} reject - Promise reject function
   */
  handleError(error, reject) {
    logger.error({
      type: 'mcp_client_error',
      error: error.message,
    });

    if (!this.isConnected && reject) {
      reject(error);
    }
  }

  /**
   * Send request to server
   * @param {string} method - Method name
   * @param {Object} params - Parameters
   * @param {number} timeout - Timeout in ms
   * @returns {Promise<*>}
   */
  request(method, params, timeout = 30000) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        return reject(new Error('Not connected to MCP server'));
      }

      const id = uuidv4();

      const timeoutHandle = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error('Request timeout'));
      }, timeout);

      this.pendingRequests.set(id, {
        resolve,
        reject,
        timeout: timeoutHandle,
      });

      this.send({
        type: MCP_MESSAGE_TYPE.REQUEST,
        id,
        method,
        params,
      });
    });
  }

  /**
   * Send response
   * @param {string} id - Request ID
   * @param {*} result - Result data
   */
  sendResponse(id, result) {
    this.send({
      type: MCP_MESSAGE_TYPE.RESPONSE,
      id,
      result,
    });
  }

  /**
   * Send error response
   * @param {string} id - Request ID
   * @param {string} code - Error code
   * @param {string} message - Error message
   */
  sendError(id, code, message) {
    this.send({
      type: MCP_MESSAGE_TYPE.ERROR,
      id,
      error: { code, message },
    });
  }

  /**
   * Send notification
   * @param {string} event - Event name
   * @param {Object} data - Event data
   */
  notify(event, data) {
    this.send({
      type: MCP_MESSAGE_TYPE.NOTIFICATION,
      event,
      data,
    });
  }

  /**
   * Send message to server
   * @param {Object} message - Message to send
   */
  send(message) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  /**
   * Register event handler
   * @param {string} event - Event name
   * @param {Function} handler - Handler function
   */
  on(event, handler) {
    this.eventHandlers.set(event, handler);
  }

  /**
   * Remove event handler
   * @param {string} event - Event name
   */
  off(event) {
    this.eventHandlers.delete(event);
  }

  /**
   * Route task to another agent
   * @param {string} taskType - Task type
   * @param {Object} payload - Task payload
   * @param {string} targetAgent - Target agent ID (optional)
   * @returns {Promise<*>}
   */
  routeTask(taskType, payload, targetAgent = null) {
    return this.request('task.route', {
      taskType,
      payload,
      targetAgent,
    });
  }

  /**
   * Broadcast message to all clients
   * @param {string} event - Event name
   * @param {Object} data - Event data
   */
  broadcast(event, data) {
    return this.request('broadcast', { event, data });
  }

  /**
   * Get list of registered agents
   * @returns {Promise<Array>}
   */
  listAgents() {
    return this.request('agent.list');
  }

  /**
   * Disconnect from server
   */
  disconnect() {
    if (this.agentId) {
      this.request('agent.unregister', { agentId: this.agentId })
        .catch(() => {});
    }

    this.maxReconnectAttempts = 0; // Prevent reconnection
    
    if (this.ws) {
      this.ws.close();
    }
  }
}

export default McpClient;

export { McpClient };
