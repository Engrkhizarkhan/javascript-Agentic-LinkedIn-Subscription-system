# API Reference

Complete API documentation for the Agentic LinkedIn Subscription System.

## Base URL

```
Development: http://localhost:3000/api/v1
Production: https://api.your-domain.com/api/v1
```

## Authentication

All protected endpoints require a Bearer token in the Authorization header:

```http
Authorization: Bearer <your-jwt-token>
```

### Rate Limits

| Endpoint Type | Limit | Window |
|--------------|-------|--------|
| API (general) | 1000 requests | 15 minutes |
| Authentication | 10 requests | 15 minutes |
| AI Generation | 50 requests | 15 minutes |
| LinkedIn API | 100 requests | 15 minutes |

---

## Authentication Endpoints

### Register User

Create a new user account.

```http
POST /auth/register
```

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecurePassword123!",
  "name": "John Doe"
}
```

**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "user@example.com",
      "name": "John Doe",
      "role": "user",
      "createdAt": "2024-01-15T10:30:00.000Z"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

**Validation Rules:**
- `email`: Valid email format, required
- `password`: Min 8 characters, must contain uppercase, lowercase, number, required
- `name`: Min 2 characters, max 100 characters, required

---

### Login

Authenticate and receive tokens.

```http
POST /auth/login
```

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecurePassword123!"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": "24h",
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "user@example.com",
      "name": "John Doe",
      "role": "user"
    }
  }
}
```

**Error Response (401 Unauthorized):**
```json
{
  "success": false,
  "error": "AUTHENTICATION_ERROR",
  "message": "Invalid email or password"
}
```

---

### Refresh Token

Get a new access token using refresh token.

```http
POST /auth/refresh
```

**Request Body:**
```json
{
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": "24h"
  }
}
```

---

### Get Current User

Get authenticated user's profile.

```http
GET /auth/me
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "user@example.com",
    "name": "John Doe",
    "role": "user",
    "subscription": {
      "plan": "professional",
      "usageCount": 45,
      "usageLimit": 200
    },
    "linkedInConnected": true,
    "createdAt": "2024-01-15T10:30:00.000Z"
  }
}
```

---

### LinkedIn OAuth

Initiate LinkedIn OAuth flow.

```http
GET /auth/linkedin
```

Redirects to LinkedIn authorization page.

---

### LinkedIn OAuth Callback

Handle LinkedIn OAuth callback.

```http
GET /auth/linkedin/callback?code=<auth_code>&state=<state>
```

Redirects to frontend with tokens or error.

---

## Task Endpoints

### List Tasks

Get paginated list of user's tasks.

```http
GET /tasks
Authorization: Bearer <token>
```

**Query Parameters:**
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `page` | number | 1 | Page number |
| `limit` | number | 20 | Items per page (max 100) |
| `status` | string | - | Filter by status: pending, processing, completed, failed, cancelled |
| `taskType` | string | - | Filter by type: linkedin_post, content_analysis, etc. |
| `sortBy` | string | createdAt | Sort field |
| `sortOrder` | string | desc | Sort order: asc, desc |

**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "id": "task-uuid",
      "prompt": "Create a LinkedIn post about AI",
      "taskType": "linkedin_post",
      "status": "completed",
      "priority": 5,
      "result": {
        "content": "Generated content...",
        "metadata": {}
      },
      "createdAt": "2024-01-15T10:30:00.000Z",
      "completedAt": "2024-01-15T10:30:45.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 45,
    "totalPages": 3
  }
}
```

---

### Create Task

Create a new task for processing.

```http
POST /tasks
Authorization: Bearer <token>
```

**Request Body:**
```json
{
  "prompt": "Create a LinkedIn post about the future of AI in healthcare",
  "taskType": "linkedin_post",
  "priority": 5,
  "metadata": {
    "tone": "professional",
    "includeHashtags": true,
    "targetAudience": "healthcare professionals"
  }
}
```

**Task Types:**
| Type | Description |
|------|-------------|
| `linkedin_post` | Generate LinkedIn post content |
| `content_analysis` | Analyze content for improvements |
| `comment_generation` | Generate engagement comments |
| `trend_analysis` | Analyze trending topics |
| `content_ideas` | Generate content ideas |

**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "id": "task-uuid",
    "prompt": "Create a LinkedIn post about...",
    "taskType": "linkedin_post",
    "status": "pending",
    "priority": 5,
    "createdAt": "2024-01-15T10:30:00.000Z"
  }
}
```

