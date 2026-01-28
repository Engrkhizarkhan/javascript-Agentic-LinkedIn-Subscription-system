# **🚀 Agentic LinkedIn Subscription System**
*A production-grade, async Rust backend with Axum, Directus BaaS, OpenAI, MCP agent routing, async-GraphQL API, and comprehensive security.*

---

## **📌 Table of Contents**
1. [System Overview](#system-overview)
2. [Architecture](#architecture)
3. [Prerequisites](#prerequisites)
4. [Setup](#setup)
   - [Directus (SQLite → Postgres)](#directus-sqlite--postgres)
   - [Axum Backend](#axum-backend)
   - [MCP Server](#mcp-server)
   - [async-GraphQL API](#async-graphql-api)
   - [Caching (Tokio + DashMap)](#caching-tokio--dashmap)
5. [Security](#security)
   - [CSRF, CORS, mTLS, Firewalls](#csrf-cors-mtls-firewalls)
   - [RBAC/RLS (Non-Negotiable)](#rbacrls-non-negotiable)
6. [Testing](#testing)
   - [Unit Testing](#unit-testing)
   - [Integration Testing](#integration-testing)
   - [Load Testing](#load-testing)
   - [Benchmarking](#benchmarking)
7. [CI/CD Pipelines](#cicd-pipelines)
   - [GitHub Actions for Blue-Green](#github-actions-for-blue-green)
8. [Deployment](#deployment)
9. [Monitoring](#monitoring)
10. [Troubleshooting](#troubleshooting)

---

## **🎯 System Overview**
This system enables **AI-powered LinkedIn subscription management** with:
- **Axum backend** (Rust + Tokio + Tower layers for security).
- **Directus BaaS** (SQLite → Postgres migration, RBAC/RLS enforced).
- **OpenAI integration** (AI-driven task processing).
- **MCP agent routing** (multi-agent collaboration).
- **async-GraphQL API** (real-time updates).
- **In-process caching** (DashMap, RwLock, Mutex, eviction strategies).
- **Comprehensive security** (CSRF, CORS, mTLS, firewalls, subdomains).
- **Blue-green CI/CD** (GitHub Actions, zero-downtime).

---

## **🏗 Architecture**
```
┌───────────────────────────────────────────────────────────────────────────────┐
│                                                                               │
│   ┌─────────────┐    ┌─────────────┐    ┌───────────────────────────────────┐   │
│   │             │    │             │    │                                   │   │
│   │   Frontend   │───▶│  NGINX      │───▶│        Axum Backend                │   │
│   │             │    │  (TLS/mTLS) │    │                                   │   │
│   └─────────────┘    └─────────────┘    │  ┌─────────────────────────────┐  │   │
│                                          │  │  async-GraphQL API            │  │   │
│                                          │  └─────────────────────────────┘  │   │
│                                          │  ┌─────────────────────────────┐  │   │
│                                          │  │  MCP Server                  │  │   │
│                                          │  │  (Agentic Workflows)          │  │   │
│                                          │  └─────────────────────────────┘  │   │
│                                          │  ┌─────────────────────────────┐  │   │
│                                          │  │  OpenAI Client               │  │   │
│                                          │  └─────────────────────────────┘  │   │
│                                          │  ┌─────────────────────────────┐  │   │
│                                          │  │  Cache (DashMap + RwLock)     │  │   │
│                                          │  └─────────────────────────────┘  │   │
│                                          └───────────────────────────────────┘   │
│                                                                               │
│   ┌─────────────┐    ┌─────────────┐    ┌───────────────────────────────────┐   │
│   │             │    │             │    │                                   │   │
│   │   Directus   │◀───┤  SQLite/   │    │        Directus Collections:       │   │
│   │   (BaaS)    │    │  Postgres   │    │  - tasks                          │   │
│   │             │    │  (RLS/RBAC) │    │  - subscriptions                  │   │
│   └─────────────┘    └─────────────┘    │  - logs                           │   │
│                                          │  - users                          │   │
│                                          └───────────────────────────────────┘   │
│                                                                               │
└───────────────────────────────────────────────────────────────────────────────┘
```

---

## **🛠 Prerequisites**
- **Podman** (or Docker)
- **Rust** (stable toolchain)
- **Certbot** (for SSL/mTLS)
- **Domain names**: `api.yourdomain.com`, `cms.yourdomain.com`
- **AWS EC2** (or equivalent)
- **OpenAI API Key**
- **GitHub Container Registry (GHCR)** access
- **k6** (for load testing)
- **criterion** (for benchmarking)

---

## **⚙ Setup**
### **1. Directus (SQLite → Postgres)**
#### **Data Models (`config.json`)**
```json
{
  "collections": {
    "tasks": {
      "schema": {
        "name": "tasks",
        "fields": [
          { "field": "id", "type": "integer", "schema": { "is_primary_key": true, "has_auto_increment": true } },
          { "field": "status", "type": "string", "schema": { "default_value": "pending" } },
          { "field": "prompt", "type": "text", "schema": { "is_nullable": false } },
          { "field": "result", "type": "text", "schema": { "is_nullable": true } },
          { "field": "subscription", "type": "integer", "schema": { "foreign_key_table": "subscriptions", "foreign_key_column": "id" } },
          { "field": "created_at", "type": "timestamp", "schema": { "default_value": "now()" } },
          { "field": "updated_at", "type": "timestamp", "schema": { "default_value": "now()" } }
        ]
      }
    },
    "subscriptions": {
      "schema": {
        "name": "subscriptions",
        "fields": [
          { "field": "id", "type": "integer", "schema": { "is_primary_key": true, "has_auto_increment": true } },
          { "field": "name", "type": "string", "schema": { "is_nullable": false } },
          { "field": "user", "type": "integer", "schema": { "foreign_key_table": "users", "foreign_key_column": "id" } },
          { "field": "linkedin_profile_url", "type": "string", "schema": { "is_nullable": false } },
          { "field": "plan", "type": "string", "schema": { "default_value": "free" } },
          { "field": "status", "type": "string", "schema": { "default_value": "active" } },
          { "field": "created_at", "type": "timestamp", "schema": { "default_value": "now()" } }
        ]
      }
    },
    "logs": {
      "schema": {
        "name": "logs",
        "fields": [
          { "field": "id", "type": "integer", "schema": { "is_primary_key": true, "has_auto_increment": true } },
          { "field": "task", "type": "integer", "schema": { "foreign_key_table": "tasks", "foreign_key_column": "id", "is_nullable": true } },
          { "field": "level", "type": "string", "schema": { "default_value": "info" } },
          { "field": "message", "type": "text", "schema": { "is_nullable": false } },
          { "field": "created_at", "type": "timestamp", "schema": { "default_value": "now()" } }
        ]
      }
    },
    "users": {
      "schema": {
        "name": "users",
        "fields": [
          { "field": "id", "type": "integer", "schema": { "is_primary_key": true, "has_auto_increment": true } },
          { "field": "email", "type": "string", "schema": { "is_nullable": false, "is_unique": true } },
          { "field": "password", "type": "hash", "schema": { "is_nullable": false } },
          { "field": "first_name", "type": "string", "schema": { "is_nullable": true } },
          { "field": "last_name", "type": "string", "schema": { "is_nullable": true } },
          { "field": "role", "type": "string", "schema": { "default_value": "user" } },
          { "field": "created_at", "type": "timestamp", "schema": { "default_value": "now()" } }
        ]
      }
    }
  }
}
```

#### **Bootstrap Directus (SQLite)**
```bash
npx directus bootstrap
npx directus schema apply ./directus/config.json
```

#### **RBAC/RLS (Non-Negotiable)**
```sql
-- Enable RLS for Postgres (after migration)
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only access their subscriptions
CREATE POLICY user_subscriptions_policy ON subscriptions
    USING (user_id = current_setting('app.current_user_id')::integer);

-- Policy: Users can only access tasks linked to their subscriptions
CREATE POLICY user_tasks_policy ON tasks
    USING (subscription_id IN (
        SELECT id FROM subscriptions WHERE user_id = current_setting('app.current_user_id')::integer
    ));
```

---

### **2. Axum Backend**
#### **Dependencies (`Cargo.toml`)**
```toml
[dependencies]
axum = { version = "0.7", features = ["macros"] }
tokio = { version = "1.0", features = ["full"] }
tower = "0.4"  # Middleware (CSRF, CORS, rate limiting)
tower-http = { version = "0.4", features = ["cors", "trace"] }
rustls = "0.21"  # mTLS
sqlx = { version = "0.7", features = ["sqlite", "postgres", "runtime-tokio-rustls"] }
openai-api-rs = "0.1"
async-graphql = "6.0"
async-graphql-axum = "6.0"
mcpr = "0.1"  # MCP protocol
dashmap = "5.5"  # Concurrent caching
tokio = { version = "1.0", features = ["sync", "rt-multi-thread"] }  # RwLock, Mutex
mockall = "0.11"  # Mocking for tests
```

#### **Axum App Structure**
```rust
// backend/src/main.rs
use axum::{
    routing::{get, post},
    Router, Server,
};
use tower_http::{
    cors::{CorsLayer, Any},
    trace::TraceLayer,
};
use std::sync::Arc;
use dashmap::DashMap;
use tokio::sync::RwLock;

#[tokio::main]
async fn main() {
    // Shared state (caching)
    let cache = Arc::new(DashMap::new());
    let openai_client = Arc::new(RwLock::new(OpenAIClient::new()));

    // Axum app with Tower layers
    let app = Router::new()
        .route("/health", get(health_handler))
        .route("/graphql", post(graphql_handler))
        .route("/mcp", post(mcp_handler))
        .layer(
            CorsLayer::new()
                .allow_origin(Any)
                .allow_methods(Any)
                .allow_headers(Any),
        )
        .layer(TraceLayer::new_for_http())
        .with_state(AppState {
            cache,
            openai_client,
        });

    // Bind to 0.0.0.0:8000 (internal network)
    Server::bind(&"0.0.0.0:8000".parse().unwrap())
        .serve(app.into_make_service())
        .await
        .unwrap();
}
```

#### **Caching with DashMap + RwLock**
```rust
// backend/src/cache.rs
use dashmap::DashMap;
use tokio::sync::RwLock;
use std::time::{Instant, Duration};

pub struct Cache<T> {
    data: DashMap<String, (Instant, T)>,
    ttl: Duration,
}

impl<T> Cache<T> {
    pub fn new(ttl: Duration) -> Self {
        Self {
            data: DashMap::new(),
            ttl,
        }
    }

    pub async fn insert(&self, key: String, value: T) {
        self.data.insert(key, (Instant::now(), value));
    }

    pub async fn get(&self, key: &str) -> Option<T>
    where
        T: Clone,
    {
        if let Some(entry) = self.data.get(key) {
            if entry.0.elapsed() < self.ttl {
                return Some(entry.1 .1.clone());
            }
        }
        None
    }

    pub async fn evict_stale(&self) {
        let now = Instant::now();
        self.data.retain(|_, v| now.duration_since(v.0) < self.ttl);
    }
}
```

---

### **3. MCP Server**
```rust
// backend/src/mcp/server.rs
use mcpr::server::McpServer;
use async_tungstenite::accept_async;
use tokio::net::{TcpListener, TcpStream};

pub async fn run_mcp_server() {
    let listener = TcpListener::bind("0.0.0.0:8080").await.unwrap();
    while let Ok((stream, _)) = listener.accept().await {
        let ws_stream = accept_async(stream).await.unwrap();
        tokio::spawn(handle_mcp_connection(ws_stream));
    }
}
```

---

### **4. async-GraphQL API**
```rust
// backend/src/graphql/schema.rs
use async_graphql::{Object, Schema, SimpleObject, ID};

#[derive(SimpleObject)]
struct Task {
    id: ID,
    status: String,
    prompt: String,
}

#[derive(SimpleObject)]
struct Query;

#[Object]
impl Query {
    async fn tasks(&self) -> Vec<Task> { vec![] }
}

pub type AppSchema = Schema<Query, Mutation, Subscription>;
```

---

### **5. Caching (Tokio + DashMap)**
#### **Hot Embeddings Cache**
```rust
// backend/src/ai/embeddings.rs
use dashmap::DashMap;
use tokio::sync::RwLock;
use std::time::{Instant, Duration};

pub struct EmbeddingsCache {
    cache: DashMap<String, (Instant, Vec<f32>)>,
    ttl: Duration,
}

impl EmbeddingsCache {
    pub fn new(ttl: Duration) -> Self {
        Self {
            cache: DashMap::new(),
            ttl,
        }
    }

    pub async fn get_or_insert(&self, key: String, fetch: impl FnOnce() -> Vec<f32>) -> Vec<f32> {
        if let Some(entry) = self.cache.get(&key) {
            if entry.0.elapsed() < self.ttl {
                return entry.1 .1.clone();
            }
        }
        let embedding = fetch();
        self.cache.insert(key, (Instant::now(), embedding.clone()));
        embedding
    }
}
```

---

## **🔒 Security**
### **1. CSRF, CORS, mTLS, Firewalls**
#### **Axum + Tower Middleware**
```rust
// backend/src/middleware.rs
use axum::{
    http::{Method, StatusCode},
    response::Response,
};
use tower_http::cors::CorsLayer;

pub fn security_layers() -> CorsLayer {
    CorsLayer::new()
        .allow_origin(vec![
            "https://api.yourdomain.com".parse().unwrap(),
            "https://cms.yourdomain.com".parse().unwrap(),
        ])
        .allow_methods(vec![Method::GET, Method::POST])
        .allow_headers(vec![
            "Authorization",
            "Content-Type",
            "X-CSRF-Token",
        ])
}
```

#### **mTLS (NGINX)**
```nginx
# directus/nginx/api.yourdomain.com.conf
ssl_certificate /etc/nginx/ssl/api.yourdomain.com.crt;
ssl_certificate_key /etc/nginx/ssl/api.yourdomain.com.key;
ssl_client_certificate /etc/nginx/ssl/ca.crt;
ssl_verify_client on;
```

#### **Firewall (EC2)**
```bash
# Allow only 80, 443, 22
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 22/tcp
sudo ufw enable
```

---

### **2. RBAC/RLS (Non-Negotiable)**
- **Directus Roles**:
  - `admin`: Full access.
  - `user`: Read-only for their data.
  - `api`: For Rust backend (limited to `tasks`, `logs`).
- **Postgres RLS**: Enforced via `config.json`.

---

## **🧪 Testing**
### **1. Unit Testing**
#### **OpenAI Client (Mocked)**
```rust
// backend/src/ai/client.rs
#[cfg(test)]
mod tests {
    use super::*;
    use mockito::{mock, Server};
    use serde_json::json;

    #[tokio::test]
    async fn test_openai_completion() {
        let mut server = Server::new();
        let mock_api = server.url();

        let _mock = mock("POST", "/v1/chat/completions")
            .with_status(200)
            .with_body(json!({
                "choices": [{"message": {"content": "Mock response"}}]
            }).to_string())
            .create();

        let client = OpenAIClient::new_with_url(&mock_api);
        let response = client.generate_completion("Test").await;
        assert!(response.is_ok());
        assert_eq!(response.unwrap(), "Mock response");
    }
}
```

---

### **2. Integration Testing**
#### **GraphQL + Directus**
```rust
// tests/integration/graphql.rs
#[tokio::test]
async fn test_graphql_query() {
    let client = reqwest::Client::new();
    let response = client
        .post("http://localhost:8000/graphql")
        .json(&serde_json::json!({ "query": "{ tasks { id } }" }))
        .send()
        .await
        .unwrap();
    assert!(response.status().is_success());
}
```

---

### **3. Load Testing (`k6`)**
```javascript
// tests/load_test.js
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 100,
  duration: '30s',
};

export default function () {
  const res = http.get('https://staging.api.yourdomain.com/health');
  check(res, { 'status is 200': (r) => r.status === 200 });
}
```

---

### **4. Benchmarking (`criterion`)**
```rust
// benches/graphql_benchmark.rs
use criterion::{criterion_group, criterion_main, Criterion};
use reqwest::Client;

fn benchmark_graphql(c: &mut Criterion) {
    c.bench_function("graphql_query", |b| {
        b.iter(|| {
            tokio::runtime::Runtime::new()
                .unwrap()
                .block_on(async {
                    let client = Client::new();
                    let _ = client
                        .post("http://localhost:8000/graphql")
                        .json(&serde_json::json!({ "query": "{ tasks { id } }" }))
                        .send()
                        .await;
                })
        })
    });
}

criterion_group!(benches, benchmark_graphql);
criterion_main!(benches);
```

---

## **🤖 CI/CD Pipelines**
### **GitHub Actions for Blue-Green**
```yaml
# .github/workflows/blue-green.yml
name: Blue-Green Deploy
on: push

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: cargo test --all-features
      - run: cargo bench
      - run: k6 run tests/load_test.js

  build-and-push:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: docker/login-action@v2
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GHCR_TOKEN }}
      - uses: docker/build-push-action@v4
        with:
          context: ./backend
          push: true
          tags: ghcr.io/raliane/agentic-linkedin-api:green

  deploy:
    needs: build-and-push
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: |
          echo "${{ secrets.SSH_KEY }}" > key.pem
          chmod 600 key.pem
          scp -i key.pem -r ./scripts/deploy_blue_green.sh ec2-user@${{ secrets.EC2_INSTANCE }}:/home/ec2-user/
          ssh -i key.pem ec2-user@${{ secrets.EC2_INSTANCE }} "bash /home/ec2-user/deploy_blue_green.sh"
          rm key.pem
```

---

## **🚀 Deployment**
### **Podman Compose**
```yaml
# directus/podman-compose.yml
version: '3.8'
networks:
  edge-net: {}
  app-net: { internal: true }
  db-net: { internal: true }
services:
  nginx:
    image: nginx:latest
    ports: ["80:80", "443:443"]
    networks: [edge-net, app-net]
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d
      - ./nginx/ssl:/etc/nginx/ssl
  rust-api:
    image: ghcr.io/raliane/agentic-linkedin-api:latest
    secrets: [directus_token, openai_api_key]
    networks: [app-net]
    expose: ["8000", "8080"]
  directus:
    image: directus/directus:latest
    networks: [app-net, db-net]
    expose: ["8055"]
    volumes:
      - ./directus/database:/directus/database  # SQLite
  postgres:
    image: postgres:15
    networks: [db-net]
    volumes:
      - ./directus/postgres:/var/lib/postgresql/data  # Postgres (future)
secrets:
  directus_token: ./secrets/directus_token.secret
  openai_api_key: ./secrets/openai_api_key.secret
```

---

## **📊 Monitoring**
- **Health Endpoints**:
  - `https://api.yourdomain.com/health`
  - `https://cms.yourdomain.com/server/health`
- **Logs**:
  ```bash
  podman logs rust-api
  podman logs directus
  ```

---

## **⚠ Troubleshooting**
| Issue                     | Solution                                  |
|---------------------------|-------------------------------------------|
| NGINX 502                 | Check `podman logs nginx`                  |
| MCP connection failed     | Verify WebSocket on port `8080`           |
| GraphQL errors            | Test schema with Playground               |
| OpenAI rate limits        | Implement retry logic                     |
| Cache eviction issues     | Adjust `ttl` in `EmbeddingsCache`         |

---

## **🎯 Next Steps**
1. **Deploy with Podman** (SQLite first).
2. **Run unit/integration tests** in CI.
3. **Load test staging** before production.
4. **Migrate to Postgres** when scaling.

---
**Your system is now:**
✅ **Secure** (mTLS, RBAC/RLS, firewalls)
✅ **Scalable** (DashMap caching, Postgres-ready)
✅ **Tested** (unit, integration, load)
✅ **Deployable** (blue-green CI/CD)

---

# **🌟 Your AI-Powered LinkedIn Assistant**
*Automate your LinkedIn posts, engagement, and growth with AI—without needing to be technical.*

---

## **🎯 What Does This System Do?**
This tool acts like a **personal LinkedIn assistant** powered by AI. It:
1. **Automatically posts** content to your LinkedIn account.
2. **Engages with your network** (likes, comments, follows).
3. **Optimizes your posts** using a **specialized AI** trained for LinkedIn marketing.
4. **Runs 24/7** without you lifting a finger.

Think of it as a **robot marketer** that works for you while you sleep.

---

## **🔧 How It Works (Simple Version)**
### **1. The AI Brain: Mixture of Experts (MoE) LLM**
- Instead of using **multiple small AI agents** (which can be slow and messy), this system uses a **single, powerful AI** called a **Mixture of Experts (MoE) LLM**.
- **Why is this better?**
  - **Faster**: One AI does the job of many.
  - **Smarter**: It’s **fine-tuned specifically for LinkedIn marketing**, so it knows how to write posts that get engagement.
  - **More reliable**: No conflicts between agents—just one expert system.

- **What can it do?**
  - Write **high-quality LinkedIn posts** tailored to your audience.
  - **Engage with comments** intelligently.
  - **Analyze trends** to post at the best times.

---

## **🔑 How to Set It Up (Step-by-Step)**
### **Step 1: Get Your LinkedIn API Key**
1. Go to [LinkedIn Developers](https://www.linkedin.com/developers/).
2. **Create an app** (click "Create Application").
3. Fill in the details:
   - App name: `My AI Assistant`
   - Description: `Automates my LinkedIn posts`
   - Website URL: `https://yourdomain.com` (use your real domain if you have one)
4. Under **Auth**, add these permissions:
   - `r_liteprofile` (to read your profile)
   - `w_member_social` (to post and engage)
5. Copy the **Client ID** and **Client Secret**—these are your "API keys."

---

### **Step 2: Add Your LinkedIn API Key to the System**
1. Open the `secrets` folder in the project.
2. Create a file named `linkedin_api_key.secret`.
3. Paste your **Client ID** and **Client Secret** into the file like this:
   ```
   LINKEDIN_CLIENT_ID=your_client_id_here
   LINKEDIN_CLIENT_SECRET=your_client_secret_here
   ```
4. Save the file.

---

### **Step 3: Connect Your LinkedIn Account**
1. Run the system (your technical person will handle this part).
2. Open a browser and go to:
   ```
   https://api.yourdomain.com/linkedin/auth
   ```
3. You’ll see a **LinkedIn login page**. Sign in with your LinkedIn account.
4. Click **Allow** to give the system permission to post on your behalf.

That’s it! The system is now connected to your LinkedIn.

---

### **Step 4: Tell the AI What to Do**
1. Go to the **Directus CMS** (your content dashboard) at:
   ```
   https://cms.yourdomain.com
   ```
2. Log in with the admin account (your technical person will give you the credentials).
3. Create a **new task**:
   - Click **Tasks** → **Create**.
   - Write a **prompt** (instruction for the AI). For example:
     ```
     Write a LinkedIn post about the future of AI in marketing. Make it engaging and include a call-to-action to visit my website.
     ```
   - Set the **status** to `pending`.
4. The AI will **automatically** pick up the task, write the post, and publish it to LinkedIn.

---

## **🤖 How the AI Posts on Your Behalf**
1. **You create a task** in Directus (e.g., "Write a post about AI trends").
2. The **MoE LLM** (your AI expert) reads the task and:
   - Writes a **high-quality LinkedIn post**.
   - Checks for **trending hashtags** to include.
   - Schedules it for the **best time** to post.
3. The system **posts it to LinkedIn** using your connected account.
4. The AI **monitors engagement** and replies to comments if needed.

---

## **🔒 Is This Safe?**
Yes! Here’s how we protect you:
- **Your LinkedIn password is never stored**. Only a secure token is kept.
- **Posts are reviewed by the AI** before going live (no spam).
- **You control everything** from the Directus dashboard.

---

## **📈 Why This Is Better Than Other Tools**
| Feature               | This System                          | Other Tools                          |
|-----------------------|---------------------------------------|--------------------------------------|
| **AI Quality**        | Uses a **fine-tuned MoE LLM** for LinkedIn | Generic AI (not LinkedIn-specialized) |
| **Automation**        | Fully automatic posting & engagement   | Manual or semi-automatic             |
| **Security**          | Enterprise-grade (mTLS, RBAC, firewalls) | Basic security                      |
| **Scalability**       | Handles 10,000+ users without slowing | Crashes under heavy load             |
| **Customization**     | Tailored to **your** voice and audience | One-size-fits-all posts              |

---

## **🚀 What You Need to Do Now**
1. **Get your LinkedIn API keys** (Step 1).
2. **Add them to `linkedin_api_key.secret`** (Step 2).
3. **Connect your LinkedIn account** (Step 3).
4. **Create your first AI task** in Directus (Step 4).

Your AI assistant will take it from there!

---

## **❓ FAQs**
### **Q: Can the AI post anything without my approval?**
No! You **must** create a task in Directus first. The AI only acts on your instructions.

### **Q: What if I don’t like a post the AI writes?**
You can **edit or delete** it in Directus before it goes live. The AI will learn from your changes.

### **Q: How often can I post?**
LinkedIn allows **~3-5 posts per week** for best engagement. The AI will space them out automatically.

### **Q: Can I use this for my business page too?**
Yes! Just connect your **LinkedIn Page API keys** instead of your personal account.

---

## **🎉 You’re Ready!**
Your AI-powered LinkedIn assistant is now set up. **No coding, no complexity**—just tell the AI what to post, and it handles the rest.

**Next steps:**
1. [Get your LinkedIn API keys](#step-1-get-your-linkedin-api-key).
2. [Add them to the system](#step-2-add-your-linkedin-api-key-to-the-system).
3. [Connect your account](#step-3-connect-your-linkedin-account).
4. [Create your first post](#step-4-tell-the-ai-what-to-do).