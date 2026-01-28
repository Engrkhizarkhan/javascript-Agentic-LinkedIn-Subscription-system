import { Router } from 'express';
import directusClient from '../services/directus.js';
import linkedinService from '../services/linkedin.js';
import openaiService from '../services/openai.js';
import { authenticate } from '../middleware/auth.js';
import { linkedinRateLimiter, aiRateLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler, NotFoundError, AuthorizationError, ValidationError } from '../utils/errors.js';
import { validate, linkedinSchemas, aiSchemas } from '../utils/validation.js';
import { USER_ROLE } from '../config/constants.js';
import { pubsub, EVENTS } from '../graphql/schema/index.js';

const router = Router();

/**
 * @route POST /api/v1/linkedin/posts
 * @desc Create a LinkedIn post
 */
router.post('/posts',
  authenticate,
  linkedinRateLimiter,
  validate(linkedinSchemas.post),
  asyncHandler(async (req, res) => {
    const { subscriptionId, content, type, visibility, hashtags, scheduledFor } = req.body;

    // Get subscription
    const subscription = await directusClient.getSubscription(subscriptionId);
    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    if (!subscription.linkedin_access_token) {
      throw new ValidationError('LinkedIn not connected');
    }

    // Get LinkedIn profile
    const profile = await linkedinService.getProfile(subscription.linkedin_access_token);
    const authorUrn = `urn:li:person:${profile.id}`;

    // Format content with hashtags
    let postContent = content;
    if (hashtags?.length > 0) {
      postContent += '\n\n' + hashtags.map(h => h.startsWith('#') ? h : `#${h}`).join(' ');
    }

    // Create post
    const post = await linkedinService.createPost(
      subscription.linkedin_access_token,
      authorUrn,
      { content: postContent, type, visibility }
    );

    // Publish event
    pubsub.publish(EVENTS.POST_PUBLISHED, {
      postPublished: post,
      subscriptionId,
    });

    res.status(201).json({
      success: true,
      data: post,
    });
  })
);

/**
 * @route POST /api/v1/linkedin/posts/:postUrn/like
 * @desc Like a LinkedIn post
 */
