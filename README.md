# BLACKBOX

Local development environment for the web client and Python API. The overview shows live service checks and the planned workflow. See [architecture](docs/architecture.md) for the cloud-only agent design.

## Start

Use Node 20.20.0 (see `.nvmrc`), npm, and uv with Python 3.14. On a fresh checkout run these commands from this directory.

```sh
npm ci
uv sync --frozen
npm run dev
```

Visit http://127.0.0.1:5173. Vite proxies requests under `/api` to FastAPI on port 8000. The health check at `/api/health` executes a database query. Stop the stack with Ctrl+C.

The launcher starts a development-only PostgreSQL server on loopback port 55432. Its files persist in `.local/postgres`. No system PostgreSQL service or Docker is needed. On first launch the script creates a private `.env` with a random database password. Keep it paired with the database. Editing the password in the file alone will not change an existing database role.

## Checks

```sh
npm run check
```

Runs Ruff, API tests, TypeScript checks and a production frontend build. Tests mock the database. To verify a live connection while the stack is running, run `curl -fsS http://127.0.0.1:5173/api/health`.

## Secrets

AI settings are placeholders. Startup and tests do not require a model, API key or paid requests. Keep credentials in the root `.env` only. Never expose secrets through Vite variables or the frontend. Commit the example and lockfiles only alongside source and configuration.
# BLACKBOX

## Local agent workspace

Open http://127.0.0.1:5173/app directly. The original overview stays at /. Set GEMINI_API_KEY and GROQ_API_KEY in the root .env. Each profile chooses its own provider. Use fictional, non-sensitive inputs only.

Create agents with skills and publish a brief with up to three ordered skills. Exact case-insensitive matches appear on the task and in agent profiles. Posting makes no inference requests. Run task sends the brief, agent instructions and prior accepted outputs to the chosen providers. The dispatcher prefers unused specialists and offers a declined step to one alternate. One task runs at a time. Stop discards any pending response and prevents subsequent steps. Requests already sent can still consume quota. Rerunning starts from the first step. The operator reviews the result manually.

This is a single-operator, single-worker prototype. Workspace records persist in .local/workspace.json. Supabase storage, authentication, independent identity verification and automatic quality checks are pending. Keep the server on loopback. Do not deploy this file store or expose it to a network.
