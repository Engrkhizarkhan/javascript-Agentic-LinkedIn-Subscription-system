import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { makeExecutableSchema } from '@graphql-tools/schema';
import { WebSocketServer } from 'ws';
import { useServer } from 'graphql-ws/lib/use/ws';
import { PubSub } from 'graphql-subscriptions';
import config from '../../config/index.js';
import logger from '../../utils/logger.js';
import typeDefs from './typeDefs.js';
import resolvers from './resolvers.js';

/**
 * GraphQL Server Setup
 * Apollo Server with subscriptions support
 */

// PubSub instance for subscriptions
export const pubsub = new PubSub();

// Subscription events
export const EVENTS = {
  TASK_CREATED: 'TASK_CREATED',
  TASK_UPDATED: 'TASK_UPDATED',
  TASK_COMPLETED: 'TASK_COMPLETED',
  POST_PUBLISHED: 'POST_PUBLISHED',
  ENGAGEMENT_RECEIVED: 'ENGAGEMENT_RECEIVED',
};

/**
 * Create GraphQL schema
 */
export function createSchema() {
  return makeExecutableSchema({
    typeDefs,
    resolvers,
  });
}

/**
 * Setup GraphQL server with Express and WebSocket subscriptions
 * @param {Object} httpServer - HTTP server instance
 * @param {Object} app - Express app
 */
export async function setupGraphQL(httpServer, app) {
  const schema = createSchema();

  // Setup WebSocket server for subscriptions
  const wsServer = new WebSocketServer({
    server: httpServer,
    path: config.graphql.subscriptionsPath,
  });

  // Setup WebSocket subscription server
  const serverCleanup = useServer(
    {
      schema,
      context: async (ctx) => {
        // Extract auth token from connection params
        const token = ctx.connectionParams?.authorization;
        return { token };
      },
      onConnect: async (ctx) => {
        logger.info({ type: 'graphql_ws_connect' });
      },
      onDisconnect: async (ctx) => {
        logger.info({ type: 'graphql_ws_disconnect' });
      },
    },
    wsServer
  );

  // Create Apollo Server
  const server = new ApolloServer({
    schema,
    introspection: config.graphql.introspection,
    plugins: [
      // Proper shutdown for HTTP server
      ApolloServerPluginDrainHttpServer({ httpServer }),
      // Proper shutdown for WebSocket server
      {
        async serverWillStart() {
          return {
            async drainServer() {
              await serverCleanup.dispose();
            },
          };
        },
      },
      // Logging plugin
      {
        async requestDidStart(requestContext) {
          const startTime = Date.now();
          
          return {
            async willSendResponse(requestContext) {
              const duration = Date.now() - startTime;
              logger.info({
                type: 'graphql_request',
                operationName: requestContext.request.operationName,
                duration,
              });
            },
            async didEncounterErrors(requestContext) {
              logger.error({
                type: 'graphql_error',
                operationName: requestContext.request.operationName,
                errors: requestContext.errors.map((e) => ({
                  message: e.message,
                  path: e.path,
                })),
              });
            },
          };
        },
      },
    ],
    formatError: (error) => {
      // Remove stack traces in production
      if (config.isProduction) {
        return {
          message: error.message,
          code: error.extensions?.code || 'INTERNAL_ERROR',
        };
      }
      return error;
    },
  });

  // Start Apollo Server
  await server.start();

  // Apply middleware to Express
  app.use(
    config.graphql.path,
    expressMiddleware(server, {
      context: async ({ req }) => {
        // Add request context for resolvers
        return {
          user: req.user,
          req,
        };
      },
    })
  );

  logger.info({
    type: 'graphql_server_started',
    path: config.graphql.path,
    subscriptionsPath: config.graphql.subscriptionsPath,
  });

  return server;
}

export default {
  setupGraphQL,
  createSchema,
  pubsub,
  EVENTS,
};
