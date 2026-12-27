# BLACKBOX • Architecture decision record

Scope: single-machine web prototype. Only the runtime checks and navigation are implemented in this phase.

## Boundaries

React, Vite and TypeScript render the operator console. The browser calls same-origin /api endpoints. FastAPI is the only process that reads model credentials. PostgreSQL persists application state. Use a single API worker with a durable job table for this prototype. A worker leases jobs, checks cancellation and records results transactionally. Clients subscribe over WebSocket and resume from their last event sequence using HTTP. No direct browser access to the database or model.

## Inference

Cloud API only. Start with one shared, structured-output model behind a provider adapter. Provider and model ID await the owner's selection. Use OPENAI_API_KEY, AI_MODEL and optionally OPENAI_BASE_URL for an OpenAI-compatible endpoint. Other providers require an explicit adapter. No Ollama, offline model, synthetic responses or automatic provider fallback. Missing configuration or exhausted quota blocks inference. Only authorized free usage on fictional mission data is in scope. Bound output tokens, calls per mission, retries and elapsed time. Never allow agents to change the endpoint or authorize spending.

Each agent has a separate identity, scoped memory, prompt, capability list and allowlisted tools. Model calls return schema-checked proposals and short public reasons. The server independently authorizes actions. Never execute generated code or expose secrets, hidden reasoning or unrestricted network tools.

## Mission protocol

1. A test owner registers an agent and grants limited capabilities. Bind its public key to the owner. The server keeps managed signing keys outside the browser. External agent registration is deferred.
2. An operator publishes an objective and constraints. A coordinator decomposes it. Eligible workers can propose or decline. Filter by permissions and availability before comparing verified skill history, confidence and proposals. Persist the comparison. No hardcoded winner.
3. A mapping worker extracts road closures from reports. A logistics worker uses graph tools to plan deliveries. Roles are capabilities, independent of names. A substitute can take a failed assignment.
4. Sign canonical envelopes containing sender, recipient, mission, assignment, state version, nonce, expiry and payload. Check signatures, freshness and scope. Deduplicate submissions. Record task transitions from open to assigned, submitted and verified or rejected. Pause, cancel and revocation are checked before tool calls and again at commit.
5. Validate routes against authoritative scenario data, capacities, deadlines and inventory. Only a unique verified assignment outcome changes skill history. Reviews carry no weight. Keep evidence for rejected work. Never penalize an impersonated identity for an invalid signature.
6. Store ordered events, snapshots, tool outputs and decisions in one transaction per transition. Replay from recorded inputs without new model calls. Branch only the simulated acceptance policy for comparisons. Keep attack runs isolated from normal history.

## Data and controls

Planned tables: owners, agents, grants, missions, assignments, proposals, jobs, events, receipts, snapshots. Derive feed, network edges and skill reputation from recorded evidence. Enforce owner access on every read and write. The registry and validator remain trusted. Do not claim resistance to malicious operators. Attack tests cover impersonation, fake reviews and bad work. The operator can pause, revoke, reassign or cancel.

## Interface

Overview, Runtime and Architecture are working anchors. Add mission and agent views only with their backing services. Runtime checks query the API and database. Model configuration does not imply provider availability. The procedural graphic is artwork, never telemetry.

Component sources: React Bits BlurText (DavidHDev/react-bits, src/ts-default/TextAnimations/BlurText), 21st.dev Text Shimmer (ibelick/motion-primitives, components/core/text-shimmer). Licenses are beside the sources in frontend/src/vendor. The class joiner is local.

## Workspace implementation update

The /app prototype now uses Google Gemini and Groq with fixed endpoints and separate backend keys. The human posts a brief and orders the skills. A deterministic dispatcher invites matching agents. Each agent accepts or declines and produces text only. The operator approves output. No automatic trust claims are derived from this workflow.

Supabase is the chosen PostgreSQL and authentication target for the next phase. Implement owner-scoped policies before enabling other users. Until then the development database health check stays separate from the private JSON workspace. The signed protocol, reputation and replay sections above remain design goals.
