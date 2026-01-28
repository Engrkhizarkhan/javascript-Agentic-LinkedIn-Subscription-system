# Deployment Guide

This guide covers deploying the Agentic LinkedIn Subscription System to various environments.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Local Development](#local-development)
3. [Docker Deployment](#docker-deployment)
4. [Kubernetes Deployment](#kubernetes-deployment)
5. [Cloud Deployments](#cloud-deployments)
6. [SSL/TLS Configuration](#ssltls-configuration)
7. [Environment Configuration](#environment-configuration)
8. [Database Setup](#database-setup)
9. [Monitoring & Logging](#monitoring--logging)
10. [Scaling](#scaling)
11. [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Required Software

| Software | Version | Purpose |
|----------|---------|---------|
| Node.js | 20+ | Runtime |
| PostgreSQL | 16+ | Database |
| Docker | 24+ | Containerization |
| Docker Compose | 2.0+ | Local orchestration |

### Required Accounts

- **OpenAI**: API key for AI features
- **LinkedIn Developer**: OAuth app credentials
- **Container Registry**: For Docker images (GitHub, Docker Hub, etc.)

---

## Local Development

### Quick Start

```bash
# Clone repository
git clone <repository-url>
cd agentic-linkedin-subscription-system

# Install dependencies
npm install

# Setup environment
cp .env.example .env
# Edit .env with your credentials

# Start development server
npm run dev
```

### With Docker (Recommended)

```bash
# Start all services
docker-compose -f docker-compose.yml -f docker-compose.dev.yml up -d

# View logs
docker-compose logs -f app

# Stop services
docker-compose down
```

### Service URLs (Development)

| Service | URL |
|---------|-----|
| API | http://localhost:3000 |
| GraphQL Playground | http://localhost:3000/graphql |
| Directus Admin | http://localhost:8055 |
| Adminer (DB GUI) | http://localhost:8081 |
| Redis Commander | http://localhost:8082 |

---

## Docker Deployment

### Building the Image

```bash
# Build production image
docker build -t linkedin-subscription-api:latest .

# Build with specific tag
docker build -t linkedin-subscription-api:v1.0.0 .

# Multi-platform build
docker buildx build --platform linux/amd64,linux/arm64 \
  -t linkedin-subscription-api:latest .
```

### Running with Docker Compose

```bash
# Production deployment
docker-compose up -d

# With environment file
docker-compose --env-file .env.production up -d

# Scale application
docker-compose up -d --scale app=3

# View status
docker-compose ps

# View logs
docker-compose logs -f

# Graceful shutdown
docker-compose down
```

### Docker Compose Configuration

```yaml
# docker-compose.production.yml
version: '3.9'

services:
  app:
    image: ghcr.io/your-org/linkedin-subscription:${VERSION:-latest}
    deploy:
      replicas: 3
      resources:
        limits:
          cpus: '1'
          memory: 1G
        reservations:
          cpus: '0.5'
          memory: 512M
      restart_policy:
        condition: on-failure
        delay: 5s
        max_attempts: 3
```

---

## Kubernetes Deployment

### Prerequisites

- Kubernetes cluster (1.25+)
- kubectl configured
- Helm 3.x (optional)

### Deployment Manifests

#### Namespace

```yaml
# k8s/namespace.yaml
apiVersion: v1
kind: Namespace
metadata:
  name: linkedin-subscription
  labels:
    app: linkedin-subscription
```

#### ConfigMap

```yaml
# k8s/configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: linkedin-config
  namespace: linkedin-subscription
data:
  NODE_ENV: "production"
  PORT: "3000"
  LOG_LEVEL: "info"
  DIRECTUS_URL: "http://directus-service:8055"
```

#### Secrets

```yaml
# k8s/secrets.yaml
apiVersion: v1
kind: Secret
metadata:
  name: linkedin-secrets
  namespace: linkedin-subscription
type: Opaque
stringData:
  JWT_SECRET: "your-jwt-secret"
  OPENAI_API_KEY: "sk-..."
  LINKEDIN_CLIENT_SECRET: "..."
  DATABASE_URL: "postgresql://..."
```

#### Deployment

```yaml
# k8s/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: linkedin-api
  namespace: linkedin-subscription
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
          name: http
        - containerPort: 8080
          name: mcp
        envFrom:
        - configMapRef:
            name: linkedin-config
        - secretRef:
            name: linkedin-secrets
        resources:
          requests:
            cpu: "250m"
            memory: "256Mi"
          limits:
            cpu: "1000m"
            memory: "1Gi"
        livenessProbe:
          httpGet:
            path: /api/v1/health/live
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
          timeoutSeconds: 5
          failureThreshold: 3
        readinessProbe:
          httpGet:
            path: /api/v1/health/ready
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
          timeoutSeconds: 3
          failureThreshold: 3
        startupProbe:
          httpGet:
            path: /api/v1/health
            port: 3000
          failureThreshold: 30
          periodSeconds: 10
```

#### Service

```yaml
# k8s/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: linkedin-api-service
  namespace: linkedin-subscription
spec:
  selector:
    app: linkedin-api
  ports:
  - name: http
    port: 80
    targetPort: 3000
  - name: mcp
    port: 8080
    targetPort: 8080
  type: ClusterIP
```

#### Ingress

```yaml
# k8s/ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: linkedin-ingress
  namespace: linkedin-subscription
  annotations:
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/proxy-body-size: "10m"
    cert-manager.io/cluster-issuer: "letsencrypt-prod"
spec:
  ingressClassName: nginx
  tls:
  - hosts:
    - api.your-domain.com
    secretName: linkedin-tls
  rules:
  - host: api.your-domain.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: linkedin-api-service
            port:
              number: 80
```

#### HorizontalPodAutoscaler

```yaml
# k8s/hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: linkedin-api-hpa
  namespace: linkedin-subscription
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: linkedin-api
  minReplicas: 3
  maxReplicas: 10
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
  - type: Resource
    resource:
      name: memory
      target:
        type: Utilization
        averageUtilization: 80
```

### Apply Manifests

```bash
# Apply all manifests
kubectl apply -f k8s/

# Check deployment status
kubectl get pods -n linkedin-subscription

# View logs
kubectl logs -f deployment/linkedin-api -n linkedin-subscription

# Port forward for testing
kubectl port-forward svc/linkedin-api-service 3000:80 -n linkedin-subscription
```

---

## Cloud Deployments

### AWS (ECS/Fargate)

```json
// task-definition.json
{
  "family": "linkedin-api",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "1024",
  "memory": "2048",
  "containerDefinitions": [
    {
      "name": "api",
      "image": "your-ecr-repo/linkedin-api:latest",
      "portMappings": [
        { "containerPort": 3000, "protocol": "tcp" },
        { "containerPort": 8080, "protocol": "tcp" }
      ],
      "healthCheck": {
        "command": ["CMD-SHELL", "curl -f http://localhost:3000/api/v1/health || exit 1"],
        "interval": 30,
        "timeout": 5,
        "retries": 3
      },
      "environment": [
        { "name": "NODE_ENV", "value": "production" }
      ],
      "secrets": [
        { "name": "JWT_SECRET", "valueFrom": "arn:aws:secretsmanager:..." }
      ],
      "logConfiguration": {
        "logDriver": "awslogs",
        "options": {
          "awslogs-group": "/ecs/linkedin-api",
          "awslogs-region": "us-east-1",
          "awslogs-stream-prefix": "ecs"
        }
      }
    }
  ]
}
```

### Google Cloud (Cloud Run)

```bash
# Deploy to Cloud Run
gcloud run deploy linkedin-api \
  --image gcr.io/your-project/linkedin-api:latest \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production" \
  --set-secrets "JWT_SECRET=jwt-secret:latest,OPENAI_API_KEY=openai-key:latest" \
  --min-instances 1 \
  --max-instances 10 \
  --memory 1Gi \
  --cpu 1
```

### Azure (Container Apps)

```bash
# Create container app
az containerapp create \
  --name linkedin-api \
  --resource-group your-rg \
  --environment your-env \
  --image your-acr.azurecr.io/linkedin-api:latest \
  --target-port 3000 \
  --ingress external \
  --min-replicas 1 \
  --max-replicas 10 \
  --cpu 1 \
  --memory 2Gi \
  --env-vars "NODE_ENV=production" \
  --secrets "jwt-secret=your-secret"
```

---

## SSL/TLS Configuration

### Generate Self-Signed Certificates (Development)

```bash
# Create SSL directory
mkdir -p nginx/ssl

# Generate certificate
openssl req -x509 -nodes -days 365 \
  -newkey rsa:2048 \
  -keyout nginx/ssl/key.pem \
  -out nginx/ssl/cert.pem \
  -subj "/CN=localhost"
```

### Let's Encrypt (Production)

Using Certbot with Nginx:

```bash
# Install certbot
apt-get install certbot python3-certbot-nginx

# Obtain certificate
certbot --nginx -d api.your-domain.com

# Auto-renewal
certbot renew --dry-run
```

---

## Environment Configuration

### Development

```env
NODE_ENV=development
PORT=3000
LOG_LEVEL=debug
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/linkedin_dev
```

### Staging

```env
NODE_ENV=staging
PORT=3000
LOG_LEVEL=info
DATABASE_URL=postgresql://user:pass@staging-db:5432/linkedin_staging
```

### Production

```env
NODE_ENV=production
PORT=3000
LOG_LEVEL=warn
DATABASE_URL=postgresql://user:pass@prod-db:5432/linkedin_prod
```

---

## Database Setup

### PostgreSQL Initialization

```sql
-- Create database
CREATE DATABASE linkedin_subscription;

-- Create user
CREATE USER app_user WITH ENCRYPTED PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE linkedin_subscription TO app_user;

-- Run migrations
\i scripts/init-db.sql
```

### Connection Pooling

For production, use PgBouncer:

```ini
# pgbouncer.ini
[databases]
linkedin = host=localhost port=5432 dbname=linkedin_subscription

[pgbouncer]
pool_mode = transaction
max_client_conn = 1000
default_pool_size = 20
```

---

## Monitoring & Logging

### Prometheus Metrics

Add to your application:

```javascript
import promClient from 'prom-client';

// Enable default metrics
promClient.collectDefaultMetrics();

// Custom metrics
const httpRequestDuration = new promClient.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status'],
});
```

### Grafana Dashboard

Import the included dashboard: `monitoring/grafana-dashboard.json`

### Log Aggregation

Configure Pino to output to stdout (Docker logs):

```javascript
// Already configured in src/utils/logger.js
// Logs are JSON formatted for easy parsing
```

---

## Scaling

### Horizontal Scaling

```bash
# Docker Compose
docker-compose up -d --scale app=5

# Kubernetes
kubectl scale deployment linkedin-api --replicas=5 -n linkedin-subscription
```

### Vertical Scaling

Update resource limits in deployment configuration.

### Database Scaling

- Use read replicas for read-heavy workloads
- Implement connection pooling
- Consider managed database services

---

## Troubleshooting

### Common Issues

#### Container won't start

```bash
# Check logs
docker logs linkedin-subscription-api

# Check health
curl http://localhost:3000/api/v1/health/detailed
```

#### Database connection failed

```bash
# Verify connection
psql $DATABASE_URL -c "SELECT 1"

# Check environment variables
docker exec linkedin-api env | grep DATABASE
```

#### High memory usage

```bash
# Check memory
docker stats linkedin-api

# Enable garbage collection logging
NODE_OPTIONS="--trace-gc" npm start
```

### Health Checks

```bash
# Basic health
curl http://localhost:3000/api/v1/health

# Detailed health
curl http://localhost:3000/api/v1/health/detailed

# Kubernetes probes
curl http://localhost:3000/api/v1/health/ready
curl http://localhost:3000/api/v1/health/live
```

### Debug Mode

```bash
# Enable debug logging
LOG_LEVEL=debug npm start

# Node.js debugging
node --inspect src/index.js
```

---

## Security Checklist

- [ ] All secrets stored securely (not in code)
- [ ] HTTPS enabled with valid certificates
- [ ] Rate limiting configured
- [ ] CORS properly configured
- [ ] Security headers enabled
- [ ] Database credentials rotated
- [ ] API keys have minimal permissions
- [ ] Logs don't contain sensitive data
- [ ] Regular security updates applied
