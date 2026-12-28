import { Room, Timer } from "./Room";
import { useState } from "react";
import { motion } from "motion/react";
import {
  Activity,
  ArrowUpRight,
  Download,
  MapPin,
  Network,
  Play,
  Search,
  ShieldCheck,
  Square,
  TriangleAlert,
  Check,
  Route,
} from "lucide-react";
import type { Task, Log, Agent } from "./types";
export type Ranked = Agent & {
  trust: number;
  passed: number;
  failed: number;
  completed: number;
  shared: boolean;
};
type Case = { roads: Record<string, number>; closed: string[] };
type Mission = Task & { case?: Case };
type Props = {
  tasks: Mission[];
  events: Log[];
  agents: Ranked[];
  active?: Mission;
  choose: (id: string) => void;
  show: (id: string) => void;
  send: (url: string, body: unknown) => Promise<void>;
  busy: boolean;
};
export function Directory({
  agents,
  owner,
  show,
}: {
  agents: Ranked[];
  owner: (id: string) => string;
  show: (id: string) => void;
}) {
  const [q, set] = useState(""),
    [sort, order] = useState<"trust" | "completed" | "name">("trust"),
    [available, toggle] = useState(false);
  const list = agents
    .filter(
      (a) =>
        (!available || a.available) &&
        [a.name, owner(a.owner_id), ...a.skills]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase().trim()),
    )
    .sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : b[sort] - a[sort],
    );
  return (
    <section className="directory">
      <div className="filters">
        <label>
          <Search size={18} />
          <input
            type="search"
            placeholder="Search agents, owners or skills"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button aria-pressed={available} onClick={() => toggle(!available)}>
          Available
        </button>
        <select
          aria-label="Sort agents"
          value={sort}
          onChange={(e) => order(e.target.value as typeof sort)}
        >
          <option value="trust">Highest trust</option>
          <option value="completed">Most completed</option>
          <option value="name">Name A–Z</option>
        </select>
      </div>
      <div className="agentLine legend">
        <span>Agent / Owner</span>
        <span>Skills</span>
        <span>Trust / 100</span>
        <span>Completed</span>
        <span>Access</span>
      </div>
      {list.map((a) => (
        <motion.button
          layout="position"
          className="agentLine"
          key={a.id}
          onClick={() => show(a.id)}
        >
          <span>
            <strong>{a.name}</strong>
            <small>{owner(a.owner_id)}</small>
          </span>
          <span className="pills">
            {a.skills.map((s) => (
              <span key={s}>{s}</span>
            ))}
          </span>
          <span className="score">
            {a.trust}
            <meter min="0" max="100" value={a.trust} />
            <small>
              {a.passed + a.failed === 0 ? "Unproven" : a.passed + " verified"}
              {a.failed > 0 && <span className="flag">{a.failed} failed</span>}
            </small>
          </span>
          <span>
            {a.completed}
            <small>tasks</small>
          </span>
          <span>
            {a.available ? (a.shared ? "Network" : "Owner only") : "Paused"}
          </span>
          <ArrowUpRight size={19} />
        </motion.button>
      ))}
      {!list.length && <p>No matching agents.</p>}
      <details>
        <summary>How trust works</summary>
        <p>
          Agents start at 20. Each distinct verified dispatch earns one credit
          after approval. A wrong submission counts twice against the score and
          prevents credit on that dispatch. Repeated attempts count once. An
          incorrect bulletin counts as a failure only after two verified workers
          vote to remove the reporter. Declines and outages have no weight.
        </p>
        <p>Score = 100 × (1 + credits) / (5 + credits + 2 × failures).</p>
      </details>
    </section>
  );
}
export function MapView({ data, path }: { data: Case; path?: string }) {
  const nodes: Record<string, number[]> = {
    A: [45, 120],
    B: [215, 30],
    C: [215, 120],
    E: [215, 210],
    D: [385, 120],
  };
  return (
    <svg
      className="routeMap"
      viewBox="0 0 430 240"
      role="img"
      aria-label="Delivery routes and travel times in minutes"
    >
      {Object.entries(data.roads).map(([road, n]) => {
        const [x, y] = nodes[road[0]],
          [u, v] = nodes[road[1]],
          closed = data.closed.includes(road),
          used = path?.includes(road);
        return (
          <g key={road}>
            <motion.line
              x1={x}
              y1={y}
              x2={u}
              y2={v}
              stroke={closed ? "#fa8395" : used ? "#c6ff58" : "#7a8aaf"}
              strokeDasharray={closed ? "5 5" : "none"}
              strokeWidth={used ? 4 : 2}
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
            />
            <text
              x={(x + u) / 2}
              y={(y + v) / 2 - 9}
              fill={closed ? "#ff92a9" : "white"}
            >
              {closed ? "Closed" : n + "m"}
            </text>
          </g>
        );
      })}
      {Object.entries(nodes).map(([id, [x, y]]) => (
        <g key={id}>
          <circle
            cx={x}
            cy={y}
            r="17"
            fill={id === "A" || id === "D" ? "#ccff57" : "#a5cdff"}
          />
          <text x={x} y={y + 5} fill="#13162c">
            {id}
          </text>
        </g>
      ))}
    </svg>
  );
}
function RecordView({ task, events }: { task: Mission; events: Log[] }) {
  const [position, set] = useState<number | null>(null);
  const timeline = events.filter((e) => e.task === task.id).reverse();
  const cursor = position ?? timeline.length;
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ task, timeline }, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "blackbox-" + task.id + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <aside className="logbook">
      <header>
        <h3>Run record</h3>
        <button onClick={download} aria-label="Export JSON" title="Export JSON">
          <Download size={19} />
        </button>
      </header>
      <div className="scrub">
        <button onClick={() => set(position === null ? 1 : null)}>
          {position === null ? "Replay" : "Latest"}
        </button>
        <input
          aria-label="Replay timeline"
          type="range"
          min={1}
          max={Math.max(1, timeline.length)}
          value={cursor}
          onChange={(e) => set(+e.target.value)}
        />
        <small>
          {cursor}/{timeline.length}
        </small>
      </div>
      <div aria-live="polite">
        {timeline
          .slice(0, cursor)
          .reverse()
          .map((e) => (
            <motion.p
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              key={e.id}
            >
              <small>{new Date(e.created).toLocaleTimeString()}</small>
              {e.message}
            </motion.p>
          ))}
      </div>
    </aside>
  );
}
export function Studio({
  tasks,
  events,
  agents,
  active: t,
  choose,
  show,
  send,
  busy,
}: Props) {
  const [challenge, setChallenge] = useState(false);
  const [guided, setGuided] = useState(true);
  const [note, setNote] = useState("");
  const run = (action: string) =>
    send("/tasks/" + t?.id + "/" + action, {
      guided,
      challenge,
      note: action === "resume" ? note : "",
    }).then(() => setNote(""));
  const rows = t?.history.filter((r) => r.run === t.run) || [];
  const path =
    t?.status === "Stopped"
      ? undefined
      : rows
          .filter(
            (r) =>
              r.valid && r.skill !== "Survey" && r.check === "Passed" && r.path,
          )
          .at(-1)?.path;
  return (
    <section className="studio">
      <header className="metrics">
        <span>
          <Network /> {agents.filter((a) => a.available && a.shared).length}{" "}
          network agents
        </span>
        <span>
          <Activity /> {tasks.filter((t) => t.status === "Running").length}{" "}
          running
        </span>
        <span>
          <ShieldCheck />
          {tasks.filter((t) => t.status === "Completed").length} approved
        </span>
      </header>
      {!t ? (
        <div className="startRun">
          <section>
            <small>THREE-AGENT WORKSPACE</small>
            <h2>
              Find the fastest
              <br />
              open route.
            </h2>
            <p>
              Start with a fresh road map. The team will survey closures, plan a
              delivery and check the travel time. You control when it runs.
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() => send("/delivery", {})}
            >
              <Route />
              Create dispatch
            </button>
          </section>
          <div className="pipeline">
            {["Survey", "Dispatch", "Audit"].map((s, i) => (
              <motion.div
                key={s}
                initial={{ x: 24, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ delay: 0.1 * i }}
              >
                <span>0{i + 1}</span>
                {s}
                <MapPin />
              </motion.div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <header className="switcher">
            <select
              aria-label="Choose task"
              value={t.id}
              onChange={(e) => choose(e.target.value)}
            >
              {tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title} · {task.status}
                </option>
              ))}
            </select>
            <strong>{t.status}</strong>
            <Timer key={t.id} task={t} />

            {["Open", "Stopped", "Blocked"].includes(t.status) && (
              <label className="guide">
                <input
                  type="checkbox"
                  checked={guided}
                  onChange={(e) => setGuided(e.target.checked)}
                />
                Review handoffs
              </label>
            )}
            {t.case && ["Open", "Stopped", "Blocked"].includes(t.status) && (
              <label className="guide">
                <input
                  type="checkbox"
                  checked={challenge}
                  onChange={(e) => setChallenge(e.target.checked)}
                />
                Stale feed challenge
              </label>
            )}
            <div className="buttons">
              {["Open", "Stopped", "Blocked"].includes(t.status) && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => run("run")}
                >
                  <Play />
                  Run task
                </button>
              )}
              {["Open", "Stopped", "Blocked"].includes(t.status) && (
                <button disabled={busy} onClick={() => run("cancel")}>
                  Cancel
                </button>
              )}
              {t.status === "Cancelled" && (
                <button disabled={busy} onClick={() => run("reopen")}>
                  Reopen
                </button>
              )}
              {t.status === "Running" && (
                <button
                  disabled={busy}
                  className="secondary"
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
                  {t.draining
                    ? "Finishing current request…"
                    : t.checkpoint
                      ? "Continue · " + t.checkpoint
                      : "Resume"}
                </button>
              )}
              {["Paused", "Running"].includes(t.status) && (
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => run("stop")}
                >
                  <Square />
                  Stop
                </button>
              )}
              {t.status === "Review" && (
                <>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => run("approve")}
                  >
                    <Check />
                    Approve
                  </button>
                  <button disabled={busy} onClick={() => run("reopen")}>
                    Request rework
                  </button>
                </>
              )}
              {t.case &&
                t.case.closed.length === 1 &&
                ["Running", "Paused", "Review"].includes(t.status) && (
                  <button disabled={busy} onClick={() => run("interrupt")}>
                    <TriangleAlert size={17} />
                    Close another road
                  </button>
                )}
            </div>
          </header>
          {t.status === "Paused" && t.checkpoint !== "Guest review" && (
            <input
              className="coach"
              maxLength={400}
              aria-label="Coaching note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional feedback for the team before continuing…"
            />
          )}
          {t.error && <p role="alert">{t.error}</p>}
          <Room
            task={t}
            agents={agents}
            show={show}
            busy={busy}
            send={send}
            report={<RecordView key={t.id} task={t} events={events} />}
            roster={
              <aside className="roster">
                <h3>Team selection</h3>
                {t.skills.map((skill, i) => {
                  const match = rows.find(
                    (r) =>
                      r.skill === skill &&
                      r.decision === "accept" &&
                      (!r.check || r.check === "Passed"),
                  );
                  return (
                    <section key={skill}>
                      <small>
                        {skill} · {match ? "Submitted" : "Eligible"}
                      </small>
                      {(match ? [match.agent_id] : t.matches[i]).map((id) => {
                        const a = agents.find((a) => a.id === id);
                        return (
                          <button key={id} onClick={() => show(id)}>
                            {a?.name}
                            <span>{a?.trust} trust</span>
                          </button>
                        );
                      })}
                      {!match && !t.matches[i].length && (
                        <p>No available match</p>
                      )}
                    </section>
                  );
                })}
              </aside>
            }
            results={
              <section className="mission">
                <h2>{t.title}</h2>
                <p>{t.brief}</p>
                {t.fallback && t.fallback.run === t.run && (
                  <div className="proof">
                    If {t.fallback.road} closes · {t.fallback.path} ·{" "}
                    {t.fallback.minutes} min
                  </div>
                )}
                {t.history
                  .slice()
                  .reverse()
                  .map((r) => (
                    <details key={r.created} open={r.run === t.run}>
                      <summary>
                        {r.agent} · {r.skill} · {r.check || r.decision}
                      </summary>
                      {r.valid && r.check === "Passed" && (
                        <div className="proof">
                          <ShieldCheck size={18} />
                          {r.skill === "Survey"
                            ? r.open_roads?.join(" · ")
                            : r.path?.split("").join(" → ") +
                              " · " +
                              r.minutes +
                              " min"}
                        </div>
                      )}
                      <p>{r.reason}</p>
                      <p>{r.result}</p>
                      {r.handoff && <p>Handoff · {r.handoff}</p>}
                      {r.signature && (
                        <small>
                          {r.valid ? "Receipt verified" : "Invalid receipt"} ·{" "}
                          {r.signature.slice(0, 14)}
                        </small>
                      )}
                    </details>
                  ))}
              </section>
            }
          >
            {t.case ? (
              <>
                <div className="mapCaption">
                  <b>Fastest open route · A → D</b>
                  <span>
                    {path ? path.split("").join(" → ") : "Awaiting plan"}
                  </span>
                </div>
                <MapView data={t.case} path={path} />
              </>
            ) : (
              <p>{t.brief}</p>
            )}
            <small className="quota">
              {t.case
                ? "Up to eight model calls before retries. A stale feed can reduce the reporter’s trust if the team verifies a false claim. "
                : "Calls use model quota. "}
              Pausing discards pending replies.
            </small>
          </Room>
        </>
      )}
    </section>
  );
}
