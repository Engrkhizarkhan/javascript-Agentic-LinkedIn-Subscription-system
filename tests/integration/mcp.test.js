import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import WebSocket from 'ws';

// Mock MCP server for testing
class MockMCPServer {
  constructor(port = 8082) {
    this.port = port;
    this.server = null;
    this.clients = new Map();
  }

  start() {
    return new Promise((resolve) => {
      this.server = new WebSocket.Server({ port: this.port });
      
      this.server.on('connection', (ws, req) => {
        const clientId = `client-${Date.now()}`;
        this.clients.set(clientId, ws);

        ws.on('message', (data) => {
          try {
            const message = JSON.parse(data.toString());
            this.handleMessage(ws, clientId, message);
          } catch (error) {
            ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
          }
        });

        ws.on('close', () => {
          this.clients.delete(clientId);
        });

        ws.send(JSON.stringify({ type: 'connected', clientId }));
      });

      this.server.on('listening', resolve);
    });
  }

  handleMessage(ws, clientId, message) {
    switch (message.type) {
      case 'register':
        ws.send(JSON.stringify({
          type: 'registered',
          agentId: clientId,
          capabilities: message.capabilities || [],
        }));
        break;

      case 'task_result':
        ws.send(JSON.stringify({
          type: 'result_acknowledged',
          taskId: message.taskId,
        }));
        break;

      case 'ping':
        ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
        break;

      default:
        ws.send(JSON.stringify({
          type: 'unknown',
          originalType: message.type,
        }));
    }
  }

  broadcast(message) {
    const payload = JSON.stringify(message);
    for (const [, client] of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  stop() {
    return new Promise((resolve) => {
      for (const [, client] of this.clients) {
        client.close();
      }
      this.clients.clear();
      
      if (this.server) {
        this.server.close(resolve);
      } else {
        resolve();
      }
    });
  }
}

describe('MCP Server Integration Tests', () => {
  let mockServer;
  const TEST_PORT = 8082;

  beforeAll(async () => {
    mockServer = new MockMCPServer(TEST_PORT);
    await mockServer.start();
  });

  afterAll(async () => {
    await mockServer.stop();
  });

  describe('Connection', () => {
    it('should connect to the MCP server', (done) => {
      const ws = new WebSocket(`ws://localhost:${TEST_PORT}`);

      ws.on('open', () => {
        expect(ws.readyState).toBe(WebSocket.OPEN);
      });

      ws.on('message', (data) => {
        const message = JSON.parse(data.toString());
        if (message.type === 'connected') {
          expect(message).toHaveProperty('clientId');
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });

    it('should handle connection close gracefully', (done) => {
      const ws = new WebSocket(`ws://localhost:${TEST_PORT}`);

      ws.on('open', () => {
        ws.close();
      });

      ws.on('close', () => {
        expect(ws.readyState).toBe(WebSocket.CLOSED);
        done();
      });
    });
  });

  describe('Agent Registration', () => {
    it('should register an agent with capabilities', (done) => {
      const ws = new WebSocket(`ws://localhost:${TEST_PORT}`);
      let receivedConnected = false;

      ws.on('message', (data) => {
        const message = JSON.parse(data.toString());

        if (message.type === 'connected' && !receivedConnected) {
          receivedConnected = true;
          ws.send(JSON.stringify({
            type: 'register',
            capabilities: ['linkedin_post', 'content_analysis'],
          }));
        } else if (message.type === 'registered') {
          expect(message).toHaveProperty('agentId');
          expect(message.capabilities).toContain('linkedin_post');
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });
  });

  describe('Message Handling', () => {
    it('should respond to ping messages', (done) => {
      const ws = new WebSocket(`ws://localhost:${TEST_PORT}`);
      let receivedConnected = false;

      ws.on('message', (data) => {
        const message = JSON.parse(data.toString());

        if (message.type === 'connected' && !receivedConnected) {
          receivedConnected = true;
          ws.send(JSON.stringify({ type: 'ping' }));
        } else if (message.type === 'pong') {
          expect(message).toHaveProperty('timestamp');
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });

    it('should handle unknown message types', (done) => {
      const ws = new WebSocket(`ws://localhost:${TEST_PORT}`);
      let receivedConnected = false;

      ws.on('message', (data) => {
        const message = JSON.parse(data.toString());

        if (message.type === 'connected' && !receivedConnected) {
          receivedConnected = true;
          ws.send(JSON.stringify({ type: 'unknown_type' }));
        } else if (message.type === 'unknown') {
          expect(message.originalType).toBe('unknown_type');
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });

    it('should handle invalid JSON', (done) => {
      const ws = new WebSocket(`ws://localhost:${TEST_PORT}`);
      let receivedConnected = false;

      ws.on('message', (data) => {
        const message = JSON.parse(data.toString());

        if (message.type === 'connected' && !receivedConnected) {
          receivedConnected = true;
          ws.send('not valid json');
        } else if (message.type === 'error') {
          expect(message.message).toBe('Invalid JSON');
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });
  });

  describe('Task Results', () => {
    it('should acknowledge task results', (done) => {
      const ws = new WebSocket(`ws://localhost:${TEST_PORT}`);
      let receivedConnected = false;

      ws.on('message', (data) => {
        const message = JSON.parse(data.toString());

        if (message.type === 'connected' && !receivedConnected) {
          receivedConnected = true;
          ws.send(JSON.stringify({
            type: 'task_result',
            taskId: 'task-123',
            result: { content: 'Generated content' },
            success: true,
          }));
        } else if (message.type === 'result_acknowledged') {
          expect(message.taskId).toBe('task-123');
          ws.close();
          done();
        }
      });

      ws.on('error', done);
    });
  });
});

describe('MCP Client Behavior', () => {
  let mockServer;
  const TEST_PORT = 8083;

  beforeAll(async () => {
    mockServer = new MockMCPServer(TEST_PORT);
    await mockServer.start();
  });

  afterAll(async () => {
    await mockServer.stop();
  });

  it('should handle reconnection logic', (done) => {
    let connectionCount = 0;
    
    const connect = () => {
      const ws = new WebSocket(`ws://localhost:${TEST_PORT}`);

      ws.on('open', () => {
        connectionCount++;
        if (connectionCount === 1) {
          ws.close();
          setTimeout(connect, 100);
        } else {
          expect(connectionCount).toBe(2);
          ws.close();
          done();
        }
      });

      ws.on('error', (err) => {
        // Ignore connection errors during reconnection test
        if (connectionCount < 2) {
          setTimeout(connect, 100);
        }
      });
    };

    connect();
  });
});
