import axios from 'axios';
import config from '../config/index.js';
import logger, { logExternalCall } from '../utils/logger.js';
import { ExternalServiceError, ValidationError } from '../utils/errors.js';
import cacheService from './cache.js';
import { LINKEDIN_POST_TYPE, DEFAULTS } from '../config/constants.js';

/**
 * LinkedIn API Service
 * OAuth integration and LinkedIn API interactions
 */

class LinkedInService {
  constructor() {
    this.clientId = config.linkedin.clientId;
    this.clientSecret = config.linkedin.clientSecret;
    this.callbackUrl = config.linkedin.callbackUrl;
    this.scopes = config.linkedin.scopes;
    
    this.apiBaseUrl = 'https://api.linkedin.com/v2';
    this.authBaseUrl = 'https://www.linkedin.com/oauth/v2';
    
    // Rate limiting state
    this.postCounts = new Map();
    this.lastPostTimes = new Map();
  }

  /**
   * Generate OAuth authorization URL
   * @param {string} state - State parameter for CSRF protection
   * @returns {string} Authorization URL
   */
  getAuthorizationUrl(state) {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      redirect_uri: this.callbackUrl,
      state,
      scope: this.scopes.join(' '),
    });

    return `${this.authBaseUrl}/authorization?${params.toString()}`;
  }

  /**
   * Exchange authorization code for access token
   * @param {string} code - Authorization code
   * @returns {Promise<Object>} Token response
   */
  async exchangeCodeForToken(code) {
    const startTime = Date.now();

    try {
      const response = await axios.post(
        `${this.authBaseUrl}/accessToken`,
        new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: this.callbackUrl,
          client_id: this.clientId,
          client_secret: this.clientSecret,
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
        }
      );

      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'oauth/token', duration, true);

      return {
        accessToken: response.data.access_token,
        expiresIn: response.data.expires_in,
        refreshToken: response.data.refresh_token,
        scope: response.data.scope,
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'oauth/token', duration, false, {
        error: error.response?.data || error.message,
      });
      throw new ExternalServiceError('linkedin', `Failed to exchange code: ${error.message}`);
    }
  }

  /**
   * Refresh access token
   * @param {string} refreshToken - Refresh token
   * @returns {Promise<Object>} New token response
   */
  async refreshAccessToken(refreshToken) {
    const startTime = Date.now();

    try {
      const response = await axios.post(
        `${this.authBaseUrl}/accessToken`,
        new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: this.clientId,
          client_secret: this.clientSecret,
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
        }
      );

      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'oauth/refresh', duration, true);

      return {
        accessToken: response.data.access_token,
        expiresIn: response.data.expires_in,
        refreshToken: response.data.refresh_token || refreshToken,
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'oauth/refresh', duration, false);
      throw new ExternalServiceError('linkedin', `Failed to refresh token: ${error.message}`);
    }
  }

  /**
   * Get user profile
   * @param {string} accessToken - Access token
   * @returns {Promise<Object>} User profile
   */
  async getProfile(accessToken) {
    const cacheKey = `profile:${this.hashToken(accessToken)}`;

    return cacheService.getOrSet('linkedinProfiles', cacheKey, async () => {
      const startTime = Date.now();

      try {
        const [profileResponse, emailResponse] = await Promise.all([
          axios.get(`${this.apiBaseUrl}/me`, {
            headers: this.getAuthHeaders(accessToken),
          }),
          axios.get(`${this.apiBaseUrl}/emailAddress?q=members&projection=(elements*(handle~))`, {
            headers: this.getAuthHeaders(accessToken),
          }),
        ]);

        const duration = Date.now() - startTime;
        logExternalCall('linkedin', 'profile', duration, true);

        const profile = profileResponse.data;
        const email = emailResponse.data.elements?.[0]?.['handle~']?.emailAddress;

        return {
          id: profile.id,
          firstName: profile.localizedFirstName,
          lastName: profile.localizedLastName,
          email,
          profilePicture: profile.profilePicture?.['displayImage~']?.elements?.[0]?.identifiers?.[0]?.identifier,
        };
      } catch (error) {
        const duration = Date.now() - startTime;
        logExternalCall('linkedin', 'profile', duration, false);
        throw new ExternalServiceError('linkedin', `Failed to get profile: ${error.message}`);
      }
    }, { ttl: 86400 });
  }

  /**
   * Create a text post on LinkedIn
   * @param {string} accessToken - Access token
   * @param {string} authorUrn - Author URN (person or organization)
   * @param {Object} postData - Post data
   * @returns {Promise<Object>} Post response
   */
  async createPost(accessToken, authorUrn, postData) {
    // Check rate limits
    await this.checkPostRateLimit(authorUrn);

    const startTime = Date.now();

    try {
      const { content, visibility = 'PUBLIC', type = LINKEDIN_POST_TYPE.TEXT } = postData;

      if (content.length > DEFAULTS.LINKEDIN_POST_MAX_LENGTH) {
        throw new ValidationError(`Post content exceeds maximum length of ${DEFAULTS.LINKEDIN_POST_MAX_LENGTH} characters`);
      }

      const requestBody = {
        author: authorUrn,
        lifecycleState: 'PUBLISHED',
        specificContent: {
          'com.linkedin.ugc.ShareContent': {
            shareCommentary: {
              text: content,
            },
            shareMediaCategory: 'NONE',
          },
        },
        visibility: {
          'com.linkedin.ugc.MemberNetworkVisibility': visibility,
        },
      };

      const response = await axios.post(
        `${this.apiBaseUrl}/ugcPosts`,
        requestBody,
        {
          headers: {
            ...this.getAuthHeaders(accessToken),
            'X-Restli-Protocol-Version': '2.0.0',
          },
        }
      );

      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'createPost', duration, true);

      // Update rate limit tracking
      this.updatePostRateLimit(authorUrn);

      return {
        id: response.headers['x-restli-id'] || response.data.id,
        urn: response.data.id,
        content,
        createdAt: new Date().toISOString(),
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'createPost', duration, false, {
        error: error.response?.data || error.message,
      });

      if (error instanceof ValidationError) {
        throw error;
      }

      throw new ExternalServiceError('linkedin', `Failed to create post: ${error.message}`);
    }
  }

  /**
   * Like a post
   * @param {string} accessToken - Access token
   * @param {string} actorUrn - Actor URN
   * @param {string} postUrn - Post URN to like
   * @returns {Promise<Object>} Like response
   */
  async likePost(accessToken, actorUrn, postUrn) {
    const startTime = Date.now();

    try {
      const response = await axios.post(
        `${this.apiBaseUrl}/socialActions/${encodeURIComponent(postUrn)}/likes`,
        {
          actor: actorUrn,
        },
        {
          headers: {
            ...this.getAuthHeaders(accessToken),
            'X-Restli-Protocol-Version': '2.0.0',
          },
        }
      );

      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'likePost', duration, true);

      return { success: true };
    } catch (error) {
      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'likePost', duration, false);
      throw new ExternalServiceError('linkedin', `Failed to like post: ${error.message}`);
    }
  }

  /**
   * Comment on a post
   * @param {string} accessToken - Access token
   * @param {string} actorUrn - Actor URN
   * @param {string} postUrn - Post URN
   * @param {string} comment - Comment text
   * @returns {Promise<Object>} Comment response
   */
  async commentOnPost(accessToken, actorUrn, postUrn, comment) {
    const startTime = Date.now();

    try {
      const response = await axios.post(
        `${this.apiBaseUrl}/socialActions/${encodeURIComponent(postUrn)}/comments`,
        {
          actor: actorUrn,
          message: {
            text: comment,
          },
        },
        {
          headers: {
            ...this.getAuthHeaders(accessToken),
            'X-Restli-Protocol-Version': '2.0.0',
          },
        }
      );

      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'commentOnPost', duration, true);

      return {
        id: response.headers['x-restli-id'],
        comment,
        createdAt: new Date().toISOString(),
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'commentOnPost', duration, false);
      throw new ExternalServiceError('linkedin', `Failed to comment: ${error.message}`);
    }
  }

  /**
   * Get post analytics
   * @param {string} accessToken - Access token
   * @param {string} postUrn - Post URN
   * @returns {Promise<Object>} Analytics data
   */
  async getPostAnalytics(accessToken, postUrn) {
    const startTime = Date.now();

    try {
      const response = await axios.get(
        `${this.apiBaseUrl}/socialActions/${encodeURIComponent(postUrn)}`,
        {
          headers: this.getAuthHeaders(accessToken),
        }
      );

      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'getPostAnalytics', duration, true);

      return {
        likes: response.data.likesSummary?.totalLikes || 0,
        comments: response.data.commentsSummary?.totalFirstLevelComments || 0,
        shares: response.data.shareStatistics?.shareCount || 0,
        views: response.data.viewStatistics?.viewCount || 0,
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      logExternalCall('linkedin', 'getPostAnalytics', duration, false);
      throw new ExternalServiceError('linkedin', `Failed to get analytics: ${error.message}`);
    }
  }

  /**
   * Check if posting is allowed (rate limiting)
   * @param {string} authorUrn - Author URN
   */
  async checkPostRateLimit(authorUrn) {
    const now = Date.now();
    const todayStart = new Date().setHours(0, 0, 0, 0);
    
    // Check daily limit
    const postCount = this.postCounts.get(authorUrn) || { count: 0, date: todayStart };
    if (postCount.date < todayStart) {
      postCount.count = 0;
      postCount.date = todayStart;
    }
    
    if (postCount.count >= config.linkedin.maxPostsPerDay) {
      throw new ValidationError(`Daily posting limit of ${config.linkedin.maxPostsPerDay} posts reached`);
    }

    // Check minimum interval
    const lastPostTime = this.lastPostTimes.get(authorUrn) || 0;
    if (now - lastPostTime < config.linkedin.minPostInterval) {
      const waitTime = Math.ceil((config.linkedin.minPostInterval - (now - lastPostTime)) / 60000);
      throw new ValidationError(`Please wait ${waitTime} minutes before posting again`);
    }
  }

  /**
   * Update rate limit tracking after successful post
   * @param {string} authorUrn - Author URN
   */
  updatePostRateLimit(authorUrn) {
    const now = Date.now();
    const todayStart = new Date().setHours(0, 0, 0, 0);

    const postCount = this.postCounts.get(authorUrn) || { count: 0, date: todayStart };
    if (postCount.date < todayStart) {
      postCount.count = 1;
      postCount.date = todayStart;
    } else {
      postCount.count++;
    }
    
    this.postCounts.set(authorUrn, postCount);
    this.lastPostTimes.set(authorUrn, now);
  }

  /**
   * Get authorization headers
   * @param {string} accessToken - Access token
   * @returns {Object} Headers object
   */
  getAuthHeaders(accessToken) {
    return {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    };
  }

  /**
   * Simple hash for token (for cache keys)
   * @param {string} token - Token to hash
   * @returns {string} Hash
   */
  hashToken(token) {
    let hash = 0;
    for (let i = 0; i < Math.min(token.length, 20); i++) {
      hash = ((hash << 5) - hash) + token.charCodeAt(i);
      hash = hash & hash;
    }
    return hash.toString(36);
  }

  /**
   * Health check
   * @returns {Object} Health status
   */
  async healthCheck() {
    return {
      status: this.clientId ? 'configured' : 'not_configured',
      hasCredentials: !!(this.clientId && this.clientSecret),
    };
  }
}

// Singleton instance
const linkedinService = new LinkedInService();

export default linkedinService;

export { LinkedInService };
