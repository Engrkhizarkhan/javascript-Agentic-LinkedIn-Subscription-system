import { Router } from 'express';
import bcrypt from 'bcryptjs';
import directusClient from '../services/directus.js';
import linkedinService from '../services/linkedin.js';
import { 
  authenticate, 
  generateToken, 
  generateRefreshToken 
} from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler, AuthenticationError, ValidationError } from '../utils/errors.js';
import { validate, userSchemas } from '../utils/validation.js';
import config from '../config/index.js';
import logger from '../utils/logger.js';

const router = Router();

/**
 * @route POST /api/v1/auth/register
 * @desc Register a new user
 */
router.post('/register',
  authRateLimiter,
  validate(userSchemas.create),
  asyncHandler(async (req, res) => {
    const { email, password, firstName, lastName } = req.body;

    // Check if user exists
    const existing = await directusClient.getUserByEmail(email);
    if (existing) {
      throw new ValidationError('Email already registered');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, config.security.bcryptRounds);

    // Create user
    const user = await directusClient.createUser({
      email,
      password: hashedPassword,
      first_name: firstName,
      last_name: lastName,
      role: 'user',
    });

    // Generate tokens
    const accessToken = generateToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    const refreshToken = generateRefreshToken({ userId: user.id });

    logger.info({
      type: 'user_registered',
      userId: user.id,
      email: user.email,
    });

    res.status(201).json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        expiresIn: 604800,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.first_name,
          lastName: user.last_name,
          role: user.role,
        },
      },
    });
  })
);

/**
 * @route POST /api/v1/auth/login
 * @desc Login user
 */
router.post('/login',
  authRateLimiter,
  validate(userSchemas.login),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    // Get user
    const user = await directusClient.getUserByEmail(email);
    if (!user) {
      throw new AuthenticationError('Invalid credentials');
    }

    // Verify password
    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      throw new AuthenticationError('Invalid credentials');
    }

    // Generate tokens
    const accessToken = generateToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    const refreshToken = generateRefreshToken({ userId: user.id });

    // Set cookie for web clients
    res.cookie('accessToken', accessToken, {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    logger.info({
      type: 'user_login',
      userId: user.id,
    });

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        expiresIn: 604800,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.first_name,
          lastName: user.last_name,
          role: user.role,
        },
      },
    });
  })
);

/**
 * @route POST /api/v1/auth/refresh
 * @desc Refresh access token
 */
router.post('/refresh',
  asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      throw new ValidationError('Refresh token required');
    }

    // Verify and decode refresh token
    // In production, also check against a token blacklist
    const jwt = await import('jsonwebtoken');
    let decoded;
    
    try {
      decoded = jwt.default.verify(refreshToken, config.security.jwtSecret);
    } catch (error) {
      throw new AuthenticationError('Invalid refresh token');
    }

    // Get user
    const user = await directusClient.getUser(decoded.userId);
    if (!user) {
      throw new AuthenticationError('User not found');
    }

    // Generate new tokens
    const newAccessToken = generateToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    const newRefreshToken = generateRefreshToken({ userId: user.id });

    res.json({
      success: true,
      data: {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        expiresIn: 604800,
      },
    });
  })
);

/**
 * @route POST /api/v1/auth/logout
 * @desc Logout user
 */
router.post('/logout',
  authenticate,
  asyncHandler(async (req, res) => {
    // Clear cookie
    res.clearCookie('accessToken');

    // In production, add token to blacklist

    logger.info({
      type: 'user_logout',
      userId: req.user.id,
    });

    res.json({
      success: true,
      message: 'Logged out successfully',
    });
  })
);

/**
 * @route GET /api/v1/auth/me
 * @desc Get current user
 */
router.get('/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await directusClient.getUser(req.user.id);

    res.json({
      success: true,
      data: {
        id: user.id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        role: user.role,
        createdAt: user.created_at,
      },
    });
  })
);

/**
 * @route GET /api/v1/auth/linkedin
 * @desc Initiate LinkedIn OAuth flow
 */
router.get('/linkedin',
  authenticate,
  asyncHandler(async (req, res) => {
    const { subscriptionId } = req.query;

    if (!subscriptionId) {
      throw new ValidationError('Subscription ID required');
    }

    // Generate state token (includes subscription ID for callback)
    const state = Buffer.from(JSON.stringify({
      subscriptionId,
      userId: req.user.id,
      timestamp: Date.now(),
    })).toString('base64');

    const authUrl = linkedinService.getAuthorizationUrl(state);

    res.json({
      success: true,
      data: { authUrl, state },
    });
  })
);

/**
 * @route GET /api/v1/auth/linkedin/callback
 * @desc LinkedIn OAuth callback
 */
router.get('/linkedin/callback',
  asyncHandler(async (req, res) => {
    const { code, state, error } = req.query;

    if (error) {
      logger.error({
        type: 'linkedin_oauth_error',
        error,
      });
      return res.redirect(`${config.cors.origins[0]}/linkedin/error?error=${error}`);
    }

    if (!code || !state) {
      throw new ValidationError('Missing code or state parameter');
    }

    // Decode state
    let stateData;
    try {
      stateData = JSON.parse(Buffer.from(state, 'base64').toString());
    } catch {
      throw new ValidationError('Invalid state parameter');
    }

    const { subscriptionId, userId } = stateData;

    // Exchange code for tokens
    const tokens = await linkedinService.exchangeCodeForToken(code);

    // Update subscription with tokens
    await directusClient.updateSubscription(subscriptionId, {
      linkedin_access_token: tokens.accessToken,
      linkedin_refresh_token: tokens.refreshToken,
      linkedin_token_expires: new Date(Date.now() + tokens.expiresIn * 1000).toISOString(),
    });

    logger.info({
      type: 'linkedin_connected',
      userId,
      subscriptionId,
    });

    // Redirect to frontend success page
    res.redirect(`${config.cors.origins[0]}/linkedin/success?subscriptionId=${subscriptionId}`);
  })
);

/**
 * @route POST /api/v1/auth/change-password
 * @desc Change user password
 */
router.post('/change-password',
  authenticate,
  authRateLimiter,
  validate(userSchemas.changePassword),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;

    // Get user
    const user = await directusClient.getUser(req.user.id);

    // Verify current password
    const validPassword = await bcrypt.compare(currentPassword, user.password);
    if (!validPassword) {
      throw new AuthenticationError('Current password is incorrect');
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(newPassword, config.security.bcryptRounds);

    // Update password
    await directusClient.updateUser(req.user.id, { password: hashedPassword });

    logger.info({
      type: 'password_changed',
      userId: req.user.id,
    });

    res.json({
      success: true,
      message: 'Password changed successfully',
    });
  })
);

export default router;