---

### Get Task

Get a specific task by ID.

```http
GET /tasks/:id
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "task-uuid",
    "prompt": "Create a LinkedIn post about...",
    "taskType": "linkedin_post",
    "status": "completed",
    "priority": 5,
    "result": {
      "content": "🚀 The future of AI in healthcare...",
      "metadata": {
        "wordCount": 150,
        "readingTime": "1 min",
        "hashtagCount": 5
      }
    },
    "logs": [
      {
        "timestamp": "2024-01-15T10:30:00.000Z",
        "level": "info",
        "message": "Task created"
      },
      {
        "timestamp": "2024-01-15T10:30:15.000Z",
        "level": "info",
        "message": "Task assigned to agent"
      }
    ],
    "createdAt": "2024-01-15T10:30:00.000Z",
    "completedAt": "2024-01-15T10:30:45.000Z"
  }
}
```

---

### Cancel Task

Cancel a pending or processing task.

```http
POST /tasks/:id/cancel
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "task-uuid",
    "status": "cancelled"
  }
}
```

---

### Retry Task

Retry a failed task.

```http
POST /tasks/:id/retry
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "task-uuid",
    "status": "pending",
    "retryCount": 1
  }
}
```

---

## Subscription Endpoints

### Get Current Subscription

Get user's current subscription details.

```http
GET /subscriptions/current
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "sub-uuid",
    "plan": "professional",
    "status": "active",
    "usageCount": 45,
    "usageLimit": 200,
    "features": [
      "ai_content_generation",
      "linkedin_posting",
      "analytics",
      "priority_support"
    ],
    "startsAt": "2024-01-01T00:00:00.000Z",
    "expiresAt": "2024-02-01T00:00:00.000Z"
  }
}
```

---

### Get Subscription Plans

Get all available subscription plans.

```http
GET /subscriptions/plans
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "id": "free",
      "name": "Free",
      "price": 0,
      "interval": "month",
      "limits": {
        "posts": 10,
        "aiGenerations": 5
      },
      "features": ["basic_posting"]
    },
    {
      "id": "starter",
      "name": "Starter",
      "price": 9.99,
      "interval": "month",
      "limits": {
        "posts": 50,
        "aiGenerations": 25
      },
      "features": ["basic_posting", "ai_content_generation"]
    },
    {
      "id": "professional",
      "name": "Professional",
      "price": 29.99,
      "interval": "month",
      "limits": {
        "posts": 200,
        "aiGenerations": 100
      },
      "features": ["basic_posting", "ai_content_generation", "analytics", "priority_support"]
    },
    {
      "id": "enterprise",
      "name": "Enterprise",
      "price": null,
      "interval": "month",
      "limits": {
        "posts": -1,
        "aiGenerations": -1
      },
      "features": ["all"]
    }
  ]
}
```

---

### Upgrade Subscription

Upgrade to a new subscription plan.

```http
POST /subscriptions/upgrade
Authorization: Bearer <token>
```

**Request Body:**
```json
{
  "plan": "professional"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "sub-uuid",
    "plan": "professional",
    "status": "active"
  }
}
```

---

## LinkedIn Endpoints

### Generate Post

Generate AI-powered LinkedIn post content.

```http
POST /linkedin/generate
Authorization: Bearer <token>
```

**Request Body:**
```json
{
  "topic": "The impact of AI on software development",
  "tone": "thought_leadership",
  "style": "storytelling",
  "includeHashtags": true,
  "includeEmojis": true,
  "maxLength": 1500
}
```

**Tone Options:**
- `professional`
- `casual`
- `thought_leadership`
- `educational`
- `inspirational`

**Style Options:**
- `listicle`
- `storytelling`
- `how_to`
- `question`
- `announcement`

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "content": "🚀 The AI revolution in software development...\n\n#AI #SoftwareDevelopment #Tech",
    "metadata": {
      "wordCount": 145,
      "characterCount": 890,
      "hashtagCount": 5,
      "estimatedReadTime": "1 min",
      "tone": "thought_leadership",
      "suggestions": [
        "Consider adding a call-to-action",
        "The hook is strong"
      ]
    }
  }
}
```

---

### Create Post

Publish a post to LinkedIn.

```http
POST /linkedin/posts
Authorization: Bearer <token>
```

**Request Body:**
```json
{
  "content": "🚀 Excited to share my thoughts on AI...",
  "visibility": "PUBLIC"
}
```

**Visibility Options:**
- `PUBLIC` - Visible to anyone
- `CONNECTIONS` - Visible to connections only

**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "postId": "urn:li:share:1234567890",
    "url": "https://www.linkedin.com/feed/update/urn:li:share:1234567890",
    "createdAt": "2024-01-15T10:30:00.000Z"
  }
}
```