router.post('/posts/:postUrn/like',
  authenticate,
  linkedinRateLimiter,
  asyncHandler(async (req, res) => {
    const { postUrn } = req.params;
    const { subscriptionId } = req.body;

    const subscription = await directusClient.getSubscription(subscriptionId);
    if (!subscription || !subscription.linkedin_access_token) {
      throw new ValidationError('LinkedIn not connected');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    const profile = await linkedinService.getProfile(subscription.linkedin_access_token);
    const actorUrn = `urn:li:person:${profile.id}`;

    await linkedinService.likePost(
      subscription.linkedin_access_token,
      actorUrn,
      decodeURIComponent(postUrn)
    );

    res.json({
      success: true,
      message: 'Post liked successfully',
    });
  })
);

/**
 * @route POST /api/v1/linkedin/posts/:postUrn/comment
 * @desc Comment on a LinkedIn post
 */
router.post('/posts/:postUrn/comment',
  authenticate,
  linkedinRateLimiter,
  asyncHandler(async (req, res) => {
    const { postUrn } = req.params;
    const { subscriptionId, content } = req.body;

    if (!content) {
      throw new ValidationError('Comment content required');
    }

    const subscription = await directusClient.getSubscription(subscriptionId);
    if (!subscription || !subscription.linkedin_access_token) {
      throw new ValidationError('LinkedIn not connected');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    const profile = await linkedinService.getProfile(subscription.linkedin_access_token);
    const actorUrn = `urn:li:person:${profile.id}`;

    const comment = await linkedinService.commentOnPost(
      subscription.linkedin_access_token,
      actorUrn,
      decodeURIComponent(postUrn),
      content
    );

    res.status(201).json({
      success: true,
      data: comment,
    });
  })
);

/**
 * @route GET /api/v1/linkedin/posts/:postUrn/analytics
 * @desc Get analytics for a LinkedIn post
 */
router.get('/posts/:postUrn/analytics',
  authenticate,
  asyncHandler(async (req, res) => {
    const { postUrn } = req.params;
    const { subscriptionId } = req.query;

    const subscription = await directusClient.getSubscription(subscriptionId);
    if (!subscription || !subscription.linkedin_access_token) {
      throw new ValidationError('LinkedIn not connected');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    const analytics = await linkedinService.getPostAnalytics(
      subscription.linkedin_access_token,
      decodeURIComponent(postUrn)
    );

    res.json({
      success: true,
      data: analytics,
    });
  })
);

/**
 * @route POST /api/v1/linkedin/generate
 * @desc Generate LinkedIn content using AI
 */
router.post('/generate',
  authenticate,
  aiRateLimiter,
  validate(aiSchemas.generateContent),
  asyncHandler(async (req, res) => {
    const { prompt, type, tone, targetAudience, keywords, maxLength, includeHashtags, includeCallToAction } = req.body;

    const generated = await openaiService.generateLinkedInPost({
      topic: prompt,
      tone,
      targetAudience,
      keywords,
      maxLength,
      includeHashtags,
      includeCallToAction,
    });

    res.json({
      success: true,
      data: generated,
    });
  })
);

/**
 * @route POST /api/v1/linkedin/generate-comment
 * @desc Generate a comment for a LinkedIn post
 */
router.post('/generate-comment',
  authenticate,
  aiRateLimiter,
  asyncHandler(async (req, res) => {
    const { originalPost, tone, intention } = req.body;

    if (!originalPost) {
      throw new ValidationError('Original post content required');
    }

    const comment = await openaiService.generateComment({
      originalPost,
      tone: tone || 'professional',
      intention: intention || 'engage',
    });

    res.json({
      success: true,
      data: { comment },
    });
  })
);

/**
 * @route POST /api/v1/linkedin/analyze
 * @desc Analyze LinkedIn content
 */
router.post('/analyze',
  authenticate,
  aiRateLimiter,
  validate(aiSchemas.analyzeContent),
  asyncHandler(async (req, res) => {
    const { content, aspects } = req.body;

    const analysis = await openaiService.analyzeContent(content);

    res.json({
      success: true,
      data: {
        score: analysis.score,
        readability: analysis.readability,
        engagementPotential: analysis.engagement_potential,
        sentiment: analysis.sentiment,
        strengths: analysis.strengths,
        improvements: analysis.improvements,
        optimizedVersion: analysis.optimized_version,
        hashtagSuggestions: analysis.hashtag_suggestions,
      },
    });
  })
);

/**
 * @route GET /api/v1/linkedin/trending
 * @desc Get trending topics for an industry
 */
router.get('/trending',
  authenticate,
  asyncHandler(async (req, res) => {
    const { industry } = req.query;

    if (!industry) {
      throw new ValidationError('Industry required');
    }

    const trending = await openaiService.getTrendingTopics(industry);

    res.json({
      success: true,
      data: trending,
    });
  })
);

/**
 * @route GET /api/v1/linkedin/ideas
 * @desc Get content ideas for a topic
 */
router.get('/ideas',
  authenticate,
  asyncHandler(async (req, res) => {
    const { topic, count = 5 } = req.query;

    if (!topic) {
      throw new ValidationError('Topic required');
    }

    const ideas = await openaiService.generateContentIdeas(topic, parseInt(count));

    res.json({
      success: true,
      data: ideas,
    });
  })
);

/**
 * @route POST /api/v1/linkedin/generate-and-post
 * @desc Generate and publish a LinkedIn post
 */
router.post('/generate-and-post',
  authenticate,
  linkedinRateLimiter,
  aiRateLimiter,
  validate(aiSchemas.generateContent),
  asyncHandler(async (req, res) => {
    const { subscriptionId, prompt, tone, targetAudience, keywords, maxLength, includeHashtags, visibility } = req.body;

    // Get subscription
    const subscription = await directusClient.getSubscription(subscriptionId);
    if (!subscription) {
      throw new NotFoundError('Subscription');
    }

    // Check access
    if (req.user.role !== USER_ROLE.ADMIN && subscription.user !== req.user.id) {
      throw new AuthorizationError('Access denied');
    }

    if (!subscription.linkedin_access_token) {
      throw new ValidationError('LinkedIn not connected');
    }

    // Generate content
    const generated = await openaiService.generateLinkedInPost({
      topic: prompt,
      tone,
      targetAudience,
      keywords,
      maxLength,
      includeHashtags: includeHashtags !== false,
    });

    // Format content
    let content = generated.post;
    if (generated.hashtags?.length > 0) {
      content += '\n\n' + generated.hashtags.map(h => h.startsWith('#') ? h : `#${h}`).join(' ');
    }

    // Get profile and create post
    const profile = await linkedinService.getProfile(subscription.linkedin_access_token);
    const authorUrn = `urn:li:person:${profile.id}`;

    const post = await linkedinService.createPost(
      subscription.linkedin_access_token,
      authorUrn,
      { content, visibility: visibility || 'PUBLIC' }
    );

    // Publish event
    pubsub.publish(EVENTS.POST_PUBLISHED, {
      postPublished: post,
      subscriptionId,
    });

    res.status(201).json({
      success: true,
      data: {
        generated,
        post,
      },
    });
  })
);

export default router;
