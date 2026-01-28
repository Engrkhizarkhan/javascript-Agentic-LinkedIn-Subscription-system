import { LRUCache } from 'lru-cache';
import config from '../config/index.js';
import logger from '../utils/logger.js';

/**
 * In-Memory Cache Service
 * High-performance caching with TTL and LRU eviction (similar to Rust's DashMap)
 */

class CacheService {
  constructor() {
    this.caches = new Map();
    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
    };
  }

  /**
   * Create or get a named cache instance
   * @param {string} name - Cache name
   * @param {Object} options - Cache options
   * @returns {LRUCache} Cache instance
   */
  getCache(name, options = {}) {
    if (!this.caches.has(name)) {
      const cacheOptions = {
        max: options.maxSize || config.cache.maxSize,
        ttl: (options.ttl || config.cache.defaultTtl) * 1000, // Convert to milliseconds
        updateAgeOnGet: options.updateAgeOnGet ?? true,
        updateAgeOnHas: options.updateAgeOnHas ?? false,
        allowStale: options.allowStale ?? false,
        noDeleteOnStaleGet: options.noDeleteOnStaleGet ?? false,
        dispose: (value, key, reason) => {
          logger.debug({
            type: 'cache_eviction',
            cache: name,
            key,
            reason,
          });
        },
      };

      this.caches.set(name, new LRUCache(cacheOptions));
      logger.info({
        type: 'cache_created',
        name,
        options: cacheOptions,
      });
    }

    return this.caches.get(name);
  }

  /**
   * Get value from cache
   * @param {string} cacheName - Cache name
   * @param {string} key - Cache key
   * @returns {*} Cached value or undefined
   */
  get(cacheName, key) {
    const cache = this.getCache(cacheName);
    const value = cache.get(key);

    if (value !== undefined) {
      this.stats.hits++;
      logger.debug({ type: 'cache_hit', cache: cacheName, key });
    } else {
      this.stats.misses++;
      logger.debug({ type: 'cache_miss', cache: cacheName, key });
    }

    return value;
  }

  /**
   * Set value in cache
   * @param {string} cacheName - Cache name
   * @param {string} key - Cache key
   * @param {*} value - Value to cache
   * @param {Object} options - Set options (ttl override)
   */
  set(cacheName, key, value, options = {}) {
    const cache = this.getCache(cacheName);
    const setOptions = {};

    if (options.ttl) {
      setOptions.ttl = options.ttl * 1000;
    }

    cache.set(key, value, setOptions);
    this.stats.sets++;

    logger.debug({ type: 'cache_set', cache: cacheName, key });
  }

  /**
   * Delete value from cache
   * @param {string} cacheName - Cache name
   * @param {string} key - Cache key
   * @returns {boolean} True if deleted
   */
  delete(cacheName, key) {
    const cache = this.getCache(cacheName);
    const result = cache.delete(key);
    
    if (result) {
      this.stats.deletes++;
      logger.debug({ type: 'cache_delete', cache: cacheName, key });
    }

    return result;
  }

  /**
   * Check if key exists in cache
   * @param {string} cacheName - Cache name
   * @param {string} key - Cache key
   * @returns {boolean} True if exists
   */
  has(cacheName, key) {
    const cache = this.getCache(cacheName);
    return cache.has(key);
  }

  /**
   * Clear all entries in a cache
   * @param {string} cacheName - Cache name
   */
  clear(cacheName) {
    const cache = this.getCache(cacheName);
    cache.clear();
    logger.info({ type: 'cache_cleared', cache: cacheName });
  }

  /**
   * Clear all caches
   */
  clearAll() {
    for (const [name, cache] of this.caches) {
      cache.clear();
    }
    logger.info({ type: 'all_caches_cleared' });
  }

  /**
   * Get or set with callback (memoization pattern)
   * @param {string} cacheName - Cache name
   * @param {string} key - Cache key
   * @param {Function} fetchFn - Async function to fetch value if not cached
   * @param {Object} options - Cache options
   * @returns {Promise<*>} Cached or fetched value
   */
  async getOrSet(cacheName, key, fetchFn, options = {}) {
    const cached = this.get(cacheName, key);
    
    if (cached !== undefined) {
      return cached;
    }

    const value = await fetchFn();
    this.set(cacheName, key, value, options);
    
    return value;
  }

  /**
   * Get cache statistics
   * @param {string} cacheName - Optional cache name
   * @returns {Object} Cache statistics
   */
  getStats(cacheName) {
    if (cacheName) {
      const cache = this.getCache(cacheName);
      return {
        size: cache.size,
        maxSize: cache.max,
        calculatedSize: cache.calculatedSize,
      };
    }

    const cacheStats = {};
    for (const [name, cache] of this.caches) {
      cacheStats[name] = {
        size: cache.size,
        maxSize: cache.max,
      };
    }

    return {
      global: this.stats,
      caches: cacheStats,
      hitRate: this.stats.hits / (this.stats.hits + this.stats.misses) || 0,
    };
  }

  /**
   * Prune stale entries from cache
   * @param {string} cacheName - Cache name
   */
  prune(cacheName) {
    const cache = this.getCache(cacheName);
    cache.purgeStale();
    logger.info({ type: 'cache_pruned', cache: cacheName });
  }

  /**
   * Prune all caches
   */
  pruneAll() {
    for (const [name, cache] of this.caches) {
      cache.purgeStale();
    }
    logger.info({ type: 'all_caches_pruned' });
  }
}

// Singleton instance
const cacheService = new CacheService();

// Pre-create common caches
cacheService.getCache('users', { ttl: 3600 });
cacheService.getCache('tasks', { ttl: 300 });
cacheService.getCache('subscriptions', { ttl: 3600 });
cacheService.getCache('embeddings', { ttl: config.cache.embeddingsTtl, maxSize: 5000 });
cacheService.getCache('linkedinProfiles', { ttl: 86400 });
cacheService.getCache('trending', { ttl: 1800 });

export default cacheService;

export { CacheService };
