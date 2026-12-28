import { useState, useEffect, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import { Clock3, ShieldCheck } from "lucide-react";
import type { Task, Agent } from "./types";
import { Characters } from "./Characters";
import "./room.css";

export function Timer({ task }: { task: Task }) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    if (task.status !== "Running") return;
    const id = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(id);
  }, [task.status]);
  const duration = Math.floor(
    (task.sessions || [])
      .filter((s) => s.run === task.run)
      .reduce(
        (sum, s) =>
          sum + (s.seconds ?? Math.max(0, now - Date.parse(s.start)) / 1000),
        0,
      ),
  );
  return (
    <span className="timer">
      <Clock3 size={16} />
      {String(Math.floor(duration / 60)).padStart(2, "0")}:
      {String(duration % 60).padStart(2, "0")} active
    </span>
  );
}

type Props = {
  children: ReactNode;
  results: ReactNode;
  roster: ReactNode;
  report: ReactNode;
  task: Task & { case?: unknown };
  agents: Agent[];
  show: (id: string) => void;
  busy: boolean;
  send: (url: string, body: unknown) => Promise<void>;
};
export function Room({
  task,
  agents,
  show,
  busy,
  send,
  children,
  results,
  roster,
  report,
}: Props) {
  const [view, setView] = useState("Team"),
    [panel, setPanel] = useState("Chat");
  function tabs(items: string[], value: string, set: (v: string) => void) {
    return (
      <div className="segments">
        {items.map((v) => (
          <button
            key={v}
            aria-pressed={v === value}
            onClick={() => {
              follow.current = true;
              set(v);
            }}
          >
            {v}
          </button>
        ))}
      </div>
    );
  }
  const log = task.room || [],
    messages = log.filter((m) => m.run === task.run && m.kind !== "exercise");
  const incident = task.run ? task.incidents?.[task.run] : undefined;
  const liveGuest = incident?.status === "Voting";
  const joined = [
    ...new Set(messages.filter((m) => m.kind === "joined").map((m) => m.actor)),
  ];
  const seats = task.skills.map((skill) => {
    const call = messages
      .filter((m) => m.kind === "call" && m.content === skill)
      .at(-1);
    return {
      role: skill,
      agent: agents.find((a) =>
        call
          ? a.id === call.target && joined.includes(a.id)
          : task.history.some(
              (r) =>
                r.run === task.run &&
                r.skill === skill &&
                r.agent_id === a.id &&
                r.decision === "accept",
            ),
      ),
    };
  });
  const current = seats.findIndex((s) => s.agent?.id === task.active);
  const incoming =
    !incident && task.active && current === -1
      ? agents.find((a) => a.id === task.active)
      : undefined;
  const guest = liveGuest ? incident.guest : incoming;
  const follow = useRef(true);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bottom.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [messages.length, task.id, panel]);
  const probes = log.filter((m) => m.kind === "exercise");
  return (
    <>
      <div className="liveRoom">
        <div className="floor">
          <header>
            {tabs(["Team", "Results", "Roster"], view, setView)}
            <small>
              {
                new Set(seats.flatMap((s) => (s.agent ? [s.agent.id] : [])))
                  .size
              }{" "}
              joined
            </small>
          </header>
          {view === "Results" ? (
            results
          ) : view === "Roster" ? (
            roster
          ) : (
            <div className="stage">
              <div className="deskStatus" aria-live="polite">
                <span data-live={!!task.active} />
                {task.active
                  ? (agents.find((a) => a.id === task.active)?.name || "Team") +
                    " · " +
                    (messages
                      .filter(
                        (m) => m.kind === "call" || m.kind === "contingency",
                      )
                      .at(-1)?.content || "Working")
                  : task.checkpoint
                    ? "Waiting for you · " + task.checkpoint
                    : task.status === "Completed"
                      ? "Work approved"
                      : task.status === "Review"
                        ? "Ready for your review"
                        : task.status === "Open"
                          ? "Seats open · run to assemble a team"
                          : task.status}
              </div>
              <Characters
                room
                count={seats.length + Number(!!guest)}
                working={
                  guest && task.active === guest.id
                    ? seats.length
                    : task.active
                      ? current
                      : -1
                }
              />
              <div className="seats">
                {seats.map(({ role, agent }) => (
                  <button
                    disabled={!agent}
                    key={role}
                    onClick={() => agent && show(agent.id)}
                    className={
                      agent && agent.id === task.active ? "working" : ""
                    }
                  >
                    <strong>{agent?.name || role}</strong>
                    <small>
                      {agent
                        ? agent.id === task.active
                          ? "Working"
                          : role
                        : "Unassigned"}
                    </small>
                  </button>
                ))}
                {guest && (
                  <button
                    className="guest"
                    disabled={!agents.some((a) => a.id === guest.id)}
                    onClick={() => show(guest.id)}
                  >
                    <strong>{guest.name}</strong>
                    <small>
                      {incident
                        ? "Guest · " + incident.votes.length + "/3 votes"
                        : "Reading feed"}
                    </small>
                  </button>
                )}
              </div>
              {incident && (
                <div className="outcome">
                  {incident.guest.name} · {incident.status} ·{" "}
                  {incident.votes.filter((v) => v.vote === "remove").length}/3
                  removal votes{" "}
                  {incident.trust_before !== undefined && (
                    <button onClick={() => show(incident.guest.id)}>
                      · Trust {incident.trust_before}
                      {incident.trust_after != null
                        ? " → " + incident.trust_after
                        : ""}
                    </button>
                  )}
                </div>
              )}
              {children}
            </div>
          )}
        </div>
        <aside className="chat">
          <header>
            {tabs(
              task.case ? ["Chat", "Report", "Checks"] : ["Chat", "Report"],
              panel,
              setPanel,
            )}
            <small>{task.status}</small>
          </header>
          {panel === "Report" ? (
            report
          ) : panel === "Chat" ? (
            <div
              className="stream"
              ref={bottom}
              onScroll={(e) => {
                const el = e.currentTarget;
                follow.current =
                  el.scrollHeight - el.scrollTop - el.clientHeight < 50;
              }}
              role="log"
            >
              {!messages.length && (
                <p>
                  Agent calls, submissions and handoffs appear here when you run
                  the task.
                </p>
              )}
              {messages.map((m) => (
                <motion.div
                  className={"bubble " + m.kind}
                  key={m.id}
                  initial={{ opacity: 0, y: 7 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <header>
                    <b>
                      {m.name}
                      {m.to ? " → " + m.to : ""}
                    </b>
                    <time>{new Date(m.at).toLocaleTimeString()}</time>
                  </header>
                  <small>
                    {m.kind}
                    {m.vote ? " · " + m.vote : ""}
                  </small>
                  <p>{m.content}</p>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="checks">
              <b>
                <ShieldCheck size={18} /> Safety checks · {probes.length}{" "}
                recorded
              </b>
              <p>
                Test a separate identity against this dispatch. These checks do
                not change the team’s trust.
              </p>
              <div className="buttons">
                {[
                  ["identity", "Impersonation"],
                  ["reviews", "Fake reviews"],
                  ["quality", "Bad work"],
                ].map(([mode, label]) => (
                  <button
                    className="secondary"
                    disabled={
                      busy ||
                      (mode === "identity" &&
                        !task.history.some((r) => r.valid))
                    }
                    key={mode}
                    onClick={() =>
                      send("/tasks/" + task.id + "/exercise/" + mode, {})
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              {!task.history.some((r) => r.valid) && (
                <small>Impersonation requires a signed submission.</small>
              )}
              {probes
                .slice()
                .reverse()
                .map((p) => (
                  <p key={p.id}>
                    <b>
                      {p.name} · {p.blocked ? "Blocked" : "Got through"}
                    </b>{" "}
                    {p.content}
                  </p>
                ))}
            </div>
          )}{" "}
        </aside>
      </div>
    </>
  );
}
