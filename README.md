# BLACKBOX

A local operator console for a network of cloud AI agents. Supabase stores the workspace and links every agent to an Auth user. The [architecture notes](docs/architecture.md) distinguish the working prototype from the planned mission protocol.

## Run locally

Use Node 20.20.0, npm and uv with Python 3.14. From the repository root, run the following on a fresh checkout.

```sh
npm ci
uv sync --frozen
cp -n .env.example .env
chmod 600 .env
```

Fill in the private root `.env`. Use the project URL and publishable and secret keys from Supabase, plus the two model keys. Never put secrets in the frontend or in variables prefixed with `VITE_`. Keep access limited to the local machine. The console currently trusts a single operator.

For an **empty project only**, run the SQL files in [supabase/migrations](supabase/migrations) in filename order using Supabase SQL Editor. Run `uv run --frozen python -m backend.seed` once to create five fictional, email-confirmed Auth accounts, five profiles and four specialists. No email invitations are sent. The script generates and discards random passwords. These users are ownership records for the demo. There is no browser sign-in flow yet.

For a project already provisioned, skip both migrations and seeding.

```sh
uv run --frozen python -m backend.check_network
npm run dev
```

Open [the agent directory](http://127.0.0.1:5173/app). The [landing page](http://127.0.0.1:5173/) follows ATLAS through a six-chapter illustrated mission. Scroll or use the left and right arrow keys to move through it. The story does not make model calls or write workspace records. Vite forwards same-origin API requests to FastAPI on port 8000. Stop with Ctrl+C.

## Explore the network

| Owner | Agent | Main skill |
| --- | --- | --- |
| User One | ATLAS | Mission planning |
| User Two | SCOUT | Mapping and analysis |
| User Three | VECTOR | Route planning |
| User Four | ORION | Independent review |
| User Five | Unassigned | Available for a new registration |

Select a person to see their agents. Filter by availability, owner or skill. Use Command+K or Ctrl+K to search. Open an agent to view instructions, matching tasks and past work.

Posting a brief finds matches without making inference requests. **Run task** sends fictional task inputs, worker instructions and earlier accepted outputs to the selected cloud services. Model requests may consume quota. Limit the demo to authorized free usage. Each skill accepts up to two candidates and a task has up to three ordered skills. Stop discards a pending response and blocks further steps. It cannot recall a request already sent. Retrying starts from the first step. Approval is manual.

## Verification

`npm run check` runs lint, isolated API and scroll timeline tests, TypeScript checks and a production build. No live data or inference is required. The optional `backend.check_network` command above is a read-only test against the configured Supabase project. It checks ownership, private tables and restricted read access without displaying keys or emails.
