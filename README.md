# ShopAssist 

ShopAssist is an AI-powered assistant designed for e-commerce platforms to help users discover products, compare specifications, and navigate shopping decisions.

This repository contains the ShopAssist **FastAPI backend** and a **React + TypeScript frontend** for a shopping conversation experience. Chat requests use the existing `POST /chat` API; the development proxy also exposes the `GET /` health endpoint. The backend remains the source of truth.

---

##  The Architecture (Current Phase)

To save on API token usage and keep response times fast, incoming messages don't just blindly hit a heavy language model. Instead, the backend classifies requests with `llama-3.1-8b-instant` and routes greetings, catalog queries, policy questions, shopping reasoning, and irrelevant requests to their respective handlers:

```text
               [ User Input ]
                     │
                     ▼
          ┌─────────────────────┐
          │  Intent Classifier  │
          └─────────────────────┘
                     │
     ┌──────────────┬──────────────┬──────────────┬─────────────┐
     ▼              ▼              ▼              ▼             ▼
[greetings] [database_query] [policy_query] [main_llm] [irrelevant]
     │             │              │             │             │
  (Static)    (PostgreSQL)   (Chroma + LLM) (Reasoning)   (Refusal)
```

1. **Greetings:** Basic hellos receive predefined responses.
2. **Database Query:** Catalog lookups are routed to PostgreSQL and returned as plain text; results are not a structured product API.
3. **Policy Query:** Policy requests use Chroma retrieval and a grounded LLM response; source labels may be included.
4. **Main LLM:** Complex shopping requests (comparisons, recommendations, advice) go to the reasoning model.
5. **Irrelevant:** Out-of-domain requests receive a polite shopping-scope refusal.

---

##  Project Roadmap

- [x] **Phase 1 & 2:** Initial FastAPI setup, Groq API integration, and basic e-commerce system persona.
- [x] **Phase 3:** Intent routing with strict JSON output validation (including the separate policy-query route).
- [x] **Phase 4 (current basic implementation):** PostgreSQL product queries for `database_query` routes.
- [ ] **Phase 5 (remaining):** Caching and rate-limiting. Redis-backed session history is implemented.
- [x] **Phase 6:** React + TypeScript + Vite interface and responsive conversational UI.
- [x] **Phase 7:** Frontend `/chat` integration, request/error handling, policy sources, and session continuity.

---

## Tech Stack

- **Backend framework:** FastAPI (Python)
- **LLM engine:** Groq-compatible OpenAI Async Client (`llama-3.1-8b-instant`)
- **Backend validation:** Pydantic v2
- **Frontend:** React, TypeScript, Vite, and native CSS

## Frontend application and API integration

The `frontend/` directory contains the responsive ShopAssist welcome screen and conversation workspace. It sends messages to the existing FastAPI `POST /chat` endpoint using native `fetch`; successful response text is displayed as text and optional `sources` are shown only when supplied. Plain-text catalog results are not parsed into product cards.

During Vite development, `/chat` and JSON requests to `/` are proxied to `http://127.0.0.1:8000`. The `/` proxy bypasses requests that accept `text/html` so Vite can serve the frontend at its root while JSON health checks reach FastAPI. The browser uses only relative paths; no backend credentials are exposed. Production deployments must route the frontend and backend through a same-origin reverse proxy, or configure restricted CORS on the backend; production routing is not selected here.

The backend-issued `session_id` is stored in `sessionStorage` for this browser tab and sent with later messages. New conversation clears it. It is a conversation identifier, **not authentication**. Backend session history expires after 30 minutes of inactivity; the frontend does not persist the conversation transcript.

```text
frontend/
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
└── src/
    ├── App.tsx
    ├── main.tsx
    ├── styles.css
    ├── vite-env.d.ts
    └── lib/
        └── chat-api.ts
```

### Run the frontend

Requires Node.js and npm. Generated dependencies and build output (`frontend/node_modules/`, `frontend/dist/`) are excluded from Git. From the repository root:

```bash
cd frontend
npm install
npm run dev
```

Create a production build with:

```bash
cd frontend
npm run build
```

The Vite development server listens on `0.0.0.0` and proxies to FastAPI on port `8000`. Start the backend in a separate terminal after configuring its required environment and services (below); then run the frontend as shown above. API integration is implemented, but live end-to-end verification requires those backend dependencies and credentials.

---

##  Local Setup Guide

### 1. Prerequisites

Make sure you have:

- Python 3.10+ installed
- Git available on your machine
- A local PostgreSQL database configured with the product table for product lookups
- A local Redis instance on `localhost:6379` for conversation history (history access is best-effort if Redis is unavailable)

### 2. Clone and Create a Virtual Environment

```bash
git clone https://github.com/RounakChoudhary/ShopAssist.git
cd ShopAssist

python -m venv venv

# On Windows
venv\Scripts\activate

# On macOS/Linux
source venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure Environment Variables

Create a `.env` file in the project root. The backend requires `OPENAI_API_KEY` (used with the Groq-compatible API endpoint) and PostgreSQL credentials when the database module initializes:

```env
OPENAI_API_KEY=your_groq_api_key_here
PG_USER=your_postgres_user
PG_PASSWORD=your_postgres_password
PG_DB=your_database_name
PG_HOST=localhost
PG_PORT=5432
```

The actual defaults in `config.py` are `POLICY_FOLDER=data/policies`, `CHROMA_DB_PATH=chroma_data`, and `CHROMA_COLLECTION_NAME=shopassist_policies`. The tracked policy Markdown files are under `data/`, so set `POLICY_FOLDER=data` when ingesting those files. If overriding these values, use the exact config names above.

### 5. Build the Local Policy Index

Before using the chat flow, ingest the policy documents into the local Chroma vector store:

```bash
python -m scripts.ingest_policies
```

This step reads the Markdown policy files from the `data/` folder and creates or refreshes the local vector database under `chroma_db/`.

### 6. Run the Backend

Start the FastAPI application:

```bash
uvicorn main:app --reload
```

Open your browser to:

```text
http://127.0.0.1:8000/docs
```

You can test the API through the Swagger UI, including the `GET /` health check and the `POST /chat` endpoint.

### 7. Optional Verification

You can also run a sample retrieval check against the ingested policy index:

```bash
python -m scripts.query_policies
```