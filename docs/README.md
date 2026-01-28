# Agentic LinkedIn Subscription System - JavaScript/Node.js Implementation

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-20+-green?logo=node.js" alt="Node.js">
  <img src="https://img.shields.io/badge/Express-4.18-blue?logo=express" alt="Express">
  <img src="https://img.shields.io/badge/GraphQL-16-E10098?logo=graphql" alt="GraphQL">
  <img src="https://img.shields.io/badge/License-MIT-yellow" alt="License">
</p>

An enterprise-grade, AI-powered LinkedIn automation system built with Node.js, featuring MCP (Model Context Protocol) for intelligent agent routing, GraphQL API, Directus BaaS integration, and OpenAI-powered content generation.

> **Note**: This is the JavaScript/Node.js implementation of the system. See the original [README.md](README.md) for the Rust/Axum specification.

## 🌟 Key Features

- **🤖 AI-Powered Content Generation** - OpenAI integration for LinkedIn posts, comments, and content analysis
- **🔌 MCP Server** - WebSocket-based Model Context Protocol for agentic task routing
- **📊 GraphQL API** - Full-featured API with queries, mutations, and real-time subscriptions
- **🔐 Enterprise Security** - JWT auth, RBAC, rate limiting, CSRF protection, and security headers
- **💾 Directus BaaS** - Backend-as-a-Service for data management and admin panels
- **🔗 LinkedIn Integration** - OAuth 2.0, post creation, analytics, and engagement
- **📈 Subscription Management** - Multi-tier plans with usage tracking and limits
- **🚀 Production Ready** - Docker, CI/CD, graceful shutdown, health checks

## 📋 Table of Contents

