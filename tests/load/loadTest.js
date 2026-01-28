/**
 * Load Testing Script
 * 
 * This script performs load testing on the Agentic LinkedIn Subscription System.
 * It uses native Node.js capabilities to simulate concurrent users.
 * 
 * Usage:
 *   node tests/load/loadTest.js --users=100 --duration=60 --endpoint=http://localhost:3000
 */

import http from 'http';
import https from 'https';
import { URL } from 'url';
import { performance } from 'perf_hooks';

// Configuration
const config = parseArgs();

const results = {
  requests: 0,
  successful: 0,
  failed: 0,
  latencies: [],
  errors: {},
  startTime: null,
  endTime: null,
};

/**
 * Parse command line arguments
 */
function parseArgs() {
  const args = process.argv.slice(2);
  const config = {
    users: 10,
    duration: 30,
    endpoint: 'http://localhost:3000',
    rampUp: 5,
  };

  args.forEach(arg => {
    const [key, value] = arg.replace('--', '').split('=');
    if (key && value) {
      config[key] = isNaN(value) ? value : parseInt(value);
    }
  });

  return config;
}

/**
 * Make HTTP request
 */
function makeRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const startTime = performance.now();
    const parsedUrl = new URL(url);
    const protocol = parsedUrl.protocol === 'https:' ? https : http;

    const req = protocol.request(parsedUrl, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      timeout: 30000,
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        const latency = performance.now() - startTime;
        resolve({
          statusCode: res.statusCode,
          latency,
          data,
        });
      });
    });

    req.on('error', (error) => {
      reject(error);
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });

    if (options.body) {
      req.write(JSON.stringify(options.body));
    }

    req.end();
  });
}

/**
 * Test scenarios
 */
const scenarios = {
  healthCheck: async (baseUrl) => {
    return makeRequest(`${baseUrl}/api/v1/health`);
  },

  listTasks: async (baseUrl, token) => {
    return makeRequest(`${baseUrl}/api/v1/tasks`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  createTask: async (baseUrl, token) => {
    return makeRequest(`${baseUrl}/api/v1/tasks`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        prompt: `Load test task ${Date.now()}`,
        taskType: 'content_analysis',
      },
    });
  },

  login: async (baseUrl) => {
    return makeRequest(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      body: {
        email: 'test@example.com',
        password: 'Password123!',
      },
    });
  },
};

/**
 * Virtual user simulation
 */
async function runVirtualUser(userId, baseUrl, duration) {
  const userResults = {
    requests: 0,
    successful: 0,
    failed: 0,
    latencies: [],
  };

  const endTime = Date.now() + duration * 1000;
  let token = null;

  // Try to login
  try {
    const loginResult = await scenarios.login(baseUrl);
    if (loginResult.statusCode === 200) {
      const data = JSON.parse(loginResult.data);
      token = data.data?.token;
    }
  } catch (error) {
    // Continue without token
  }

  while (Date.now() < endTime) {
    try {
      // Run health check
      const result = await scenarios.healthCheck(baseUrl);
      userResults.requests++;
      
      if (result.statusCode >= 200 && result.statusCode < 400) {
        userResults.successful++;
      } else {
        userResults.failed++;
      }
      
      userResults.latencies.push(result.latency);

      // If we have a token, run authenticated requests
      if (token) {
        try {
          const tasksResult = await scenarios.listTasks(baseUrl, token);
          userResults.requests++;
          
          if (tasksResult.statusCode >= 200 && tasksResult.statusCode < 400) {
            userResults.successful++;
          } else {
            userResults.failed++;
          }
          
          userResults.latencies.push(tasksResult.latency);
        } catch (error) {
          userResults.requests++;
          userResults.failed++;
        }
      }

      // Random delay between requests (100-500ms)
      await new Promise(resolve => setTimeout(resolve, 100 + Math.random() * 400));

    } catch (error) {
      userResults.requests++;
      userResults.failed++;
    }
  }

  return userResults;
}

/**
 * Calculate statistics
 */
function calculateStats(latencies) {
  if (latencies.length === 0) {
    return { min: 0, max: 0, avg: 0, p50: 0, p95: 0, p99: 0 };
  }

  const sorted = latencies.slice().sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);

  return {
    min: sorted[0].toFixed(2),
    max: sorted[sorted.length - 1].toFixed(2),
    avg: (sum / sorted.length).toFixed(2),
    p50: sorted[Math.floor(sorted.length * 0.5)].toFixed(2),
    p95: sorted[Math.floor(sorted.length * 0.95)].toFixed(2),
    p99: sorted[Math.floor(sorted.length * 0.99)].toFixed(2),
  };
}

/**
 * Print report
 */
function printReport() {
  const duration = (results.endTime - results.startTime) / 1000;
  const rps = results.requests / duration;
  const stats = calculateStats(results.latencies);
  const successRate = ((results.successful / results.requests) * 100).toFixed(2);

  console.log('\n' + '='.repeat(60));
  console.log('LOAD TEST REPORT');
  console.log('='.repeat(60));
  console.log(`\nConfiguration:`);
  console.log(`  Endpoint: ${config.endpoint}`);
  console.log(`  Virtual Users: ${config.users}`);
  console.log(`  Duration: ${config.duration}s`);
  console.log(`\nResults:`);
  console.log(`  Total Requests: ${results.requests}`);
  console.log(`  Successful: ${results.successful}`);
  console.log(`  Failed: ${results.failed}`);
  console.log(`  Success Rate: ${successRate}%`);
  console.log(`  Requests/sec: ${rps.toFixed(2)}`);
  console.log(`\nLatency (ms):`);
  console.log(`  Min: ${stats.min}`);
  console.log(`  Max: ${stats.max}`);
  console.log(`  Avg: ${stats.avg}`);
  console.log(`  P50: ${stats.p50}`);
  console.log(`  P95: ${stats.p95}`);
  console.log(`  P99: ${stats.p99}`);
  console.log('\n' + '='.repeat(60));
}

/**
 * Main function
 */
async function main() {
  console.log('Starting load test...');
  console.log(`  Endpoint: ${config.endpoint}`);
  console.log(`  Virtual Users: ${config.users}`);
  console.log(`  Duration: ${config.duration}s`);
  console.log(`  Ramp-up: ${config.rampUp}s`);

  results.startTime = Date.now();

  // Ramp up users gradually
  const userPromises = [];
  const delayPerUser = (config.rampUp * 1000) / config.users;

  for (let i = 0; i < config.users; i++) {
    await new Promise(resolve => setTimeout(resolve, delayPerUser));
    console.log(`Starting virtual user ${i + 1}/${config.users}`);
    userPromises.push(runVirtualUser(i, config.endpoint, config.duration));
  }

  // Wait for all users to complete
  const allResults = await Promise.all(userPromises);

  results.endTime = Date.now();

  // Aggregate results
  allResults.forEach(userResult => {
    results.requests += userResult.requests;
    results.successful += userResult.successful;
    results.failed += userResult.failed;
    results.latencies.push(...userResult.latencies);
  });

  // Print report
  printReport();

  // Exit with appropriate code
  const successRate = (results.successful / results.requests) * 100;
  process.exit(successRate >= 95 ? 0 : 1);
}

// Run if called directly
main().catch(error => {
  console.error('Load test failed:', error);
  process.exit(1);
});

export { makeRequest, calculateStats, scenarios };
