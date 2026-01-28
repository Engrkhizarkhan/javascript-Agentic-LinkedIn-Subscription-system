import OpenAI from 'openai';
import config from '../config/index.js';
import logger, { logExternalCall } from '../utils/logger.js';
import { ExternalServiceError } from '../utils/errors.js';
import cacheService from './cache.js';

/**
 * OpenAI Client Service
 * AI-powered content generation and analysis
 */

class OpenAIService {
  constructor() {
    this.client = new OpenAI({
      apiKey: config.openai.apiKey,
    });
    this.model = config.openai.model;
    this.embeddingModel = config.openai.embeddingModel;
  }

  /**
   * Generate chat completion
   * @param {string} prompt - User prompt
   * @param {Object} options - Generation options
   * @returns {Promise<string>} Generated text
   */
  async generateCompletion(prompt, options = {}) {
    const startTime = Date.now();

    try {
      const messages = options.messages || [
        {
          role: 'system',
          content: options.systemPrompt || this.getDefaultSystemPrompt(),
        },
        {
          role: 'user',
          content: prompt,
        },
      ];

      const response = await this.client.chat.completions.create({
        model: options.model || this.model,
        messages,
        max_tokens: options.maxTokens || config.openai.maxTokens,
        temperature: options.temperature ?? config.openai.temperature,
        top_p: options.topP || 1,
        frequency_penalty: options.frequencyPenalty || 0,
        presence_penalty: options.presencePenalty || 0,
      });

      const duration = Date.now() - startTime;
      logExternalCall('openai', 'chat.completions', duration, true, {
        model: options.model || this.model,
        promptTokens: response.usage?.prompt_tokens,
        completionTokens: response.usage?.completion_tokens,
      });

      return response.choices[0]?.message?.content || '';
    } catch (error) {
      const duration = Date.now() - startTime;
      logExternalCall('openai', 'chat.completions', duration, false, {
        error: error.message,
      });

      if (error.status === 429) {
        throw new ExternalServiceError('openai', 'Rate limit exceeded. Please try again later.');
      }

      throw new ExternalServiceError('openai', `Failed to generate completion: ${error.message}`);
    }
  }

  /**
   * Generate embeddings with caching
   * @param {string} text - Text to embed
   * @returns {Promise<number[]>} Embedding vector
   */
  async generateEmbedding(text) {
    const cacheKey = `embed:${this.hashText(text)}`;

    return cacheService.getOrSet('embeddings', cacheKey, async () => {
      const startTime = Date.now();

      try {
        const response = await this.client.embeddings.create({
          model: this.embeddingModel,
          input: text,
        });

        const duration = Date.now() - startTime;
        logExternalCall('openai', 'embeddings', duration, true, {
          model: this.embeddingModel,
        });

        return response.data[0].embedding;
      } catch (error) {
        const duration = Date.now() - startTime;
        logExternalCall('openai', 'embeddings', duration, false, {
          error: error.message,
        });
        throw new ExternalServiceError('openai', `Failed to generate embedding: ${error.message}`);
      }
    }, { ttl: config.cache.embeddingsTtl });
  }

  /**
   * Generate LinkedIn post content
   * @param {Object} params - Generation parameters
   * @returns {Promise<Object>} Generated content
   */
  async generateLinkedInPost(params) {
    const {
      topic,
      tone = 'professional',
      targetAudience = 'professionals',
      keywords = [],
      maxLength = 1500,
      includeHashtags = true,
      includeCallToAction = true,
    } = params;

    const systemPrompt = `You are an expert LinkedIn content creator and marketing specialist. 
Your task is to create engaging, professional LinkedIn posts that drive engagement and provide value.

Guidelines:
- Write in a ${tone} tone
- Target audience: ${targetAudience}
- Keep posts under ${maxLength} characters
- Use compelling hooks in the first line
- Include relevant insights and value
- End with engagement-driving questions or CTAs
${includeHashtags ? '- Include 3-5 relevant hashtags at the end' : ''}
${keywords.length > 0 ? `- Incorporate these keywords naturally: ${keywords.join(', ')}` : ''}

Format your response as JSON:
{
  "post": "The LinkedIn post content",
  "hashtags": ["hashtag1", "hashtag2"],
  "suggestedTime": "Best posting time suggestion",
  "engagementTips": ["tip1", "tip2"]
}`;

    const response = await this.generateCompletion(topic, {
      systemPrompt,
      temperature: 0.8,
    });

    try {
      return JSON.parse(response);
    } catch {
      return {
        post: response,
        hashtags: [],
        suggestedTime: 'Tuesday-Thursday, 8-10 AM',
        engagementTips: [],
      };
    }
  }