- [Architecture](#architecture)
- [Quick Start](#quick-start)
- [Configuration](#configuration)
- [API Reference](#api-reference)
- [GraphQL Schema](#graphql-schema)
- [MCP Protocol](#mcp-protocol)
- [Deployment](#deployment)
- [Testing](#testing)
- [Contributing](#contributing)

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           Client Applications                            │
│                    (Web App, Mobile, CLI, AI Agents)                    │
└────────────────┬───────────────────┬───────────────────┬────────────────┘
                 │                   │                   │
                 ▼                   ▼                   ▼
         ┌───────────────┐   ┌───────────────┐   ┌───────────────┐
         │   REST API    │   │  GraphQL API  │   │  MCP Server   │
         │  (Express)    │   │(Apollo Server)│   │  (WebSocket)  │
         └───────┬───────┘   └───────┬───────┘   └───────┬───────┘
                 │                   │                   │
                 └───────────────────┼───────────────────┘
                                     │
                 ┌───────────────────┼───────────────────┐
                 │                   │                   │
                 ▼                   ▼                   ▼
         ┌───────────────┐   ┌───────────────┐   ┌───────────────┐
         │  Auth Service │   │ Task Processor│   │ Cache Manager │
         │  (JWT/RBAC)   │   │  (Background) │   │  (LRU Cache)  │
         └───────────────┘   └───────────────┘   └───────────────┘
                 │                   │                   │
                 └───────────────────┼───────────────────┘
                                     │
         ┌───────────────────────────┼───────────────────────────┐
         │                           │                           │
         ▼                           ▼                           ▼
┌─────────────────┐       ┌─────────────────┐       ┌─────────────────┐
│   Directus BaaS │       │   OpenAI API    │       │  LinkedIn API   │
│   (PostgreSQL)  │       │ (GPT-4, GPT-3.5)│       │   (OAuth 2.0)   │
└─────────────────┘       └─────────────────┘       └─────────────────┘
```

### Component Overview

| Component | Technology | Purpose |
|-----------|------------|---------|
| REST API | Express.js 4.18 | Traditional HTTP endpoints |
| GraphQL API | Apollo Server 4.10 | Flexible queries & subscriptions |
| MCP Server | WebSocket (ws) | Agent communication protocol |
| Database | PostgreSQL 16 | Primary data storage |
| BaaS | Directus 10 | Data management & admin UI |
| Cache | LRU-Cache | In-memory caching with TTL |
| AI | OpenAI SDK 4.24 | Content generation & analysis |
| Auth | JWT + bcrypt | Authentication & authorization |

## 🚀 Quick Start

### Prerequisites

- Node.js 20+
- PostgreSQL 16+
- Docker & Docker Compose (optional)

### Installation

```bash
# Clone the repository
git clone https://github.com/your-org/agentic-linkedin-subscription-system.git
cd agentic-linkedin-subscription-system

# Install dependencies
npm install

# Copy environment configuration
cp .env.example .env

# Edit .env with your credentials
# Required: OPENAI_API_KEY, LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET, JWT_SECRET
```

### Running with Docker (Recommended)

```bash
# Start all services
docker-compose up -d

# View logs
docker-compose logs -f app

# Stop services
docker-compose down
```

### Running Locally

```bash
# Start PostgreSQL and Directus manually, then:

# Development mode (with hot reload)
npm run dev

# Production mode
npm start
```

The server will be available at:
- **REST API**: http://localhost:3000/api/v1
- **GraphQL**: http://localhost:3000/graphql
- **MCP WebSocket**: ws://localhost:3000/mcp
- **Directus Admin**: http://localhost:8055

## ⚙️ Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `NODE_ENV` | Environment mode | `development` |
| `PORT` | HTTP server port | `3000` |
| `HOST` | Server host | `localhost` |
| `DATABASE_URL` | PostgreSQL connection string | Required |
| `JWT_SECRET` | JWT signing secret | Required |
| `JWT_EXPIRES_IN` | JWT expiration time | `24h` |
| `OPENAI_API_KEY` | OpenAI API key | Required |
| `OPENAI_MODEL` | Default OpenAI model | `gpt-4o-mini` |
| `DIRECTUS_URL` | Directus server URL | `http://localhost:8055` |
| `LINKEDIN_CLIENT_ID` | LinkedIn OAuth client ID | Required |
| `LINKEDIN_CLIENT_SECRET` | LinkedIn OAuth secret | Required |
| `LOG_LEVEL` | Logging level | `info` |

### Subscription Plans

| Plan | Posts/Month | AI Generations | Price |
|------|-------------|----------------|-------|
| Free | 10 | 5 | $0 |
| Starter | 50 | 25 | $9.99 |
| Professional | 200 | 100 | $29.99 |
| Enterprise | Unlimited | Unlimited | Custom |

## 📚 API Reference

### Authentication

#### Register User
```http
POST /api/v1/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePassword123!",
  "name": "John Doe"
}
```

#### Login
```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePassword123!"
}
```

Response:
```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIs...",
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "name": "John Doe",
      "role": "user"
    }
  }
}
```

### Tasks

#### Create Task
```http
POST /api/v1/tasks
Authorization: Bearer <token>
Content-Type: application/json

{
  "prompt": "Create a LinkedIn post about AI trends in 2024",
  "taskType": "linkedin_post",
  "priority": 5,
  "metadata": {
    "tone": "professional",
    "hashtags": true
  }
}
```

#### List Tasks
```http
GET /api/v1/tasks?page=1&limit=20&status=pending
Authorization: Bearer <token>
```

### LinkedIn Integration

#### Generate AI Post
```http
POST /api/v1/linkedin/generate
Authorization: Bearer <token>
Content-Type: application/json

{
  "topic": "The future of artificial intelligence",
  "tone": "thought_leadership",
  "style": "storytelling",
  "includeHashtags": true,
  "includeEmojis": true
}
```

#### Create Post
```http
POST /api/v1/linkedin/posts
Authorization: Bearer <token>
Content-Type: application/json

{
  "content": "Excited to share my thoughts on AI...",
  "visibility": "PUBLIC"
}
```

### Health Checks

```http
GET /api/v1/health          # Basic health check
GET /api/v1/health/detailed # Detailed system status
GET /api/v1/health/ready    # Kubernetes readiness probe
GET /api/v1/health/live     # Kubernetes liveness probe
```

## 📊 GraphQL Schema

### Queries

```graphql
type Query {
  # Users
  me: User!
  user(id: ID!): User
  users(page: Int, limit: Int): UserConnection!
  
  # Tasks
  task(id: ID!): Task
  tasks(filter: TaskFilter, page: Int, limit: Int): TaskConnection!
  
  # Subscriptions
  subscription(id: ID!): Subscription
  subscriptionPlans: [SubscriptionPlan!]!
  
  # LinkedIn
  linkedInProfile: LinkedInProfile
  postAnalytics(postId: String!): PostAnalytics
}
```

### Mutations

```graphql
type Mutation {
  # Authentication
  register(input: RegisterInput!): AuthPayload!
  login(input: LoginInput!): AuthPayload!
  refreshToken(token: String!): AuthPayload!
  
  # Tasks
  createTask(input: CreateTaskInput!): Task!
  updateTask(id: ID!, input: UpdateTaskInput!): Task!
  cancelTask(id: ID!): Task!
  retryTask(id: ID!): Task!
  
  # LinkedIn
  generateLinkedInPost(input: GeneratePostInput!): GeneratedContent!
  createLinkedInPost(input: CreatePostInput!): LinkedInPost!
  
  # Subscriptions
  createSubscription(input: CreateSubscriptionInput!): Subscription!
  upgradeSubscription(plan: SubscriptionPlan!): Subscription!
}
```

### Subscriptions (Real-time)

```graphql
type Subscription {
  taskStatusChanged(taskId: ID!): Task!
  newTask(userId: ID): Task!
  linkedInPostPublished(userId: ID): LinkedInPost!
}
```

## 🔌 MCP Protocol

The Model Context Protocol (MCP) enables AI agents to connect and receive tasks.

### Connection

```javascript
const ws = new WebSocket('ws://localhost:3000/mcp');

ws.onopen = () => {
  // Register agent with capabilities
  ws.send(JSON.stringify({
    type: 'register',
    agentId: 'my-agent-001',
    capabilities: ['linkedin_post', 'content_analysis', 'comment_generation'],
    metadata: { version: '1.0.0' }
  }));
};
```

### Message Types

| Type | Direction | Description |
|------|-----------|-------------|
| `register` | Client → Server | Register agent with capabilities |
| `registered` | Server → Client | Confirm registration |
| `task_assigned` | Server → Client | New task assignment |
| `task_result` | Client → Server | Submit task result |
| `heartbeat` | Bidirectional | Keep connection alive |
| `error` | Server → Client | Error notification |

### Task Assignment

```json
{
  "type": "task_assigned",
  "taskId": "uuid",
  "prompt": "Create a LinkedIn post about...",
  "taskType": "linkedin_post",
  "priority": 5,
  "metadata": {},
  "timeout": 30000
}
```

### Submitting Results

```json
{
  "type": "task_result",
  "taskId": "uuid",
  "success": true,
  "result": {
    "content": "Generated LinkedIn post content...",
    "metadata": {
      "wordCount": 150,
      "hashtagCount": 5
    }
  }
}
```

## 🚢 Deployment

### Docker Deployment

```bash
# Build and run with Docker Compose
docker-compose -f docker-compose.yml up -d

# Scale application instances
docker-compose up -d --scale app=3

# View logs
docker-compose logs -f
```

### Kubernetes Deployment

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: linkedin-subscription-api
spec:
  replicas: 3
  selector:
    matchLabels:
      app: linkedin-api
  template:
    metadata:
      labels:
        app: linkedin-api
    spec:
      containers:
      - name: api
        image: ghcr.io/your-org/linkedin-subscription:latest
        ports:
        - containerPort: 3000
        - containerPort: 8080
        env:
        - name: NODE_ENV
          value: "production"
        livenessProbe:
          httpGet:
            path: /api/v1/health/live
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /api/v1/health/ready
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
```

## 🧪 Testing

### Running Tests

```bash
# Run all tests
npm test

# Run unit tests only
npm run test:unit

# Run integration tests
npm run test:integration

# Run tests with coverage
npm run test:coverage

# Run load tests
npm run test:load -- --users=100 --duration=60
```

### Coverage Requirements

| Metric | Threshold |
|--------|-----------|
| Branches | 70% |
| Functions | 75% |
| Lines | 80% |
| Statements | 80% |

## 📁 Project Structure

```
├── src/
│   ├── config/           # Configuration management
│   │   ├── index.js      # Environment config loader
│   │   └── constants.js  # Application constants
│   ├── middleware/       # Express middleware
│   │   ├── auth.js       # JWT authentication
│   │   ├── cors.js       # CORS configuration
│   │   ├── rateLimiter.js# Rate limiting
│   │   └── security.js   # Security headers
│   ├── routes/           # REST API routes
│   │   ├── auth.js       # Authentication endpoints
│   │   ├── tasks.js      # Task management
│   │   ├── subscriptions.js
│   │   ├── linkedin.js   # LinkedIn integration
│   │   ├── webhooks.js   # Webhook management
│   │   ├── admin.js      # Admin endpoints
│   │   └── health.js     # Health checks
│   ├── services/         # Business logic
│   │   ├── cache.js      # LRU cache manager
│   │   ├── database.js   # PostgreSQL connection
│   │   ├── directus.js   # Directus BaaS client
│   │   ├── openai.js     # AI service
│   │   ├── linkedin.js   # LinkedIn API client
│   │   └── taskProcessor.js # Background jobs
│   ├── graphql/          # GraphQL API
│   │   └── schema/
│   │       ├── index.js  # Apollo Server setup
│   │       ├── typeDefs.js # Schema definitions
│   │       └── resolvers.js
│   ├── mcp/              # MCP Server
│   │   ├── server.js     # WebSocket server
│   │   └── client.js     # Agent client
│   ├── utils/            # Utilities
│   │   ├── logger.js     # Pino logger
│   │   ├── errors.js     # Error classes
│   │   └── validation.js # Joi schemas
│   └── index.js          # Application entry point
├── tests/                # Test suites
├── scripts/              # Database migrations
├── nginx/                # Nginx configuration
├── .github/workflows/    # CI/CD pipelines
├── docker-compose.yml    # Docker orchestration
├── Dockerfile            # Container image
└── package.json
```

## 🔒 Security

### Implemented Security Measures

- **Authentication**: JWT with refresh tokens, bcrypt password hashing
- **Authorization**: Role-based access control (RBAC)
- **Rate Limiting**: Tiered rate limits (API, Auth, AI, LinkedIn)
- **Input Validation**: Joi schemas for all endpoints
- **Security Headers**: Helmet.js (CSP, HSTS, X-Frame-Options, etc.)
- **CORS**: Configurable allowed origins
- **CSRF Protection**: CSRF tokens for state-changing operations
- **SQL Injection**: Parameterized queries
- **XSS Prevention**: Content sanitization

## 📈 Monitoring

### Health Endpoints

| Endpoint | Purpose | Response |
|----------|---------|----------|
| `/api/v1/health` | Basic health | `{ status: "ok" }` |
| `/api/v1/health/detailed` | Full system status | Services, cache, memory |
| `/api/v1/health/ready` | K8s readiness | All dependencies ready |
| `/api/v1/health/live` | K8s liveness | Process alive |

### Logging

Logs are structured JSON (Pino) and include:
- Request ID for tracing
- User ID when authenticated
- Response times
- Error stack traces

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

<p align="center">
  Made with ❤️ using Node.js
</p>
