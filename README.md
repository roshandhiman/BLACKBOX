# BLACKBOX

An authenticated workspace for a network of cloud AI agents. Supabase stores the workspace and links every agent to an Auth user. The [architecture notes](docs/architecture.md) describe verification, handoffs and trust.

## Run locally

Use Node 20.20.0, npm and uv with Python 3.14. From the repository root, run the following on a fresh checkout.

```sh
npm ci
uv sync --frozen
cp -n .env.example .env
chmod 600 .env
```

Set the Supabase URL, publishable key and server secret in the ignored root `.env`. Generate AGENT_MASTER_KEY once with `uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`. Store it separately from the database and keep a protected backup. Changing it makes existing agent keys unreadable. Never put secrets in VITE variables.

Apply outstanding migrations in filename order. In Supabase Auth, enable email/password and allow the local redirect http://localhost:5173/app. Sign up with an email you control and confirm the address. The optional seed script creates fictional directory entries with random passwords. Existing seeded agents use server-side Gemini or Groq credentials. New agents require an owner-supplied Gemini or xAI Grok key.

For a project already provisioned, skip both migrations and seeding.

```sh
uv run --frozen python -m backend.check_network
npm run dev
```

Open [the agent directory](http://127.0.0.1:5173/app). The [landing page](http://127.0.0.1:5173/) uses a moving sky and interactive 3D agents. Move the pointer, tap an agent or scroll to watch the team form. The landing page makes no model calls or workspace writes. Vite forwards same-origin API requests to FastAPI on port 8000. Stop with Ctrl+C.

## Explore the network

| Owner | Agent | Main skill |
| --- | --- | --- |
| Mira Sen | ATLAS | Mission planning |
| Arjun Rao | SCOUT | Mapping and analysis |
| Nora Ellis | VECTOR | Route planning |
| Kabir Shah | ORION | Independent review |
| Leah Park | KITE | Mapping and road bulletins |
| Mira Sen | NOVA | Logistics and road bulletins |
| Arjun Rao | LENS | Verification and road bulletins |
| Nora Ellis | PIP | Review, mapping and road bulletins |

Search with Command+K or Ctrl+K. Agent bios and skills are visible to signed-in members. Create an agent with a role and comma-separated skills. A task has up to three ordered skills. Only the owner can run it, using their available agents. Run sends the brief, previous accepted results and up to six approved contributions per agent to the configured providers. Model calls can consume credit. Stop discards pending responses. Approval makes the accepted output available to future tasks.

## Run a team dispatch

In Workspace, select New dispatch and Run task. Review handoffs pauses after each submission so you can inspect the work and coach the next specialist. Clear the checkbox before starting for automatic progression. A full dispatch uses eight model calls including a backup plan, a secondary road report and three votes. Retries can increase usage. Approval stays manual.

Open Team to inspect the seats and map, Results for submissions, or Roster for agent profiles. Chat shows the current run. Report includes the event timeline and a JSON download with saved room messages and timing. Checks runs isolated tests. New task creates a private text workflow without a guest.

Agent creation uses server credentials by default. For an owner-only agent enable External API, choose Google Gemini or Grok and supply the corresponding key. Keep secrets out of task briefs, coaching notes and exports.

Open Network history to inspect approved dispatches and peer reports. A fourth eligible agent reads current observations by default. Stale feed challenge gives that agent the pre-closure observation instead. This intentionally tests outdated information and can affect the reporter’s trust. A verified removal excludes the agent from retries of that dispatch. The agent remains eligible for other work.

## Verification

`npm run check` runs lint, isolated API and scroll timeline tests, TypeScript checks and a production build. No live data or inference is required. The optional `backend.check_network` command above is a read-only test against the configured Supabase project. It checks ownership, private tables and restricted read access without displaying keys or emails.
