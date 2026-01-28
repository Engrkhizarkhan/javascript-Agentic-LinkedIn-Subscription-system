import { gql } from 'graphql-tag';

/**
 * GraphQL Type Definitions
 * Complete schema for the LinkedIn Subscription System
 */

const typeDefs = gql`
  # ==================== Scalars ====================
  scalar DateTime
  scalar JSON

  # ==================== Enums ====================
  enum TaskStatus {
    PENDING
    PROCESSING
    COMPLETED
    FAILED
    CANCELLED
  }

  enum SubscriptionPlan {
    FREE
    BASIC
    PROFESSIONAL
    ENTERPRISE
  }

  enum SubscriptionStatus {
    ACTIVE
    PAUSED
    CANCELLED
    EXPIRED
  }

  enum UserRole {
    ADMIN
    USER
    API
    VIEWER
  }

  enum LogLevel {
    DEBUG
    INFO
    WARN
    ERROR
    FATAL
  }

  enum PostType {
    TEXT
    IMAGE
    VIDEO
    ARTICLE
    DOCUMENT
  }

  enum SortOrder {
    ASC
    DESC
  }

  # ==================== Input Types ====================
  input PaginationInput {
    page: Int = 1
    limit: Int = 20
    sortBy: String = "created_at"
    sortOrder: SortOrder = DESC
  }

  input CreateUserInput {
    email: String!
    password: String!
    firstName: String
    lastName: String
    role: UserRole = USER
  }

  input UpdateUserInput {
    email: String
    firstName: String
    lastName: String
    role: UserRole
  }

  input CreateSubscriptionInput {
    name: String!
    linkedinProfileUrl: String!
    plan: SubscriptionPlan = FREE
  }

  input UpdateSubscriptionInput {
    name: String
    linkedinProfileUrl: String
    plan: SubscriptionPlan
    status: SubscriptionStatus
  }

  input CreateTaskInput {
    prompt: String!
    subscriptionId: ID!
    metadata: JSON
    priority: Int = 5
    scheduledFor: DateTime
  }

  input UpdateTaskInput {
    status: TaskStatus
    result: String
    metadata: JSON
    priority: Int
  }

  input TaskFilterInput {
    status: TaskStatus
    subscriptionId: ID
    fromDate: DateTime
    toDate: DateTime
  }

  input GenerateContentInput {
    topic: String!
    tone: String = "professional"
    targetAudience: String
    keywords: [String]
    maxLength: Int = 1500
    includeHashtags: Boolean = true
    includeCallToAction: Boolean = true
  }

  input AnalyzeContentInput {
    content: String!
    aspects: [String] = ["engagement", "suggestions"]
  }

  input CreatePostInput {
    subscriptionId: ID!
    content: String!
    type: PostType = TEXT
    visibility: String = "PUBLIC"
    hashtags: [String]
    scheduledFor: DateTime
  }

  input EngagementInput {
    subscriptionId: ID!
    postUrn: String!
    type: String!
    content: String
  }

  # ==================== Types ====================
  type User {
    id: ID!
    email: String!
    firstName: String
    lastName: String
    role: UserRole!
    createdAt: DateTime!
    subscriptions: [Subscription!]
  }

  type Subscription {
    id: ID!
    name: String!
    linkedinProfileUrl: String!
    plan: SubscriptionPlan!
    status: SubscriptionStatus!
    user: User!
    tasks: [Task!]
    createdAt: DateTime!
    updatedAt: DateTime
    stats: SubscriptionStats
  }

  type SubscriptionStats {
    totalTasks: Int!
    completedTasks: Int!
    failedTasks: Int!
    totalPosts: Int!
    totalEngagements: Int!
  }

  type Task {
    id: ID!
    status: TaskStatus!
    prompt: String!
    result: String
    subscription: Subscription!
    metadata: JSON
    priority: Int!
    scheduledFor: DateTime
    createdAt: DateTime!
    updatedAt: DateTime
    logs: [Log!]
  }

  type Log {
    id: ID!
    level: LogLevel!
    message: String!
    task: Task
    createdAt: DateTime!
  }

  type LinkedInProfile {
    id: String!
    firstName: String!
    lastName: String!
    email: String
    profilePicture: String
  }

  type LinkedInPost {
    id: String!
    urn: String!
    content: String!
    createdAt: DateTime!
    analytics: PostAnalytics
  }

  type PostAnalytics {
    likes: Int!
    comments: Int!
    shares: Int!
    views: Int!
  }

  type GeneratedContent {
    post: String!
    hashtags: [String!]
    suggestedTime: String
    engagementTips: [String!]
  }

  type ContentAnalysis {
    score: Int!
    readability: String!
    engagementPotential: String!
    sentiment: String!
    strengths: [String!]
    improvements: [String!]
    optimizedVersion: String
    hashtagSuggestions: [String!]
  }

  type ContentIdea {
    title: String!
    description: String!
    format: String!
    estimatedEngagement: String!
  }

  type TrendingTopics {
    topics: [String!]
    hashtags: [String!]
    emergingThemes: [String!]
    contentOpportunities: [String!]
  }

  type AuthPayload {
    accessToken: String!
    refreshToken: String!
    expiresIn: Int!
    user: User!
  }

  type LinkedInAuthUrl {
    url: String!
    state: String!
  }

  type PaginatedTasks {
    items: [Task!]!
    total: Int!
    page: Int!
    limit: Int!
    hasMore: Boolean!
  }

  type PaginatedSubscriptions {
    items: [Subscription!]!
    total: Int!
    page: Int!
    limit: Int!
    hasMore: Boolean!
  }

  type HealthStatus {
    status: String!
    version: String!
    uptime: Float!
    services: ServiceHealth!
  }

  type ServiceHealth {
    database: String!
    cache: String!
    openai: String!
    linkedin: String!
    directus: String!
  }

  # ==================== Queries ====================
  type Query {
    # Health
    health: HealthStatus!

    # Users
    me: User
    user(id: ID!): User
    users(pagination: PaginationInput): [User!]!

    # Subscriptions
    subscription(id: ID!): Subscription
    subscriptions(pagination: PaginationInput): PaginatedSubscriptions!
    mySubscriptions: [Subscription!]!

    # Tasks
    task(id: ID!): Task
    tasks(filter: TaskFilterInput, pagination: PaginationInput): PaginatedTasks!
    
    # LinkedIn
    linkedinProfile(subscriptionId: ID!): LinkedInProfile
    linkedinAuthUrl: LinkedInAuthUrl!
    
    # AI
    trendingTopics(industry: String!): TrendingTopics!
    contentIdeas(topic: String!, count: Int = 5): [ContentIdea!]!

    # Logs
    logs(taskId: ID, level: LogLevel, pagination: PaginationInput): [Log!]!
  }

  # ==================== Mutations ====================
  type Mutation {
    # Auth
    register(input: CreateUserInput!): AuthPayload!
    login(email: String!, password: String!): AuthPayload!
    refreshToken(refreshToken: String!): AuthPayload!
    logout: Boolean!

    # Users
    updateUser(id: ID!, input: UpdateUserInput!): User!
    changePassword(currentPassword: String!, newPassword: String!): Boolean!
    deleteUser(id: ID!): Boolean!

    # Subscriptions
    createSubscription(input: CreateSubscriptionInput!): Subscription!
    updateSubscription(id: ID!, input: UpdateSubscriptionInput!): Subscription!
    deleteSubscription(id: ID!): Boolean!
    connectLinkedIn(subscriptionId: ID!, code: String!): Subscription!

    # Tasks
    createTask(input: CreateTaskInput!): Task!
    updateTask(id: ID!, input: UpdateTaskInput!): Task!
    cancelTask(id: ID!): Task!
    retryTask(id: ID!): Task!
    deleteTask(id: ID!): Boolean!

    # LinkedIn Actions
    createPost(input: CreatePostInput!): LinkedInPost!
    engageWithPost(input: EngagementInput!): Boolean!

    # AI Generation
    generateContent(input: GenerateContentInput!): GeneratedContent!
    analyzeContent(input: AnalyzeContentInput!): ContentAnalysis!
    generateAndPost(subscriptionId: ID!, input: GenerateContentInput!): LinkedInPost!
  }

  # ==================== Subscriptions ====================
  type Subscription {
    taskCreated(subscriptionId: ID): Task!
    taskUpdated(taskId: ID): Task!
    taskCompleted(subscriptionId: ID): Task!
    postPublished(subscriptionId: ID): LinkedInPost!
    engagementReceived(subscriptionId: ID): JSON!
  }
`;

export default typeDefs;
