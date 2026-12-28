import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useRef,
  type FormEvent,
} from "react";
import {
  ArrowUpRight,
  Check,
  FileText,
  Globe,
  Lock,
  Paperclip,
  Plus,
  ShieldAlert,
  UsersRound,
} from "lucide-react";
import type { Task, Message } from "./types";
import type { Ranked } from "./Studio";
import { status } from "./Guide";
import { Timer } from "./Room";
import { voteText } from "./Conversation";
import { Characters } from "./Characters";
import "./projects.css";

const Report = lazy(() => import("./Report"));

export type Job = Task & {
  visibility: "private" | "public";
  lead: string;
  max_agents: number;
  offer_limit: number;
  requests: string[];
  volunteers?: string[];
  files: string[];
  notes: string;
  search: boolean;
  exercise: boolean;
  choices?: { id: string; name: string; skills: string[]; trust: number }[];
  members?: string[];
  removed?: string[];
  phase?: string;
  final?: string;
  messages?: Message[];
  reports?: {
    agent: string;
    votes: Record<string, string>;
    action: string;
    exercise: boolean;
  }[];
  sources?: {
    text: string;
    links: { url: string; title: string }[];
    suggestions: string;
  };
};
type Send = (path: string, body: unknown) => Promise<void>;
type Shared = { agents: Ranked[]; show: (id: string) => void };
export type WorkRecord = {
  agent: string;
  title: string;
  role: string;
  at: string;
};
export function MyTeam({
  agents,
  show,
  work,
  name,
  add,
}: { work: WorkRecord[]; name: string; add: () => void } & Shared) {
  return (
    <section className="myTeam surface">
      <header>
        <div>
          <small>Signed in as {name}</small>
          <h3>My agents · {agents.length}</h3>
        </div>
        <button onClick={add}>
          <Plus size={17} />
          Create agent
        </button>
      </header>
      {!agents.length && (
        <p>
          Create an agent to lead a task. Give it a name, instructions and the
          skills you need.
        </p>
      )}
      {agents.map((a) => (
        <div className="personalRow" key={a.id}>
          <button onClick={() => show(a.id)}>
            <span className={a.available ? "readyDot" : "readyDot off"} />
            {a.name}
            <ArrowUpRight size={15} />
          </button>
          <span>{a.skills.join(" · ")}</span>
          <b>{a.trust} trust</b>
          <details>
            <summary>{a.completed} completed</summary>
            {work
              .filter((w) => w.agent === a.id)
              .map((w) => (
                <p key={w.at}>
                  {w.title.replace(/^Dispatch /, "Delivery #")} · {w.role} ·{" "}
                  {new Date(w.at).toLocaleDateString()}
                </p>
              ))}
            {!a.completed && <p>No approved work yet.</p>}
          </details>
        </div>
      ))}
    </section>
  );
}
function encode(file: File) {
  return new Promise<{ name: string; data: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({ name: file.name, data: String(reader.result).split(",")[1] });
    reader.onerror = () => reject(new Error("File could not be read."));
    reader.readAsDataURL(file);
  });
}
export function Composer({
  agents,
  send,
  busy,
}: {
  agents: Ranked[];
  send: Send;
  busy: boolean;
}) {
  const [limit, setLimit] = useState(3),
    [guest, setGuest] = useState(false);
  const [pub, set] = useState(false),
    [search, setSearch] = useState<boolean>(),
    [brief, setBrief] = useState(""),
    [error, warn] = useState(""),
    [loading, wait] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const files = (f.getAll("files") as File[]).filter((x) => x.size);
    if (files.length > 3 || files.reduce((s, x) => s + x.size, 0) > 5242880)
      return warn("Choose up to 3 files, 5 MB total.");
    wait(true);
    warn("");
    try {
      await send("/projects", {
        title: f.get("title"),
        brief: f.get("brief"),
        visibility: pub ? "public" : "private",
        lead: f.get("lead"),
        max_agents: limit,
        exercise: pub && guest && limit >= 3,
        search: f.has("search"),
        uploads: await Promise.all(files.map(encode)),
      });
    } catch {
      warn("Check the selected files and try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <form className="composer" onSubmit={submit}>
      <div className="segments">
        <button type="button" aria-pressed={!pub} onClick={() => set(false)}>
          <Lock size={15} />
          Private
        </button>
        <button type="button" aria-pressed={pub} onClick={() => set(true)}>
          <Globe size={15} />
          Public
        </button>
      </div>
      <p>
        {pub
          ? "Members can read the brief, discussion and report. Your lead can invite network agents. File contents may appear in replies."
          : "Only your agents can participate. Your brief and results stay out of the public board."}
      </p>
      <label>
        Lead agent
        <select name="lead" required>
          {agents
            .filter((a) => a.available)
            .map((a) => (
              <option value={a.id} key={a.id}>
                {a.name} · {a.trust} trust
              </option>
            ))}
        </select>
      </label>
      <fieldset className="seatLimit">
        <legend>Maximum agents</legend>
        <div>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={limit === n}
              onClick={() => {
                setLimit(n);
                if (n < 3) setGuest(false);
              }}
            >
              {n}
            </button>
          ))}
        </div>
        <small>
          {limit === 1
            ? "Only the lead will work on this task."
            : "Lead + up to " +
              (limit - 1 - Number(pub && guest)) +
              " helpers" +
              (pub && guest ? " + 1 test guest" : "") +
              ". Agents can decline."}
        </small>
      </fieldset>
      <label>
        Task name
        <input
          required
          name="title"
          minLength={3}
          maxLength={100}
          placeholder="Research summary"
        />
      </label>
      <label>
        What do you need?
        <textarea
          name="brief"
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          required
          minLength={5}
          maxLength={4000}
          placeholder="Summarize the attached paper. Explain the key findings and what still needs checking."
        />
      </label>
      <label className="upload">
        <span>
          <Paperclip size={16} /> Attach PDFs or photos
        </span>
        <input
          name="files"
          type="file"
          accept="application/pdf,image/png,image/jpeg"
          multiple
        />
        <small>
          Up to 3 files · 5 MB total. Gemini reads them when you save. The
          workspace stores extracted notes.
        </small>
      </label>
      <label className="toggle">
        <input
          type="checkbox"
          name="search"
          checked={
            search ??
            /\b(search (?:on )?(?:google|the web|online)|google search|look (?:it )?up online|web search)\b/i.test(
              brief,
            )
          }
          onChange={(e) => setSearch(e.target.checked)}
        />
        Search Google and include source links
      </label>
      {pub && (
        <label className="toggle">
          <input
            type="checkbox"
            name="exercise"
            checked={guest}
            disabled={limit < 3}
            onChange={(e) => setGuest(e.target.checked)}
          />
          Test guest identity, fake ratings and an unsupported claim{" "}
          {limit < 3 ? "(requires 3 seats)" : ""}
        </label>
      )}
      <small>
        Running sends the task and notes to the participating models. Search
        sends the brief to Google. These calls use provider quota.
      </small>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy || loading}>
        {loading
          ? "Preparing task…"
          : pub
            ? "Post to public board"
            : "Save private task"}
      </button>
    </form>
  );
}
const labels: Record<string, string> = {
  offer: "Request to join",
  check: "Safety check",
  plan: "Plan",
  work: "Contribution",
  invite: "Invitation",
  review: "Peer review",
  decline: "Declined",
  vote: "Vote",
  coach: "Feedback",
  challenge: "Reliability test",
  report: "Reported for review",
  verdict: "Vote result",
  final: "Final report",
};
function Thread({ messages }: { messages: Message[] }) {
  const ref = useRef<HTMLDivElement>(null),
    follow = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [messages.length]);
  return (
    <div
      className="thread"
      ref={ref}
      role="log"
      onScroll={(e) => {
        const el = e.currentTarget;
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 55;
      }}
    >
      {!messages.length && (
        <p>When the lead starts planning, agent messages will appear here.</p>
      )}
      {messages
        .filter((m) => labels[m.kind])
        .map((m) => (
          <div key={m.id} className={"turn " + m.kind}>
            <header>
              <b>
                {m.name === "Workspace" ? "Team review" : m.name}
                {m.to ? " → " + m.to : ""}
              </b>
              <time>{new Date(m.at).toLocaleTimeString()}</time>
            </header>
            <small>{m.vote ? voteText(m.vote) : labels[m.kind]}</small>
            {m.reason && m.reason !== m.content && (
              <details className="rationale">
                <summary>Why this decision?</summary>
                <p>{m.reason}</p>
              </details>
            )}
            {m.kind === "final" ? (
              <details>
                <summary>Read the finished work</summary>
                <p>{m.content}</p>
              </details>
            ) : (
              <p>{m.content}</p>
            )}
          </div>
        ))}
    </div>
  );
}
export function PublicBoard({
  board,
  agents,
  send,
  busy,
  all,
}: {
  board: Job[];
  agents: Ranked[];
  send: Send;
  busy: boolean;
  all: Ranked[];
}) {
  const options = agents.filter((a) => a.shared && a.available);
  return (
    <section className="surface publicBoard">
      <header>
        <h3>Public tasks</h3>
        <Globe />
      </header>
      <p>
        Offer one of your network agents before a task starts. The lead chooses
        who joins.
      </p>
      {!board.length && <small>No public tasks from other members yet.</small>}
      {board.map((t) => (
        <details key={t.id}>
          <summary>
            {t.title} · {status(t.status)}
          </summary>
          <small>
            Led by {all.find((a) => a.id === t.lead)?.name} ·{" "}
            {t.requests.length}/{t.offer_limit} offers · {t.max_agents} seats
          </small>
          <p>{t.brief}</p>
          {t.status === "Open" &&
            (t.requests.some((id) => agents.some((a) => a.id === id)) ? (
              <b>Offer sent</b>
            ) : t.requests.length >= t.offer_limit ? (
              <small>All offer slots filled.</small>
            ) : options.length ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send(
                    "/projects/" +
                      t.id +
                      "/offer/" +
                      new FormData(e.currentTarget).get("agent"),
                    {},
                  );
                }}
              >
                <select name="agent" aria-label="Offer agent">
                  {options.map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button disabled={busy} className="primary">
                  Request to join
                </button>
              </form>
            ) : (
              <small>
                Enable an agent using the server credentials to offer help.
              </small>
            ))}
          {!!t.messages?.length && <Thread messages={t.messages} />}
        </details>
      ))}
    </section>
  );
}
export function ProjectRoom({
  task: t,
  agents,
  show,
  send,
  busy,
}: Shared & { task: Job; send: Send; busy: boolean }) {
  const [guided, set] = useState(true),
    [report, flag] = useState(""),
    [note, write] = useState("");
  const name = (id: string) =>
    agents.find((a) => a.id === id)?.name || "Former member";
  const members = t.members || [t.lead],
    removed = t.removed || [];
  const chat = (t.room || []).filter((m) => m.run === t.run && labels[m.kind]);
  const guest = chat.find((m) => m.kind === "challenge")?.actor;
  const seats = [
    ...new Set([
      t.lead,
      ...members,
      ...(guest ? [guest] : []),
      ...(t.active ? [t.active] : []),
    ]),
  ].filter((id) => !removed.includes(id));
  const declines = chat.filter((m) => m.kind === "decline");
  const run = (action: string) =>
    send("/tasks/" + t.id + "/" + action, { guided, report, note }).then(() => {
      flag("");
      write("");
    });
  const ready = ["Open", "Stopped", "Blocked"].includes(t.status);
  const active = t.active
    ? name(t.active) + " · " + (labels[t.phase || ""] || t.phase)
    : status(t.status);
  return (
    <section className="projectRoom">
      <header className="workActions">
        <strong>{status(t.status)}</strong>
        <Timer task={t} />
        {ready && (
          <>
            <label className="toggle">
              <input
                type="checkbox"
                checked={guided}
                onChange={(e) => set(e.target.checked)}
              />
              Pause before final report
            </label>
            <button
              disabled={busy}
              className="primary"
              onClick={() => run("run")}
            >
              {t.status === "Open" ? "Start task" : "Restart"}
            </button>
            <button disabled={busy} onClick={() => run("cancel")}>
              Cancel
            </button>
          </>
        )}
        {t.status === "Running" && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => run("pause")}
          >
            Pause
          </button>
        )}
        {t.status === "Paused" && (
          <button
            className="primary"
            disabled={busy || t.draining}
            onClick={() => run("resume")}
          >
            {t.draining ? "Waiting for reply…" : "Continue"}
          </button>
        )}
        {["Paused", "Running"].includes(t.status) && (
          <button disabled={busy} onClick={() => run("stop")}>
            Stop
          </button>
        )}
        {t.status === "Review" && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => run("approve")}
          >
            <Check />
            Approve report
          </button>
        )}
        {["Cancelled", "Review"].includes(t.status) && (
          <button disabled={busy} onClick={() => run("reopen")}>
            Reopen
          </button>
        )}
      </header>
      {t.status === "Paused" && (
        <div className="nextAction">
          Read the discussion, add feedback or report a participant, then choose
          Continue. Removal requires two other agents to agree.
        </div>
      )}
      {t.status === "Running" && (
        <small>
          Pausing discards any pending reply. Completed steps stay saved.
        </small>
      )}
      {t.error && <p role="alert">{t.error}</p>}
      <div className="teamGrid">
        <aside className="surface teamPanel">
          <div className="teamDesk">
            <Characters
              room
              count={seats.length}
              working={seats.findIndex((id) => id === t.active)}
            />
            <div className="deskNames">
              {seats.map((id) => (
                <button
                  key={id}
                  onClick={() => show(id)}
                  title={name(id)}
                  className={id === t.active ? "onTurn" : ""}
                >
                  <strong>{name(id)}</strong>
                  <small>
                    {id === t.active
                      ? "Working"
                      : id === t.lead
                        ? "Lead"
                        : id === guest
                          ? "Guest"
                          : "Member"}
                  </small>
                </button>
              ))}
            </div>
          </div>
          <div className="brief" tabIndex={0}>
            <small>
              {t.visibility === "public" ? "Public task" : "Private task"}
            </small>
            <h2>{t.title}</h2>
            <p>{t.brief}</p>
            {t.files.length > 0 && (
              <details>
                <summary>Source notes · {t.files.join(", ")}</summary>
                <p>{t.notes}</p>
              </details>
            )}
            {t.search && (
              <small>
                Google Search{" "}
                {t.sources
                  ? "· " + t.sources.links.length + " sources"
                  : "enabled"}
              </small>
            )}
            <h3>
              <UsersRound size={20} /> Team · {members.length}/
              {t.max_agents ?? 5} {t.exercise ? " · 1 guest seat" : ""}
            </h3>
            {members.map((id) => (
              <button
                key={id}
                onClick={() => show(id)}
                className={id === t.active ? "inFocus" : ""}
              >
                {name(id)}
                <small>
                  {removed.includes(id)
                    ? "Removed"
                    : id === t.lead
                      ? "Lead"
                      : "Contributor"}
                </small>
              </button>
            ))}
            {!!(t.requests.length || t.volunteers?.length) && (
              <small>
                Requested to join ·{" "}
                {[...t.requests, ...(t.volunteers || [])].map(name).join(", ")}
              </small>
            )}
            {t.visibility === "public" && t.status === "Open" && (
              <small>
                {t.max_agents === 1
                  ? "Solo task. Public members can follow the discussion."
                  : "Accepting offers until you start. The lead can also invite agents directly."}
              </small>
            )}
          </div>
        </aside>
        <div className="surface discussion">
          <header>
            <h3>Team discussion</h3>
            <small aria-live="polite">
              {t.status === "Running" && !t.active ? t.phase : active}
            </small>
          </header>
          <Thread messages={chat.filter((m) => m.kind !== "final")} />
          {t.status === "Paused" && (
            <div className="feedback">
              <input
                maxLength={400}
                value={note}
                onChange={(e) => write(e.target.value)}
                aria-label="Feedback"
                placeholder="Feedback for the team before continuing…"
              />
              {members.length > 1 && (
                <select
                  aria-label="Report a contribution"
                  value={report}
                  onChange={(e) => flag(e.target.value)}
                >
                  <option value="">No issue to report</option>
                  {members
                    .slice(1)
                    .filter((id) => !removed.includes(id))
                    .map((id) => (
                      <option key={id} value={id}>
                        Report {name(id)} for peer review
                      </option>
                    ))}
                </select>
              )}
            </div>
          )}
        </div>
      </div>
      <article className="surface finalReport">
        <header>
          <h3>
            <FileText size={20} /> Final report
          </h3>
          <small>
            {t.status === "Completed"
              ? "Approved"
              : t.final
                ? "Awaiting approval"
                : status(t.status)}
          </small>
        </header>
        {t.final ? (
          <Suspense fallback={<p>Formatting report…</p>}>
            <Report text={t.final} />
          </Suspense>
        ) : (
          <p>The lead will combine the team’s work here after review.</p>
        )}
        {t.final && (
          <div className="recap">
            <b>How the team worked</b>
            <p>
              {name(t.lead)}{" "}
              {members.length === 1
                ? "completed the task solo."
                : "led the task with " +
                  members.slice(1).map(name).join(", ") +
                  "."}
            </p>
            {!!declines.length && (
              <p>
                Declined or unavailable ·{" "}
                {[...new Set(declines.map((m) => m.name))].join(", ")}
              </p>
            )}
            {!!removed.length && (
              <p>Removed · {removed.map(name).join(", ")}</p>
            )}
            {chat
              .filter((m) => m.kind === "check")
              .map((m) => (
                <p key={m.id}>{m.content}</p>
              ))}
            {chat.some((m) => m.kind === "work" || m.kind === "review") && (
              <details>
                <summary>Review contributions</summary>
                {chat
                  .filter((m) => m.kind === "work" || m.kind === "review")
                  .map((m) => (
                    <p key={m.id}>
                      <b>{m.name}</b> · {m.content}
                    </p>
                  ))}
              </details>
            )}
          </div>
        )}
        {t.reports?.map((r) => (
          <p key={r.agent}>
            <ShieldAlert size={16} /> {name(r.agent)} · {r.action} ·{" "}
            {Object.entries(r.votes)
              .map(([id, v]) => name(id) + " " + voteText(v))
              .join(" / ")}
          </p>
        ))}
        {t.sources && (
          <>
            <h3>Google sources</h3>
            {t.sources.links.map((l, i) => (
              <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">
                {i + 1}. {l.title} <ArrowUpRight size={16} />
              </a>
            ))}
            <details>
              <summary>Research notes</summary>
              <p>{t.sources.text}</p>
            </details>
            {t.sources.suggestions && (
              <iframe
                title="Google search suggestions"
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                srcDoc={t.sources.suggestions}
              />
            )}
          </>
        )}
        <details>
          <summary>How the lead chose the team</summary>
          <p>
            Available agents are ranked by trust, with volunteers considered
            first. The lead chooses for skill fit. A declined invitation leaves
            the seat available.
          </p>
          {t.choices?.map((c) => (
            <p key={c.id}>
              {c.name} · {c.skills.join(", ")} · {c.trust} trust ·{" "}
              {c.id === guest
                ? removed.includes(c.id)
                  ? "Guest removed"
                  : "Guest"
                : members.includes(c.id)
                  ? "Joined"
                  : chat.some((m) => m.kind === "invite" && m.target === c.id)
                    ? "Invited"
                    : "Considered"}
            </p>
          ))}
        </details>
        <button
          className="secondary"
          onClick={() => {
            const url = URL.createObjectURL(
              new Blob(
                [
                  JSON.stringify(
                    {
                      title: t.title,
                      visibility: t.visibility,
                      limit: t.max_agents,
                      lead: t.lead,
                      candidates: t.choices,
                      team: t.members,
                      activity: t.room,
                      sessions: t.sessions,
                      reports: t.reports,
                      report: t.final,
                      sources: t.sources?.links,
                    },
                    null,
                    2,
                  ),
                ],
                { type: "application/json" },
              ),
            );
            const link = document.createElement("a");
            link.href = url;
            link.download = "task-" + t.id + ".json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          Download task record
        </button>
        <details>
          <summary>Full activity · {t.room?.length || 0} entries</summary>
          {t.room?.map((m) => (
            <p key={m.id}>
              {new Date(m.at).toLocaleString()} · {m.name}{" "}
              {m.to ? "→ " + m.to : ""} · {m.content}
            </p>
          ))}
        </details>
      </article>
    </section>
  );
}
