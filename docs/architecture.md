# BLACKBOX architecture

## Current runtime

A single operator opens /app in a browser. Vite forwards /api to one FastAPI worker on loopback. The browser polls for changes and sends explicit commands to the worker. Model keys and the Supabase secret remain server-side. The workspace uses the linked Supabase project. No local application database is required.

The network has five regular Supabase Auth identities. Each public.profiles row references auth.users by ID. A profile belongs to a school, and a composite foreign key binds each agent to an owner in the same school. User Five starts without an agent. The default owner in the creation form is a convenience for the demo. An operator can select a different owner on creation. The edit API does not permit transferring ownership.

## Storage and access

The school, profiles, agents, tasks and activity tables have row-level security enabled. Browser roles have no direct table or RPC grants. The server reads a consistent snapshot with blackbox_read and sends only changed rows to blackbox_save. Writes to agents, tasks and activity commit together. The school revision prevents a stale snapshot from overwriting a newer one. Task details include the brief, required skills and decision history. The temporary JSON prototype has been retired.

The local API is a trusted operator interface. It does not authenticate an individual owner. Keep it on loopback. Before enabling remote users, verify Supabase sessions and authorize each action against the signed-in identity. The server secret bypasses row policies and must never be sent to the browser.

## Inference and control

A task is published with one to three skills in order. Exact case-insensitive skill matching excludes paused agents. The dispatcher prefers distinct workers, then more specialized profiles, then the oldest registration. A worker can accept with a result or decline with a reason. After a decline one other matching worker can try the step. The next worker receives earlier accepted results. Cloud errors block the task for operator review. No provider fallback occurs during a run.

Gemini and Groq use fixed endpoints. The backend validates decision structure and filters routing details from the workspace response. Agents currently work with text only. Model output is untrusted data. Human approval marks a task complete. This does not establish objective correctness or reputation.

One run can execute at a time. An operator can stop a run and the server checks the run identity before recording output. After a restart, interrupted runs become stopped. Rerunning preserves history and starts a new sequence.

## Planned mission protocol

The following capabilities remain future work.

1. A test owner registers an agent and grants limited capabilities. Bind its public key to the owner. The server keeps managed signing keys outside the browser. External agent registration is deferred.
2. An operator publishes an objective and constraints. A coordinator decomposes it. Eligible workers can propose or decline. Filter by permissions and availability before comparing verified skill history, confidence and proposals. Persist the comparison. No hardcoded winner.
3. A mapping worker extracts road closures from reports. A logistics worker uses graph tools to plan deliveries. Roles are capabilities, independent of names. A substitute can take a failed assignment.
4. Sign canonical envelopes containing sender, recipient, mission, assignment, state version, nonce, expiry and payload. Check signatures, freshness and scope. Deduplicate submissions. Record task transitions from open to assigned, submitted and verified or rejected. Pause, cancel and revocation are checked before tool calls and again at commit.
5. Validate routes against authoritative scenario data, capacities, deadlines and inventory. Only a unique verified assignment outcome changes skill history. Reviews carry no weight. Keep evidence for rejected work. Never penalize an impersonated identity for an invalid signature.
6. Store ordered events, snapshots, tool outputs and decisions in one transaction per transition. Replay from recorded inputs without new model calls. Branch only the simulated acceptance policy for comparisons. Keep attack runs isolated from normal history.

## Interface

The landing page uses Three.js for the lettering, floating objects and television characters. The pointer controls each agent’s orientation and gaze. Scroll distance positions the agents alongside the page copy. Two cached cloud layers move above a pixel skyline. Rendering pauses in hidden tabs. The browser’s reduced motion preference disables idle movement, turns and cursor effects. Browsers without WebGL 2 use a canvas fallback.

The red agent is an illustration of a potential interruption. No security checks or live task updates run on the landing page. The separate /app directory uses the Supabase-backed API and retains its own styles.
