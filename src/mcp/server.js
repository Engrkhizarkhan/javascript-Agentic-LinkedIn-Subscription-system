import { WebSocketServer, WebSocket } from 'ws';
import { v4 as uuidv4 } from 'uuid';
import config from '../../config/index.js';
import logger, { logMcpEvent } from '../../utils/logger.js';
import { MCP_MESSAGE_TYPE, MCP_AGENT_TYPE } from '../../config/constants.js';

/**
 * MCP (Model Context Protocol) Server
 * WebSocket-based agent routing and collaboration system
 */

class McpServer {
  constructor() {
    this.wss = null;
    this.clients = new Map(); // clientId -> WebSocket
    this.agents = new Map(); // agentId -> agent info
    this.pendingRequests = new Map(); // requestId -> { resolve, reject, timeout }
    this.messageHandlers = new Map();
    
    this.setupDefaultHandlers();
  }

  /**
   * Start the MCP WebSocket server
   * @param {number} port - Port to listen on
   */
  start(port = config.mcp.port) {
    this.wss = new WebSocketServer({ 
      port,
      maxPayload: 10 * 1024 * 1024, // 10MB max message size
    });

    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
    this.wss.on('error', (error) => this.handleServerError(error));

    // Heartbeat interval
    this.heartbeatInterval = setInterval(() => {
      this.sendHeartbeats();
    }, config.mcp.heartbeatInterval);

    logger.info({
      type: 'mcp_server_started',
      port,
      maxConnections: config.mcp.maxConnections,
    });
  }

  /**
   * Handle new WebSocket connection
   * @param {WebSocket} ws - WebSocket connection
   * @param {Object} req - HTTP request
   */
  handleConnection(ws, req) {
    const clientId = uuidv4();
    
    ws.clientId = clientId;
    ws.isAlive = true;
    ws.lastActivity = Date.now();

    this.clients.set(clientId, ws);

    logMcpEvent('client_connected', {
      clientId,
      ip: req.socket.remoteAddress,
      totalClients: this.clients.size,
    });

    // Send welcome message
    this.sendMessage(ws, {
      type: MCP_MESSAGE_TYPE.NOTIFICATION,
      event: 'connected',
      data: { clientId },
    });

    // Setup event handlers
    ws.on('message', (data) => this.handleMessage(ws, data));
    ws.on('close', () => this.handleClose(ws));
    ws.on('error', (error) => this.handleClientError(ws, error));
    ws.on('pong', () => {
      ws.isAlive = true;
      ws.lastActivity = Date.now();
    });
  }

  /**
   * Handle incoming message
   * @param {WebSocket} ws - WebSocket connection
   * @param {Buffer} data - Message data
   */
  async handleMessage(ws, data) {
    try {
      const message = JSON.parse(data.toString());
      
      logMcpEvent('message_received', {
        clientId: ws.clientId,
        type: message.type,
        method: message.method,
      });

      ws.lastActivity = Date.now();

      switch (message.type) {
        case MCP_MESSAGE_TYPE.REQUEST:
          await this.handleRequest(ws, message);
          break;
        case MCP_MESSAGE_TYPE.RESPONSE:
          this.handleResponse(message);
          break;
        case MCP_MESSAGE_TYPE.NOTIFICATION:
          this.handleNotification(ws, message);
          break;
        default:
          this.sendError(ws, message.id, 'INVALID_MESSAGE_TYPE', 'Unknown message type');
      }
    } catch (error) {
      logger.error({
        type: 'mcp_message_error',
        clientId: ws.clientId,
        error: error.message,
      });
      this.sendError(ws, null, 'PARSE_ERROR', 'Invalid message format');
    }
  }

  /**
   * Handle request message
   * @param {WebSocket} ws - WebSocket connection
   * @param {Object} message - Request message
   */
  async handleRequest(ws, message) {
    const { id, method, params } = message;

    const handler = this.messageHandlers.get(method);
    if (!handler) {
      return this.sendError(ws, id, 'METHOD_NOT_FOUND', `Method '${method}' not found`);
    }

    try {
      const result = await handler(params, ws);
      this.sendResponse(ws, id, result);
    } catch (error) {
      this.sendError(ws, id, 'HANDLER_ERROR', error.message);
    }
  }

