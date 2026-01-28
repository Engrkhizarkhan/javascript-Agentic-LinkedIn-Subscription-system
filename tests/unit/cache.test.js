import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { cacheManager, cacheKeys, createCacheKey } from '../../src/services/cache.js';

describe('Cache Service', () => {
  beforeEach(() => {
    cacheManager.clear();
  });

  describe('Basic Operations', () => {
    it('should set and get a value', () => {
      cacheManager.set('test-key', 'test-value');
      expect(cacheManager.get('test-key')).toBe('test-value');
    });

    it('should return undefined for non-existent key', () => {
      expect(cacheManager.get('non-existent')).toBeUndefined();
    });

    it('should check if key exists', () => {
      cacheManager.set('exists', 'value');
      expect(cacheManager.has('exists')).toBe(true);
      expect(cacheManager.has('not-exists')).toBe(false);
    });

    it('should delete a key', () => {
      cacheManager.set('to-delete', 'value');
      expect(cacheManager.has('to-delete')).toBe(true);
      cacheManager.delete('to-delete');
      expect(cacheManager.has('to-delete')).toBe(false);
    });

    it('should clear all keys', () => {
      cacheManager.set('key1', 'value1');
      cacheManager.set('key2', 'value2');
      cacheManager.clear();
      expect(cacheManager.keys().length).toBe(0);
    });

    it('should return all keys', () => {
      cacheManager.set('key1', 'value1');
      cacheManager.set('key2', 'value2');
      const keys = cacheManager.keys();
      expect(keys).toContain('key1');
      expect(keys).toContain('key2');
    });
  });

  describe('TTL Operations', () => {
    it('should set value with custom TTL', () => {
      cacheManager.set('ttl-key', 'value', 1000);
      expect(cacheManager.get('ttl-key')).toBe('value');
    });

    it('should expire value after TTL', async () => {
      cacheManager.set('expire-key', 'value', 100);
      expect(cacheManager.get('expire-key')).toBe('value');
      
      await new Promise(resolve => setTimeout(resolve, 150));
      expect(cacheManager.get('expire-key')).toBeUndefined();
    });
  });

  describe('getOrSet', () => {
    it('should return cached value if exists', async () => {
      cacheManager.set('cached', 'existing-value');
      const fn = jest.fn().mockResolvedValue('new-value');
      
      const result = await cacheManager.getOrSet('cached', fn);
      
      expect(result).toBe('existing-value');
      expect(fn).not.toHaveBeenCalled();
    });

    it('should call factory function if not cached', async () => {
      const fn = jest.fn().mockResolvedValue('computed-value');
      
      const result = await cacheManager.getOrSet('not-cached', fn);
      
      expect(result).toBe('computed-value');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('should cache the result from factory function', async () => {
      const fn = jest.fn().mockResolvedValue('computed-value');
      
      await cacheManager.getOrSet('to-cache', fn);
      await cacheManager.getOrSet('to-cache', fn);
      
      expect(fn).toHaveBeenCalledTimes(1);
      expect(cacheManager.get('to-cache')).toBe('computed-value');
    });
  });

  describe('Cache Stats', () => {
    it('should track cache statistics', () => {
      cacheManager.set('stat-key', 'value');
      cacheManager.get('stat-key'); // hit
      cacheManager.get('miss-key'); // miss
      
      const stats = cacheManager.getStats();
      
      expect(stats).toHaveProperty('size');
      expect(stats).toHaveProperty('hits');
      expect(stats).toHaveProperty('misses');
    });
  });

  describe('Cache Key Builders', () => {
    it('should create user cache key', () => {
      const key = cacheKeys.user(123);
      expect(key).toBe('user:123');
    });

    it('should create subscription cache key', () => {
      const key = cacheKeys.subscription(456);
      expect(key).toBe('subscription:456');
    });

    it('should create task cache key', () => {
      const key = cacheKeys.task(789);
      expect(key).toBe('task:789');
    });

    it('should create custom cache key', () => {
      const key = createCacheKey('custom', 'id', 'extra');
      expect(key).toBe('custom:id:extra');
    });
  });

  describe('Complex Values', () => {
    it('should cache objects', () => {
      const obj = { name: 'test', nested: { value: 123 } };
      cacheManager.set('object-key', obj);
      expect(cacheManager.get('object-key')).toEqual(obj);
    });

    it('should cache arrays', () => {
      const arr = [1, 2, 3, { nested: true }];
      cacheManager.set('array-key', arr);
      expect(cacheManager.get('array-key')).toEqual(arr);
    });

    it('should cache null and undefined distinctly', () => {
      cacheManager.set('null-key', null);
      expect(cacheManager.get('null-key')).toBeNull();
      expect(cacheManager.has('null-key')).toBe(true);
    });
  });
});
