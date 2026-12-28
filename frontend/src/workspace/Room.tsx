import { useState, useEffect, useRef, type ReactNode } from "react";
import { role, status } from "./Guide";
import { conversation, MessageCard, Plan } from "./Conversation";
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
  const [view, setView] = useState(
      task.status === "Completed" ? "Results" : "Team",
    ),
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
  const chat = conversation(messages);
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
  const call = messages
    .filter((m) => m.kind === "call" || m.kind === "contingency")
    .at(-1);
  const action =
    call?.kind === "contingency"
      ? "Finding a backup"
      : !task.case
        ? call?.content
        : call?.content === "Survey"
          ? "Checking roads"
          : call?.content === "Dispatch"
            ? "Finding the fastest route"
            : call?.content === "Audit"
              ? "Checking travel time"
              : liveGuest
                ? "Checking the report"
                : "Reading the road map";
  const probes = log.filter((m) => m.kind === "exercise");
  return (
    <>
      <div className="liveRoom">
        <div className="floor">
          <header>
            {tabs(["Team", "Results", "Agents"], view, setView)}
            <small>
              {new Set(seats.flatMap((s) => (s.agent ? [s.agent.id] : [])))
                .size + Number(!!guest)}{" "}
              joined
            </small>
          </header>
          {view === "Results" ? (
            results
          ) : view === "Agents" ? (
            roster
          ) : (
            <div className="stage">
              <div className="deskStatus" aria-live="polite">
                <span data-live={!!task.active} />
                {task.active
                  ? (agents.find((a) => a.id === task.active)?.name || "Team") +
                    " · " +
                    action
                  : task.checkpoint
                    ? "Next · " +
                      (task.case ? role(task.checkpoint) : task.checkpoint)
                    : status(task.status)}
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
                {seats.map(({ role: skill, agent }, index) => (
                  <button
                    disabled={!agent}
                    key={skill}
                    onClick={() => agent && show(agent.id)}
                    className={
                      agent && agent.id === task.active ? "working" : ""
                    }
                  >
                    <strong>
                      {agent?.name || (task.case ? role(skill) : skill)}
                    </strong>
                    <small>
                      {agent
                        ? agent.id === task.active
                          ? "Working"
                          : task.case
                            ? role(skill)
                            : skill
                        : "Step " + (index + 1)}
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
                        ? "Reporter · " + incident.votes.length + "/3 votes"
                        : "Reading feed"}
                    </small>
                  </button>
                )}
              </div>
              {incident && (
                <div className="outcome">
                  {incident.guest.name} ·{" "}
                  {incident.status === "Removed"
                    ? "Removed from this task"
                    : incident.status}{" "}
                  · {incident.votes.filter((v) => v.vote === "remove").length}/3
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
              task.case ? ["Chat", "Timeline", "Tests"] : ["Chat", "Timeline"],
              panel,
              setPanel,
            )}
            {panel === "Chat" && (
              <small>
                {chat.length} {chat.length === 1 ? "message" : "messages"}
              </small>
            )}
          </header>
          {panel === "Timeline" ? (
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
              {!chat.length && <Plan task={task} />}
              {chat.map((m) => (
                <MessageCard key={m.id} task={task} m={m} />
              ))}
            </div>
          ) : (
            <div className="checks">
              <b>
                <ShieldCheck size={18} /> Safety checks · {probes.length}{" "}
                recorded
              </b>
              <p>
                Try an isolated safety test. These examples don’t change
                anyone’s trust or start a vote.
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
                <small>
                  Finish one verified step before testing impersonation.
                </small>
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