  /**
   * Handle response message
   * @param {Object} message - Response message
   */
  handleResponse(message) {
    const { id, result, error } = message;
    const pending = this.pendingRequests.get(id);

    if (!pending) {
      logger.warn({
        type: 'mcp_orphan_response',
        requestId: id,
      });
      return;
    }

    clearTimeout(pending.timeout);
    this.pendingRequests.delete(id);

    if (error) {
      pending.reject(new Error(error.message));
    } else {
      pending.resolve(result);
    }
  }

  /**
   * Handle notification message
   * @param {WebSocket} ws - WebSocket connection
   * @param {Object} message - Notification message
   */
  handleNotification(ws, message) {
    const { event, data } = message;

    // Broadcast to relevant clients
    this.broadcast({
      type: MCP_MESSAGE_TYPE.NOTIFICATION,
      event,
      data,
      source: ws.clientId,
    }, ws.clientId);
  }

  /**
   * Handle connection close
   * @param {WebSocket} ws - WebSocket connection
   */
  handleClose(ws) {
    const clientId = ws.clientId;
    
    // Remove from clients
    this.clients.delete(clientId);

    // Remove from agents if registered
    for (const [agentId, agent] of this.agents) {
      if (agent.clientId === clientId) {
        this.agents.delete(agentId);
      }
    }

    logMcpEvent('client_disconnected', {
      clientId,
      totalClients: this.clients.size,
    });
  }

  /**
   * Handle client error
   * @param {WebSocket} ws - WebSocket connection
   * @param {Error} error - Error object
   */
  handleClientError(ws, error) {
    logger.error({
      type: 'mcp_client_error',
      clientId: ws.clientId,
      error: error.message,
    });
  }

  /**
   * Handle server error
   * @param {Error} error - Error object
   */
  handleServerError(error) {
    logger.error({
      type: 'mcp_server_error',
      error: error.message,
    });
  }

  /**
   * Setup default message handlers
   */
  setupDefaultHandlers() {
    // Agent registration
    this.registerHandler('agent.register', async (params, ws) => {
      const { agentType, capabilities, metadata } = params;
      
      if (!Object.values(MCP_AGENT_TYPE).includes(agentType)) {
        throw new Error(`Invalid agent type: ${agentType}`);
      }

      const agentId = uuidv4();
      this.agents.set(agentId, {
        id: agentId,
        type: agentType,
        capabilities: capabilities || [],
        metadata: metadata || {},
        clientId: ws.clientId,
        registeredAt: Date.now(),
      });

      logMcpEvent('agent_registered', {
        agentId,
        agentType,
        capabilities,
      });

      return { agentId, status: 'registered' };
    });

    // Agent unregistration
    this.registerHandler('agent.unregister', async (params) => {
      const { agentId } = params;
      
      if (!this.agents.has(agentId)) {
        throw new Error('Agent not found');
      }

      this.agents.delete(agentId);
      
      logMcpEvent('agent_unregistered', { agentId });
      
      return { status: 'unregistered' };
    });

    // List agents
    this.registerHandler('agent.list', async () => {
      return Array.from(this.agents.values()).map(agent => ({
        id: agent.id,
        type: agent.type,
        capabilities: agent.capabilities,
        registeredAt: agent.registeredAt,
      }));
    });

    // Route task to agent
    this.registerHandler('task.route', async (params) => {
      const { taskType, payload, targetAgent } = params;
      
      let agent;
      if (targetAgent) {
        agent = this.agents.get(targetAgent);
      } else {
        // Find suitable agent based on task type
        agent = this.findAgentForTask(taskType);
      }

      if (!agent) {
        throw new Error(`No suitable agent found for task type: ${taskType}`);
      }

      // Forward to agent
      const agentWs = this.clients.get(agent.clientId);
      if (!agentWs || agentWs.readyState !== WebSocket.OPEN) {
        throw new Error('Agent not available');
      }

      return this.request(agentWs, 'task.execute', { taskType, payload });
    });

    // Broadcast message
    this.registerHandler('broadcast', async (params, ws) => {
      const { event, data } = params;
      this.broadcast({
        type: MCP_MESSAGE_TYPE.NOTIFICATION,
        event,
        data,
      }, ws.clientId);
      return { status: 'broadcasted' };
    });

    // Health check
    this.registerHandler('health', async () => {
      return {
        status: 'healthy',
        clients: this.clients.size,
        agents: this.agents.size,
        uptime: process.uptime(),
      };
    });
  }