---

### Get Post Analytics

Get analytics for a LinkedIn post.

```http
GET /linkedin/posts/:postId/analytics
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "postId": "urn:li:share:1234567890",
    "impressions": 1250,
    "likes": 45,
    "comments": 12,
    "shares": 8,
    "clicks": 67,
    "engagementRate": 3.6,
    "demographics": {
      "topIndustries": ["Technology", "Software"],
      "topLocations": ["United States", "United Kingdom"]
    }
  }
}
```

---

### Get Trending Topics

Get trending topics on LinkedIn.

```http
GET /linkedin/trending
Authorization: Bearer <token>
```

**Query Parameters:**
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `industry` | string | - | Filter by industry |
| `limit` | number | 10 | Number of topics |

**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "topic": "Artificial Intelligence",
      "score": 95,
      "growth": "+15%",
      "relatedHashtags": ["#AI", "#MachineLearning"]
    },
    {
      "topic": "Remote Work",
      "score": 87,
      "growth": "+8%",
      "relatedHashtags": ["#RemoteWork", "#WFH"]
    }
  ]
}
```

---

## Webhook Endpoints

### List Webhooks

Get all webhooks for the user.

```http
GET /webhooks
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "id": "webhook-uuid",
      "url": "https://your-server.com/webhook",
      "events": ["task.completed", "task.failed"],
      "active": true,
      "deliveryCount": 45,
      "lastTriggeredAt": "2024-01-15T10:30:00.000Z"
    }
  ]
}
```

---

### Create Webhook

Create a new webhook.

```http
POST /webhooks
Authorization: Bearer <token>
```

**Request Body:**
```json
{
  "url": "https://your-server.com/webhook",
  "events": ["task.created", "task.completed", "task.failed"],
  "secret": "optional-custom-secret"
}
```

**Available Events:**
| Event | Description |
|-------|-------------|
| `task.created` | New task created |
| `task.processing` | Task started processing |
| `task.completed` | Task completed successfully |
| `task.failed` | Task failed |
| `subscription.updated` | Subscription changed |
| `linkedin.post.published` | LinkedIn post published |

**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "id": "webhook-uuid",
    "url": "https://your-server.com/webhook",
    "events": ["task.created", "task.completed", "task.failed"],
    "secret": "generated-or-provided-secret",
    "active": true
  }
}
```

---

### Webhook Payload Format

```json
{
  "event": "task.completed",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "data": {
    "taskId": "task-uuid",
    "status": "completed",
    "result": {}
  }
}
```

**Signature Verification:**
```javascript
const crypto = require('crypto');

function verifyWebhook(payload, signature, secret) {
  const [timestamp, hash] = signature.split(',').map(s => s.split('=')[1]);
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${JSON.stringify(payload)}`)
    .digest('hex');
  return hash === expected;
}
```

---

## Health Endpoints

### Basic Health Check

```http
GET /health
```

**Response (200 OK):**
```json
{
  "status": "ok",
  "timestamp": "2024-01-15T10:30:00.000Z"
}
```

---

### Detailed Health Check

```http
GET /health/detailed
```

**Response (200 OK):**
```json
{
  "status": "ok",
  "version": "1.0.0",
  "uptime": 86400,
  "services": {
    "database": { "status": "connected", "latency": 5 },
    "directus": { "status": "connected", "latency": 12 },
    "cache": { "status": "ok", "size": 150, "hits": 4500, "misses": 200 }
  },
  "memory": {
    "heapUsed": 45000000,
    "heapTotal": 100000000,
    "rss": 120000000
  }
}
```

---

## Error Responses

All errors follow a consistent format:

```json
{
  "success": false,
  "error": "ERROR_CODE",
  "message": "Human-readable error message",
  "details": {}
}
```

### Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `VALIDATION_ERROR` | 400 | Invalid request data |
| `AUTHENTICATION_ERROR` | 401 | Invalid or missing credentials |
| `AUTHORIZATION_ERROR` | 403 | Insufficient permissions |
| `NOT_FOUND` | 404 | Resource not found |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Server error |
| `EXTERNAL_SERVICE_ERROR` | 502 | External API failure |
