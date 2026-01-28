import directusClient from '../services/directus.js';
import openaiService from '../services/openai.js';
import linkedinService from '../services/linkedin.js';
import { TASK_STATUS } from '../config/constants.js';
import config from '../config/index.js';
import logger, { logTaskEvent } from '../utils/logger.js';
import { pubsub, EVENTS } from '../graphql/schema/index.js';

/**
 * Task Processor
 * Background job processor for AI tasks and LinkedIn operations
 */

class TaskProcessor {
  constructor() {
    this.isRunning = false;
    this.processingInterval = null;
    this.currentTasks = new Set();
    this.maxConcurrentTasks = 5;
  }

  /**
   * Start the task processor
   */
  start() {
    if (this.isRunning) {
      logger.warn({ type: 'task_processor_already_running' });
      return;
    }

    this.isRunning = true;
    this.processingInterval = setInterval(
      () => this.processPendingTasks(),
      config.taskProcessing.interval
    );

    logger.info({
      type: 'task_processor_started',
      interval: config.taskProcessing.interval,
      maxConcurrent: this.maxConcurrentTasks,
    });
  }

  /**
   * Stop the task processor
   */
  stop() {
    this.isRunning = false;
    
    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = null;
    }

    logger.info({ type: 'task_processor_stopped' });
  }

  /**
   * Process pending tasks
   */
  async processPendingTasks() {
    if (!this.isRunning) return;

    try {
      // Check if we can process more tasks
      const availableSlots = this.maxConcurrentTasks - this.currentTasks.size;
      if (availableSlots <= 0) return;

      // Fetch pending tasks
      const pendingTasks = await directusClient.getPendingTasks(availableSlots);

      for (const task of pendingTasks) {
        if (this.currentTasks.has(task.id)) continue;
        
        // Mark as processing
        this.currentTasks.add(task.id);
        this.processTask(task).finally(() => {
          this.currentTasks.delete(task.id);
        });
      }
    } catch (error) {
      logger.error({
        type: 'task_processor_error',
        error: error.message,
      });
    }
  }

  /**
   * Process a single task
   * @param {Object} task - Task to process
   */
  async processTask(task) {
    logTaskEvent(task.id, 'processing_started');

    try {
      // Update status to processing
      await directusClient.updateTask(task.id, {
        status: TASK_STATUS.PROCESSING,
      });

      // Log start
      await directusClient.createLog({
        task: task.id,
        level: 'info',
        message: 'Task processing started',
      });

      // Parse and execute the task
      const result = await this.executeTask(task);

      // Update task with result
      await directusClient.updateTask(task.id, {
        status: TASK_STATUS.COMPLETED,
        result: typeof result === 'string' ? result : JSON.stringify(result),
      });

      // Log completion
      await directusClient.createLog({
        task: task.id,
        level: 'info',
        message: 'Task completed successfully',
      });

      // Publish event
      pubsub.publish(EVENTS.TASK_COMPLETED, {
        taskCompleted: { ...task, status: TASK_STATUS.COMPLETED, result },
        subscriptionId: task.subscription,
      });

      logTaskEvent(task.id, 'processing_completed', { success: true });

    } catch (error) {
      logTaskEvent(task.id, 'processing_failed', { error: error.message });

      // Check retry count
      const retryCount = task.metadata?.retryCount || 0;
      
      if (retryCount < config.taskProcessing.maxRetries) {
        // Schedule retry
        await directusClient.updateTask(task.id, {
          status: TASK_STATUS.PENDING,
          metadata: {
            ...task.metadata,
            retryCount: retryCount + 1,
            lastError: error.message,
            retryAfter: new Date(Date.now() + config.taskProcessing.retryDelay).toISOString(),
          },
        });

        await directusClient.createLog({
          task: task.id,
          level: 'warn',
          message: `Task failed, scheduling retry ${retryCount + 1}/${config.taskProcessing.maxRetries}`,
        });
      } else {
        // Mark as failed
        await directusClient.updateTask(task.id, {
          status: TASK_STATUS.FAILED,
          result: JSON.stringify({ error: error.message }),
        });

        await directusClient.createLog({
          task: task.id,
          level: 'error',
          message: `Task failed permanently: ${error.message}`,
        });
      }
    }
  }

  /**
   * Execute task based on prompt analysis
   * @param {Object} task - Task to execute
   * @returns {Promise<*>} Task result
   */
  async executeTask(task) {
    const { prompt, subscription, metadata } = task;

    // Analyze prompt to determine task type
    const taskType = await this.analyzePrompt(prompt);
    
    logger.info({
      type: 'task_type_determined',
      taskId: task.id,
      taskType,
    });

    switch (taskType) {
      case 'generate_post':
        return this.handleGeneratePost(prompt, subscription, metadata);
      
      case 'generate_and_publish':
        return this.handleGenerateAndPublish(prompt, subscription, metadata);
      
      case 'analyze_content':
        return this.handleAnalyzeContent(prompt, metadata);
      
      case 'generate_comment':
        return this.handleGenerateComment(prompt, metadata);
      
      case 'engage_post':
        return this.handleEngagePost(prompt, subscription, metadata);
      
      case 'get_ideas':
        return this.handleGetIdeas(prompt);
      
      case 'get_trending':
        return this.handleGetTrending(prompt);
      
      default:
        // Default: treat as general content generation
        return this.handleGeneratePost(prompt, subscription, metadata);
    }
  }

  /**
   * Analyze prompt to determine task type
   * @param {string} prompt - Task prompt
   * @returns {Promise<string>} Task type
   */
  async analyzePrompt(prompt) {
    const lowerPrompt = prompt.toLowerCase();

    // Check for explicit task types
    if (lowerPrompt.includes('publish') || lowerPrompt.includes('post now')) {
      return 'generate_and_publish';
    }
    if (lowerPrompt.includes('analyze') || lowerPrompt.includes('review')) {
      return 'analyze_content';
    }
    if (lowerPrompt.includes('comment') || lowerPrompt.includes('reply')) {
      return 'generate_comment';
    }
    if (lowerPrompt.includes('like') || lowerPrompt.includes('engage')) {
      return 'engage_post';
    }
    if (lowerPrompt.includes('ideas') || lowerPrompt.includes('suggestions')) {
      return 'get_ideas';
    }
    if (lowerPrompt.includes('trending') || lowerPrompt.includes('trends')) {
      return 'get_trending';
    }

    return 'generate_post';
  }

  /**
   * Handle post generation task
   */
  async handleGeneratePost(prompt, subscriptionId, metadata) {
    const options = {
      topic: prompt,
      tone: metadata?.tone || 'professional',
      targetAudience: metadata?.targetAudience,
      keywords: metadata?.keywords,
      maxLength: metadata?.maxLength || 1500,
      includeHashtags: metadata?.includeHashtags !== false,
      includeCallToAction: metadata?.includeCallToAction !== false,
    };

    const result = await openaiService.generateLinkedInPost(options);
    
    return {
      type: 'generated_post',
      ...result,
    };
  }

  /**
   * Handle generate and publish task
   */
  async handleGenerateAndPublish(prompt, subscriptionId, metadata) {
    // Get subscription with LinkedIn credentials
    const subscription = await directusClient.getSubscription(subscriptionId);
    
    if (!subscription?.linkedin_access_token) {
      throw new Error('LinkedIn not connected for this subscription');
    }

    // Generate content
    const generated = await openaiService.generateLinkedInPost({
      topic: prompt,
      tone: metadata?.tone || 'professional',
      targetAudience: metadata?.targetAudience,
      keywords: metadata?.keywords,
    });

    // Format post with hashtags
    let content = generated.post;
    if (generated.hashtags?.length > 0) {
      content += '\n\n' + generated.hashtags.map(h => 
        h.startsWith('#') ? h : `#${h}`
      ).join(' ');
    }

    // Get LinkedIn profile
    const profile = await linkedinService.getProfile(subscription.linkedin_access_token);
    const authorUrn = `urn:li:person:${profile.id}`;

    // Create post
    const post = await linkedinService.createPost(
      subscription.linkedin_access_token,
      authorUrn,
      { content, visibility: metadata?.visibility || 'PUBLIC' }
    );

    // Publish event
    pubsub.publish(EVENTS.POST_PUBLISHED, {
      postPublished: post,
      subscriptionId,
    });

    return {
      type: 'published_post',
      generated,
      post,
    };
  }

  /**
   * Handle content analysis task
   */
  async handleAnalyzeContent(prompt, metadata) {
    const content = metadata?.content || prompt;
    const analysis = await openaiService.analyzeContent(content);
    
    return {
      type: 'content_analysis',
      analysis,
    };
  }

  /**
   * Handle comment generation task
   */
  async handleGenerateComment(prompt, metadata) {
    const comment = await openaiService.generateComment({
      originalPost: metadata?.originalPost || prompt,
      tone: metadata?.tone || 'professional',
      intention: metadata?.intention || 'engage',
    });
    
    return {
      type: 'generated_comment',
      comment,
    };
  }

  /**
   * Handle post engagement task
   */
  async handleEngagePost(prompt, subscriptionId, metadata) {
    const subscription = await directusClient.getSubscription(subscriptionId);
    
    if (!subscription?.linkedin_access_token) {
      throw new Error('LinkedIn not connected');
    }

    const profile = await linkedinService.getProfile(subscription.linkedin_access_token);
    const actorUrn = `urn:li:person:${profile.id}`;

    const engagementType = metadata?.engagementType || 'like';
    const postUrn = metadata?.postUrn;

    if (!postUrn) {
      throw new Error('Post URN required for engagement');
    }

    switch (engagementType) {
      case 'like':
        await linkedinService.likePost(
          subscription.linkedin_access_token,
          actorUrn,
          postUrn
        );
        break;
      case 'comment':
        const comment = metadata?.comment || await openaiService.generateComment({
          originalPost: prompt,
          tone: 'professional',
        });
        await linkedinService.commentOnPost(
          subscription.linkedin_access_token,
          actorUrn,
          postUrn,
          comment
        );
        break;
      default:
        throw new Error(`Unknown engagement type: ${engagementType}`);
    }

    return {
      type: 'engagement_completed',
      engagementType,
      postUrn,
    };
  }

  /**
   * Handle content ideas task
   */
  async handleGetIdeas(prompt) {
    const ideas = await openaiService.generateContentIdeas(prompt, 5);
    
    return {
      type: 'content_ideas',
      ideas,
    };
  }

  /**
   * Handle trending topics task
   */
  async handleGetTrending(prompt) {
    // Extract industry from prompt
    const industry = prompt.replace(/trending|trends|in|for/gi, '').trim() || 'technology';
    const trending = await openaiService.getTrendingTopics(industry);
    
    return {
      type: 'trending_topics',
      industry,
      ...trending,
    };
  }

  /**
   * Get processor status
   * @returns {Object} Processor status
   */
  getStatus() {
    return {
      isRunning: this.isRunning,
      currentTasks: Array.from(this.currentTasks),
      maxConcurrentTasks: this.maxConcurrentTasks,
    };
  }
}

// Singleton instance
const taskProcessor = new TaskProcessor();

export default taskProcessor;

export { TaskProcessor };