  /**
   * Register a message handler
   * @param {string} method - Method name
   * @param {Function} handler - Handler function
   */
  registerHandler(method, handler) {
    this.messageHandlers.set(method, handler);
  }

  /**
   * Find suitable agent for task
   * @param {string} taskType - Task type
   * @returns {Object|null} Agent or null
   */
  findAgentForTask(taskType) {
    for (const agent of this.agents.values()) {
      if (agent.capabilities.includes(taskType) || agent.type === taskType) {
        return agent;
      }
    }
    return null;
  }

  /**
   * Send message to client
   * @param {WebSocket} ws - WebSocket connection
   * @param {Object} message - Message to send
   */
  sendMessage(ws, message) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  /**
   * Send response
   * @param {WebSocket} ws - WebSocket connection
   * @param {string} id - Request ID
   * @param {*} result - Result data
   */
  sendResponse(ws, id, result) {
    this.sendMessage(ws, {
      type: MCP_MESSAGE_TYPE.RESPONSE,
      id,
      result,
    });
  }

  /**
   * Send error response
   * @param {WebSocket} ws - WebSocket connection
   * @param {string} id - Request ID
   * @param {string} code - Error code
   * @param {string} message - Error message
   */
  sendError(ws, id, code, message) {
    this.sendMessage(ws, {
      type: MCP_MESSAGE_TYPE.ERROR,
      id,
      error: { code, message },
    });
  }

  /**
   * Send request and wait for response
   * @param {WebSocket} ws - WebSocket connection
   * @param {string} method - Method name
   * @param {Object} params - Parameters
   * @param {number} timeout - Timeout in ms
   * @returns {Promise<*>} Response result
   */
  request(ws, method, params, timeout = 30000) {
    return new Promise((resolve, reject) => {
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

      this.sendMessage(ws, {
        type: MCP_MESSAGE_TYPE.REQUEST,
        id,
        method,
        params,
      });
    });
  }

  /**
   * Broadcast message to all clients
   * @param {Object} message - Message to broadcast
   * @param {string} excludeClientId - Client ID to exclude
   */
  broadcast(message, excludeClientId = null) {
    for (const [clientId, ws] of this.clients) {
      if (clientId !== excludeClientId && ws.readyState === WebSocket.OPEN) {
        this.sendMessage(ws, message);
      }
    }
  }

  /**
   * Send heartbeats to all clients
   */
  sendHeartbeats() {
    const now = Date.now();
    const timeout = config.mcp.heartbeatInterval * 2;

    for (const [clientId, ws] of this.clients) {
      if (!ws.isAlive) {
        logger.warn({
          type: 'mcp_client_timeout',
          clientId,
        });
        ws.terminate();
        this.clients.delete(clientId);
        continue;
      }

      // Check for inactive clients
      if (now - ws.lastActivity > timeout) {
        ws.isAlive = false;
      }

      ws.ping();
    }
  }

  /**
   * Stop the MCP server
   */
  stop() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }

    // Close all connections
    for (const [, ws] of this.clients) {
      ws.close(1000, 'Server shutting down');
    }

    if (this.wss) {
      this.wss.close(() => {
        logger.info({ type: 'mcp_server_stopped' });
      });
    }
  }

  /**
   * Get server stats
   * @returns {Object} Server statistics
   */
  getStats() {
    return {
      clients: this.clients.size,
      agents: this.agents.size,
      pendingRequests: this.pendingRequests.size,
      agentTypes: Array.from(this.agents.values()).reduce((acc, agent) => {
        acc[agent.type] = (acc[agent.type] || 0) + 1;
        return acc;
      }, {}),
    };
  }
}

// Singleton instance
const mcpServer = new McpServer();

export default mcpServer;

export { McpServer };
