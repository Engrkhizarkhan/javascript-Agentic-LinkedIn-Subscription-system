import pg from 'pg';
import config from '../config/index.js';
import logger from '../utils/logger.js';
import { DatabaseError } from '../utils/errors.js';

const { Pool } = pg;

/**
 * Database Service
 * PostgreSQL connection pool management with query helpers
 */

class DatabaseService {
  constructor() {
    this.pool = null;
    this.isConnected = false;
  }

  /**
   * Initialize database connection pool
   */
  async connect() {
    if (this.pool) {
      return this.pool;
    }

    try {
      this.pool = new Pool({
        host: config.database.host,
        port: config.database.port,
        database: config.database.name,
        user: config.database.user,
        password: config.database.password,
        ssl: config.database.ssl ? { rejectUnauthorized: false } : false,
        min: config.database.pool.min,
        max: config.database.pool.max,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      });

      // Test connection
      const client = await this.pool.connect();
      await client.query('SELECT NOW()');
      client.release();

      this.isConnected = true;

      logger.info({
        type: 'database_connected',
        host: config.database.host,
        database: config.database.name,
      });

      // Handle pool errors
      this.pool.on('error', (err) => {
        logger.error({
          type: 'database_pool_error',
          error: err.message,
        });
      });

      return this.pool;
    } catch (error) {
      logger.error({
        type: 'database_connection_failed',
        error: error.message,
      });
      throw new DatabaseError(`Failed to connect to database: ${error.message}`);
    }
  }

  /**
   * Execute a query
   * @param {string} text - SQL query
   * @param {Array} params - Query parameters
   * @returns {Promise<Object>} Query result
   */
  async query(text, params = []) {
    const start = Date.now();

    try {
      const result = await this.pool.query(text, params);
      const duration = Date.now() - start;

      logger.debug({
        type: 'database_query',
        query: text.substring(0, 100),
        params: params.length,
        rowCount: result.rowCount,
        duration,
      });

      return result;
    } catch (error) {
      logger.error({
        type: 'database_query_error',
        query: text.substring(0, 100),
        error: error.message,
      });
      throw new DatabaseError(error.message);
    }
  }

  /**
   * Execute a query and return single row
   * @param {string} text - SQL query
   * @param {Array} params - Query parameters
   * @returns {Promise<Object|null>} Single row or null
   */
  async queryOne(text, params = []) {
    const result = await this.query(text, params);
    return result.rows[0] || null;
  }

  /**
   * Execute a query and return all rows
   * @param {string} text - SQL query
   * @param {Array} params - Query parameters
   * @returns {Promise<Array>} Array of rows
   */
  async queryAll(text, params = []) {
    const result = await this.query(text, params);
    return result.rows;
  }

  /**
   * Execute a transaction
   * @param {Function} callback - Transaction callback receiving client
   * @returns {Promise<*>} Transaction result
   */
  async transaction(callback) {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Check database health
   * @returns {Promise<Object>} Health status
   */
  async healthCheck() {
    try {
      const result = await this.query('SELECT NOW() as time, current_database() as database');
      return {
        status: 'healthy',
        database: result.rows[0].database,
        timestamp: result.rows[0].time,
        poolSize: this.pool.totalCount,
        idleConnections: this.pool.idleCount,
        waitingConnections: this.pool.waitingCount,
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        error: error.message,
      };
    }
  }

  /**
   * Close database connection pool
   */
  async disconnect() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
      this.isConnected = false;
      logger.info({ type: 'database_disconnected' });
    }
  }

  /**
   * Set current user for RLS policies
   * @param {Object} client - Database client
   * @param {number} userId - User ID
   */
  async setCurrentUser(client, userId) {
    await client.query(`SET LOCAL app.current_user_id = $1`, [userId]);
  }
}

// Singleton instance
const databaseService = new DatabaseService();

export default databaseService;

export { DatabaseService };
