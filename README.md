# ShopAssist

ShopAssist is an AI-assisted shopping conversation app. The React frontend sends customer messages to the existing FastAPI service, which routes each request to catalog lookup, shopping reasoning, a greeting/refusal response, or policy retrieval. ShopAssist returns conversational text; it does not currently expose structured product cards or checkout actions.

> **Status:** Frontend/API integration is implemented. The frontend production build and API-layer tests pass. End-to-end behavior against the real LLM, PostgreSQL, Redis, and Chroma services has not been verified in this checkout; see [Testing](#19-testing) and [Known limitations](#20-known-limitations).

## 1. Product overview

ShopAssist helps customers explore shopping options, compare choices, ask store-policy questions, and search the current catalog through a conversational interface. The interface is designed around text responses and optional policy-source labels returned by the backend.

## 2. Product features

- Responsive welcome screen, conversation view, and suggested prompts.
- Safe Markdown rendering for assistant replies (including tables, headings, and emphasis); policy source labels appear only when the API provides them.
- Product catalog lookup routed through PostgreSQL. Catalog output is formatted text, not structured products.
- Request loading, timeout, network, server, malformed-response, and empty-response handling, with retry that preserves the failed message.
- Tab-scoped session continuity through the backend-issued `session_id`.
- A New conversation action that discards the local conversation and session ID.
- No fabricated replies, product data, ratings, images, or purchase actions.

## 3. Screenshots

No application screenshots are checked into this repository. A browser/screenshot tool was not available during this implementation, so screenshots are not included rather than presenting unverified captures.

## 4. Technology stack

| Area | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, `react-markdown`, `remark-gfm`, native CSS and `fetch` |
| Backend | FastAPI, Python, Pydantic v2, Uvicorn |
| LLM client/model | OpenAI-compatible async client targeting Groq; `llama-3.1-8b-instant` |
| Catalog | PostgreSQL, `psycopg2`, parameterized SQL |
| Conversation history | Redis async client |
| Policy retrieval | Sentence Transformers (`BAAI/bge-small-en-v1.5`) and Chroma |

The frontend uses no component library or state-management package. React Markdown and its GFM plugin render assistant text safely; raw HTML and remote Markdown images are not rendered. The UI/runtime dependencies are React, React DOM, `react-markdown`, and `remark-gfm`; Vite, TypeScript, and React type definitions are development dependencies.

## 5. System architecture

```mermaid
flowchart TD
  U[Customer] --> FE[React + TypeScript frontend]
  FE -->|POST /chat: message, optional session_id| API[FastAPI]
  FE -.->|Vite dev proxy: relative /chat and JSON /| API
  API -->|read and append turns, best effort| REDIS[(Redis session history)]
  API --> IC[Intent classifier<br/>llama-3.1-8b-instant via Groq]
  IC --> ROUTER[Routing layer]
  ROUTER -->|greetings| GREET[Predefined greeting]
  ROUTER -->|irrelevant| REFUSE[Shopping-scope refusal]
  ROUTER -->|database_query| DBQ[Parameterized catalog query]
  DBQ --> PG[(PostgreSQL products)]
  ROUTER -->|main_llm| LLM[Shopping reasoning via Groq]
  ROUTER -->|policy_query| EMBED[Sentence Transformer embedding]
  EMBED --> CHROMA[(Chroma policy collection)]
  CHROMA --> POLICY[Grounded policy answer via Groq]
  GREET --> RESP[Text response + session_id]
  REFUSE --> RESP
  DBQ --> RESP
  LLM --> RESP
  POLICY --> RESP
  RESP --> FE
```

The FastAPI `GET /` route is a liveness response only; it does not verify that the database, LLM, Redis, or policy index is ready. The local Vite proxy sends `/chat` and JSON requests to `/` to `http://127.0.0.1:8000`. It bypasses HTML document requests at `/` so Vite can serve the frontend at the root URL.

## 6. Frontend architecture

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
        ├── chat-api.ts
        └── chat-api.test.mjs
```

`App.tsx` owns conversation UI state and the request lifecycle. `lib/chat-api.ts` centralizes relative API paths, payload validation, status/error mapping, timeout, cancellation, and the health response check. Assistant response strings are rendered as Markdown with `react-markdown` and `remark-gfm` (including tables); raw HTML and images are not enabled, and text is never interpreted as product data.

The session ID is stored in `sessionStorage`, so it is scoped to a browser tab. The transcript is not persisted by the frontend. Starting a new conversation clears both local messages and the stored ID. A session ID is not an authentication credential.

## 7. Backend architecture

- `main.py` exposes `GET /` and `POST /chat` and coordinates the request lifecycle.
- `classifier.py` classifies user intent with a Groq-compatible chat completion. A classifier failure falls back to low-confidence `main_llm` routing.
- `router.py` executes the route and formats the response.
- `query_builder.py` builds parameterized catalog SQL; `db.py` provides PostgreSQL connections.
- `session_store.py` reads and writes Redis history on a best-effort basis.
- `rag/` contains policy chunking, embedding, Chroma storage, retrieval, and grounded response code.

The backend is unchanged by the frontend integration.

## 8. Four-way intent routing (and the implemented policy route)

The project README originally described four intent classes: `greetings`, `database_query`, `main_llm`, and `irrelevant`. Current source code additionally recognizes `policy_query`, so the implementation has five route labels:

1. **Greetings:** predefined response; no completion text is generated for the reply.
2. **Database query:** catalog query routed to PostgreSQL and formatted as plain text.
3. **Main LLM:** shopping advice, comparisons, or other reasoning handled by the model.
4. **Irrelevant:** polite refusal for requests outside the shopping scope.
5. **Policy query:** Chroma retrieval followed by an answer grounded in retrieved policy content; the API may return `sources`.

Low-confidence classifications (except `main_llm`) are routed to the main reasoning path. This is backend behavior; the UI does not expose intent labels.

## 9. PostgreSQL integration

The database route queries the `products` table using parameterized values. Sort columns are selected from a fixed allowlist, and query limits are bounded in `query_builder.py`. The reply is serialized into text lines; the frontend deliberately does not turn those lines into product cards.

PostgreSQL is provisioned separately from `docker-compose.yaml`. Create the non-destructive catalog schema with `python -m scripts.init_db` before using `ingest_data.py`; the initializer uses `CREATE TABLE/INDEX IF NOT EXISTS`, preserves existing rows, and checks that an existing `products` table has all columns required by queries. It does not attempt to auto-migrate an incompatible existing table. `ingest_data.py` loads rows from `data/ecommerce_dataset.csv`.

## 10. Redis session management

The backend stores user/assistant turns under a session-specific key in Redis. History expires after 30 minutes of inactivity and is trimmed to ten exchanges. Redis read/write failures are caught and degrade history behavior rather than failing the chat request. The Redis URL is currently hard-coded to `redis://localhost:6379`; there is no Redis URL environment variable in the current code.

The browser sends the returned session ID on subsequent requests in the same tab. It is a continuity token only: there are no accounts or authentication. Clearing a conversation in the UI clears the browser’s stored ID; it does not delete an already-stored Redis key immediately.

## 11. Chroma policy retrieval

Policy questions are embedded with `BAAI/bge-small-en-v1.5`, retrieve up to three chunks from Chroma, then call the LLM with policy context. The response includes source labels when chunks were found. The model is instructed to answer from the retrieved context and state when policy content is insufficient. An illustrative Shipping Policy draft is stored at `data/drafts/ShopSphere-Shipping-Policy-DRAFT.md`. It is not approved and is outside the current loader folder, so it is not part of the live Chroma corpus. Do not publish or ingest it until the business/legal owner approves its terms.

`config.py` defaults are `POLICY_FOLDER=data`, `CHROMA_DB_PATH=chroma_db`, and `CHROMA_COLLECTION_NAME=shop_policies`. These match the checked-in policy Markdown directory and the existing Chroma collection, which contains 191 chunks matching the 11 current source files. `data/drafts/` is intentionally outside the loader’s non-recursive source folder, so draft documents are not ingested. Ingestion and runtime use the same configured path and collection.

## 12. API documentation

The FastAPI application provides interactive OpenAPI documentation at `http://127.0.0.1:8000/docs` when the backend is running.

### `GET /`

Returns a basic liveness response such as:

```json
{"status":"online","message":"ShopAssist Backend is running"}
```

### `POST /chat`

Request body:

```json
{"message":"Show me a laptop for travel","session_id":null}
```

`message` is required. `session_id` may be omitted or null for a new session. Successful response shape:

```json
{"response":"Response text (which may contain Markdown)","session_id":"server-issued-id","sources":["optional policy source label"]}
```

`sources` is optional and currently associated with policy replies. Product query results are in `response` as text. The frontend requires a non-empty string `response` and a non-empty string `session_id`; malformed or missing values are treated as failed requests. The API does not define a custom error schema for the frontend. FastAPI validation errors use the framework defaults; chat processing can return HTTP 500 or 502 depending on the failing backend route.

There is no CORS middleware in the backend. Local development uses Vite proxying instead of permissive CORS. Production must use a same-origin reverse proxy or deliberately configure restricted CORS for the deployed frontend origin.

## 13. Frontend installation

Requires Node.js `^20.19.0` or `>=22.12.0` and npm. From the repository root:

```sh
cd frontend
npm ci
npm run dev
```

The dev server listens on `0.0.0.0:5173` and proxies API traffic to `127.0.0.1:8000`. Keep this running in its own terminal. Create a production build with `npm run build`; serve the generated `frontend/dist/` using a production web server configured with the API routing described above.

## 14. Backend installation

Requires Python 3.10+, PostgreSQL, a Groq API key, and Redis for session history (Redis is best-effort). The policy index and embedding model are additionally needed for policy-question handling.

From the repository root, create a virtual environment and install the listed requirements:

```sh
python -m venv .venv
# activate the environment using the OS-specific instructions below
python -m pip install -r requirements.txt
```

Start the Redis container with `docker compose up -d redis`. PostgreSQL must be provisioned separately; the supplied compose file does not start PostgreSQL or create its schema.

## 15. Environment configuration

Create a root `.env` file. The names below are the variables read by the current source; do not put these secrets in frontend configuration:

```env
OPENAI_API_KEY=your_groq_api_key
PG_USER=your_postgres_user
PG_PASSWORD=your_postgres_password
PG_DB=your_database_name
PG_HOST=localhost
PG_PORT=5432
```

`OPENAI_API_KEY` is the environment variable name expected by `config.py`, which uses it with the Groq-compatible endpoint. `PG_USER`, `PG_PASSWORD`, and `PG_DB` are required by `db.py`; `PG_HOST` defaults to `localhost` and `PG_PORT` defaults to `5432`.

Optional policy settings (actual defaults are shown):

```env
POLICY_FOLDER=data
CHROMA_DB_PATH=chroma_db
CHROMA_COLLECTION_NAME=shop_policies
```

The default `POLICY_FOLDER=data` matches the checked-in policy sources. Redis host/port are not configurable through environment variables in the current implementation. There is no frontend API secret or frontend `.env` setting.

## 16. Windows PowerShell setup

From the repository root:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Create `.env` manually with the variables in [Environment configuration](#15-environment-configuration). Start Redis in Docker Desktop with `docker compose up -d redis`. In one PowerShell window run `uvicorn main:app --reload --host 0.0.0.0 --port 8000`; in another run `cd frontend`, `npm ci`, and `npm run dev`. Never commit `.env`.

## 17. macOS/Linux setup

From the repository root:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

Create `.env` manually with the values in [Environment configuration](#15-environment-configuration), provision PostgreSQL and the `products` table, and start Redis with `docker compose up -d redis`. In one terminal run `uvicorn main:app --reload --host 0.0.0.0 --port 8000`; in another run:

```sh
cd frontend
npm ci
npm run dev
```

## 18. Running the complete application

1. Provision PostgreSQL and its expected `products` table; configure the root `.env`.
2. Start Redis (`docker compose up -d redis`) if session history is desired.
3. If policy responses are needed, run `python -m scripts.ingest_policies` from the repository root. The default source folder is `data`; the unapproved shipping-policy draft in `data/drafts/` is intentionally excluded. The sentence-transformer model may need to be downloaded on first use.
4. Start the API from the repository root: `uvicorn main:app --reload --host 0.0.0.0 --port 8000`.
5. Start the Vite frontend in a second terminal using the commands in [Frontend installation](#13-frontend-installation).
6. Open the Vite URL shown in the terminal (normally `http://localhost:5173`). API calls use the development proxy; the backend’s Swagger UI is at `http://127.0.0.1:8000/docs`.

The backend requires `OPENAI_API_KEY` at startup. PostgreSQL credentials are validated when a catalog query opens a connection, so missing database settings fail that request with an actionable server log rather than preventing unrelated routes from starting. The schema initializer does not remove or overwrite catalog data.

## 19. Testing

### Frontend

```sh
cd frontend
npm test
npm run typecheck
npm run build
```

The frontend tests use Node’s built-in test runner. API-service tests mock `fetch` and cover request/session payloads, optional sources, HTTP failures, malformed responses, network errors, timeout handling, and health-response validation. Markdown-rendering tests verify semantic headings, emphasis, GFM tables, and that raw HTML and remote images are not rendered. They do not simulate successful real-backend behavior. There is no configured ESLint/lint script; no linter dependency has been added.

### Backend

From the repository root with backend dependencies installed:

```sh
python -m pytest
```

Unit tests cover RAG chunking, embeddings, ingestion, retrieval, and vector storage, plus catalog filter validation/SQL construction, lazy PostgreSQL connection settings, and non-destructive schema initialization. They do not connect to a live PostgreSQL instance or test the chat route end to end.

### Verification status for this checkout

- Frontend typecheck, production build, and API unit tests: **run and passing**.
- Vite HTML-root routing and JSON health-proxy path: **smoke-checked**; the health request returned the expected unavailable-proxy failure because no backend was running.
- Live tests for greetings, recommendations, database lookup, policy retrieval, irrelevant requests, Redis outage behavior, multi-turn session behavior, retry in a browser, and mobile keyboard interaction: **not run**. Backend packages and `.env` credentials are absent; FastAPI, Redis, and PostgreSQL are not running.
- Visual inspection at the six requested viewport sizes and browser/screen-reader testing: **not available in this environment**. Responsive CSS breakpoints exist, but this is not a substitute for browser QA.

## 20. Known limitations

- The current backend was unavailable for end-to-end tests; model, database, Redis, and Chroma service behavior is not re-certified by this frontend work.
- The UI does not persist the message transcript. After a page reload, the tab may retain its `session_id` but no local transcript is restored.
- A new conversation clears the client session ID but does not explicitly delete the old Redis key; it expires naturally.
- Catalog output is unstructured text: no product images, typed attributes, client-side filters, cart, or purchase flow.
- Redis uses a hard-coded localhost URL. Production Redis configuration would require a backend change.
- No authentication, user identity, or authorization exists.
- No backend CORS policy or production reverse-proxy configuration is present.
- The illustrative shipping-policy draft is not approved and is deliberately excluded from the live policy ingestion directory until review.
- `GET /` is liveness only and does not prove dependencies are healthy.
- No ESLint configuration, screenshots, or browser automation are included.

## 21. Implementation status

| Capability | Status |
|---|---|
| FastAPI health and chat endpoints | Implemented in backend; not live-tested in this environment |
| Intent routing and Groq calls | Implemented; live model calls not verified |
| PostgreSQL catalog query | Implemented; depends on provisioned schema and credentials |
| Redis history | Implemented, best-effort, 30-minute TTL |
| Chroma policy retrieval | Implemented; requires populated index/model |
| React responsive chat UI | Implemented; browser viewport QA remains outstanding |
| API request validation/errors/retry | Implemented and API-layer unit-tested with mocked fetch |
| Session ID continuity | Implemented in tab session storage; real multi-turn backend behavior not verified |
| Structured product commerce | Not implemented |
| Authentication, caching, rate limiting | Not implemented |
| Production deployment routing/CORS | Decision/configuration remains deployment-specific |

## 22. Future roadmap

- Run full browser-based responsive, keyboard, and screen-reader QA.
- Execute end-to-end API tests against configured Groq, PostgreSQL, Redis, and Chroma services.
- Decide and implement production same-origin routing or restricted CORS.
- Add backend schema/migration and deployment configuration as a separate scoped change.
- Consider structured product responses, authentication, caching, and rate limiting only when requirements and backend support are defined.