  /**
   * Generate comment response
   * @param {Object} params - Comment parameters
   * @returns {Promise<string>} Generated comment
   */
  async generateComment(params) {
    const {
      originalPost,
      tone = 'professional',
      intention = 'engage',
    } = params;

    const systemPrompt = `You are an expert at writing engaging LinkedIn comments.
Generate a ${tone} comment that aims to ${intention}.

Guidelines:
- Be genuine and add value
- Keep it concise (under 200 characters)
- Ask a thoughtful question or share a relevant insight
- Avoid generic responses like "Great post!"
- Be specific to the content`;

    return this.generateCompletion(
      `Write a comment for this LinkedIn post:\n\n${originalPost}`,
      { systemPrompt, maxTokens: 200, temperature: 0.7 }
    );
  }

  /**
   * Analyze content for optimization suggestions
   * @param {string} content - Content to analyze
   * @returns {Promise<Object>} Analysis results
   */
  async analyzeContent(content) {
    const systemPrompt = `You are a LinkedIn content optimization expert.
Analyze the provided content and provide detailed feedback.

Return your analysis as JSON:
{
  "score": 0-100,
  "readability": "assessment of readability",
  "engagement_potential": "high/medium/low",
  "sentiment": "positive/neutral/negative",
  "strengths": ["strength1", "strength2"],
  "improvements": ["improvement1", "improvement2"],
  "optimized_version": "improved version of the content",
  "hashtag_suggestions": ["hashtag1", "hashtag2"]
}`;

    const response = await this.generateCompletion(
      `Analyze this LinkedIn content:\n\n${content}`,
      { systemPrompt, temperature: 0.3 }
    );

    try {
      return JSON.parse(response);
    } catch {
      return {
        score: 70,
        readability: 'Good',
        engagement_potential: 'medium',
        sentiment: 'neutral',
        strengths: [],
        improvements: [],
        optimized_version: content,
        hashtag_suggestions: [],
      };
    }
  }

  /**
   * Generate content ideas based on topic
   * @param {string} topic - Topic for ideas
   * @param {number} count - Number of ideas to generate
   * @returns {Promise<Array>} Content ideas
   */
  async generateContentIdeas(topic, count = 5) {
    const systemPrompt = `You are a creative LinkedIn content strategist.
Generate ${count} unique content ideas for LinkedIn posts.

Return as JSON array:
[
  {
    "title": "Post title/hook",
    "description": "Brief description of the post",
    "format": "story/listicle/question/tip/case-study",
    "estimated_engagement": "high/medium/low"
  }
]`;

    const response = await this.generateCompletion(
      `Generate LinkedIn content ideas about: ${topic}`,
      { systemPrompt, temperature: 0.9 }
    );

    try {
      return JSON.parse(response);
    } catch {
      return [];
    }
  }

  /**
   * Get trending topics analysis
   * @param {string} industry - Industry to analyze
   * @returns {Promise<Object>} Trending topics
   */
  async getTrendingTopics(industry) {
    const cacheKey = `trending:${industry}`;

    return cacheService.getOrSet('trending', cacheKey, async () => {
      const systemPrompt = `You are a LinkedIn trends analyst.
Based on current professional trends, provide trending topics for the ${industry} industry.

Return as JSON:
{
  "topics": ["topic1", "topic2"],
  "hashtags": ["#hashtag1", "#hashtag2"],
  "emerging_themes": ["theme1", "theme2"],
  "content_opportunities": ["opportunity1", "opportunity2"]
}`;

      const response = await this.generateCompletion(
        `What are the trending LinkedIn topics in ${industry}?`,
        { systemPrompt, temperature: 0.5 }
      );

      try {
        return JSON.parse(response);
      } catch {
        return {
          topics: [],
          hashtags: [],
          emerging_themes: [],
          content_opportunities: [],
        };
      }
    }, { ttl: 3600 }); // Cache for 1 hour
  }

  /**
   * Get default system prompt for general completions
   * @returns {string} System prompt
   */
  getDefaultSystemPrompt() {
    return `You are an AI assistant specialized in LinkedIn marketing and professional content creation.
You provide helpful, accurate, and professional responses.
Always aim to deliver value and actionable insights.`;
  }

  /**
   * Simple hash function for cache keys
   * @param {string} text - Text to hash
   * @returns {string} Hash
   */
  hashText(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return hash.toString(36);
  }

  /**
   * Check API health
   * @returns {Promise<Object>} Health status
   */
  async healthCheck() {
    try {
      const models = await this.client.models.list();
      return {
        status: 'healthy',
        modelsAvailable: models.data.length,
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
const openaiService = new OpenAIService();

export default openaiService;

export { OpenAIService };
