import {
  useState,
  useEffect,
  useRef,
  useMemo,
  type ReactNode,
  type FormEvent,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  CircleDot,
  Command,
  Cpu,
  FileText,
  LayoutGrid,
  ListTodo,
  LoaderCircle,
  Menu,
  Network,
  Play,
  Plus,
  Search,
  Square,
  X,
  type LucideIcon,
} from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/400.css";
import { api, type Agent, type Task, type Workspace, type Log } from "./types";
import { Terrain } from "./Terrain";
import "./app.css";

const pages = {
  Workspace: LayoutGrid,
  Agents: Bot,
  Tasks: ListTodo,
  Activity: Activity,
};
type Page = keyof typeof pages;
type Popup =
  | { type: "agent"; agent?: Agent; skill?: string }
  | { type: "publish" }
  | { type: "profile"; id: string }
  | { type: "task"; id: string }
  | { type: "providers" | "search" };
const presets = [
  "Research",
  "Analysis",
  "Writing",
  "Planning",
  "Review",
  "Coding",
];
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
function Modal({
  children,
  title,
  close,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    node.querySelector<HTMLInputElement>("input")?.focus();
    return () => node.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div className="sheet">
        <div className="sheet-title">
          <h2>{title}</h2>
          <button aria-label="Close" className="tool" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Skills({
  skills,
  set,
  choices,
  max,
}: {
  skills: string[];
  set: (next: string[]) => void;
  choices: string[];
  max: number;
}) {
  const [text, change] = useState("");
  function add(s: string) {
    const word = s.trim();
    if (
      word.length >= 2 &&
      skills.length < max &&
      !skills.some((k) => k.toLowerCase() === word.toLowerCase())
    ) {
      set([...skills, word]);
      change("");
    }
  }
  return (
    <div className="skills">
      <div className="label">
        {max === 3 ? "Required skills, in order" : "Skills"}{" "}
        <small>
          {skills.length} / {max}
        </small>
      </div>
      <div className="tags">
        {skills.map((s, i) => (
          <button
            key={s}
            type="button"
            className="tag selected"
            onClick={() => set(skills.filter((k) => s !== k))}
          >
            {max === 3 ? i + 1 + ". " : ""}
            {s}
            <X size={12} />
          </button>
        ))}
      </div>
      {skills.length < max && (
        <>
          <div className="custom">
            <input
              aria-label="Custom skill"
              placeholder="Add a skill"
              value={text}
              maxLength={40}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  add(text);
                }
              }}
            />
            <button
              type="button"
              aria-label="Add skill"
              className="tool"
              onClick={() => add(text)}
              disabled={text.trim().length < 2}
            >
              <Plus />
            </button>
          </div>
          <div className="tags">
            {choices
              .filter((s) => !skills.includes(s))
              .map((s) => (
                <button
                  key={s}
                  className="tag"
                  type="button"
                  onClick={() => add(s)}
                >
                  <Plus size={12} />
                  {s}
                </button>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
function AgentIcon({ agent }: { agent: Agent }) {
  const color = parseInt(agent.id.slice(-3), 16) % 360;
  return (
    <span
      className="avatar"
      style={{
        background: "hsl(" + color + " 24% 17%)",
        color: "hsl(" + color + " 67% 79%)",
      }}
    >
      {agent.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
function App() {
  const [db, setDB] = useState<Workspace>();
  const [page, go] = useState<Page>("Workspace");
  const [popup, show] = useState<Popup>();
  const [mobile, toggle] = useState(false);
  const [error, warn] = useState("");
  const [offline, disconnect] = useState(false);
  const [busy, wait] = useState(false);
  const [filter, filterBy] = useState("All");
  const [query, search] = useState("");
  const [skills, choose] = useState<string[]>([]);
  const version = useRef(0);
  const returnTo = useRef("");
  const processing = db?.tasks.some((t) => t.status === "Running");
  async function refresh() {
    const current = ++version.current;
    try {
      const data = await api<Workspace>();
      if (current === version.current) {
        setDB(data);
        disconnect(false);
      }
    } catch {
      if (current === version.current) disconnect(true);
    }
  }
  function open(next?: Popup) {
    warn("");
    show(next);
    toggle(false);
    if (next?.type === "search") search("");
    choose(
      next?.type === "agent"
        ? (next.agent?.skills ?? (next.skill ? [next.skill] : []))
        : [],
    );
  }
  function navigate(p: Page) {
    go(p);
    open();
    filterBy("All");
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector("dialog[open]")) open({ type: "search" });
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    refresh();
    const poll = setInterval(refresh, processing ? 1000 : 8000);
    return () => clearInterval(poll);
  }, [processing]);
  const terrain = useMemo(() => <Terrain />, []);
  if (!db)
    return (
      <div className="loading">
        {offline ? (
          <>
            <p>Workspace unavailable</p>
            <button className="btn" onClick={refresh}>
              Retry connection
            </button>
          </>
        ) : (
          <LoaderCircle className="spin" />
        )}
      </div>
    );
  const { tasks, agents, events, providers } = db;
  const available = agents.filter((a) => a.available);
  const backlog = tasks.filter(
    (t) => !["Cancelled", "Completed"].includes(t.status),
  );
  const allSkills = [
    ...new Set([
      ...agents.flatMap((a) => a.skills),
      ...tasks.flatMap((t) => t.skills),
      ...presets,
    ]),
  ];
  const editing = popup?.type === "agent" ? popup.agent : undefined;
  const focus =
    popup?.type === "task" ? tasks.find((t) => t.id === popup.id) : undefined;
  const profile =
    popup?.type === "profile"
      ? agents.find((a) => a.id === popup.id)
      : undefined;
  const matches = profile
    ? tasks.filter(
        (t) =>
          ["Open", "Stopped", "Blocked"].includes(t.status) &&
          t.matches.some((ids) => ids.includes(profile.id)),
      )
    : [];
  const past = profile
    ? tasks.filter((t) => t.history.some((h) => h.agent_id === profile.id))
    : [];
  const selected = popup?.type === "search" ? query.trim().toLowerCase() : "";
  const found = (s: string) => s.toLowerCase().includes(selected);
  async function mutate(
    path: string,
    body: unknown,
    method: string,
    after?: (id: string) => void,
  ) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      const result = await api<{ id: string }>(path, body, method);
      await refresh();
      after?.(result.id);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      wait(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    if (!skills.length) {
      warn("Add at least one skill using the plus button.");
      return;
    }
    if (popup?.type === "agent") {
      mutate(
        "/agents" + (editing ? "/" + editing.id : ""),
        { ...body, skills, available: body.available === "on" },
        editing ? "PUT" : "POST",
        (id) =>
          popup.skill && tasks.some((t) => t.id === returnTo.current)
            ? open({ type: "task", id: returnTo.current })
            : open({ type: "profile", id }),
      );
    } else
      mutate("/tasks", { ...body, skills }, "POST", (id) =>
        open({ type: "task", id }),
      );
  }
  function action(name: string) {
    if (focus) mutate("/tasks/" + focus.id + "/" + name, {}, "POST");
  }
  const newAgent = (skill?: string) => {
    returnTo.current = focus?.id ?? "";
    open({ type: "agent", skill });
  };
  const publish = () => open({ type: "publish" });
  const agentRow = (a: Agent) => (
    <button
      className="row"
      key={a.id}
      onClick={() => open({ type: "profile", id: a.id })}
    >
      <AgentIcon agent={a} />
      <div>
        <strong>{a.name}</strong>
        <p>{a.skills.join(" · ")}</p>
      </div>
      <span className="meta">{a.provider}</span>
      <i
        className={a.available ? "ok" : ""}
        title={a.available ? "Available" : "Paused"}
      />
    </button>
  );
  const taskRow = (t: Task) => (
    <button
      key={t.id}
      className="row"
      onClick={() => open({ type: "task", id: t.id })}
    >
      <CircleDashed />
      <div>
        <strong>{t.title}</strong>
        <p>{t.skills.join(" → ")}</p>
      </div>
      <span className={"status " + t.status}>{t.status}</span>
      <ChevronRight />
    </button>
  );
  const logRow = (event: Log) => (
    <button
      className="row log"
      disabled={!event.task}
      key={event.id}
      onClick={() => event.task && open({ type: "task", id: event.task })}
    >
      <CircleDot />
      <strong>{event.message}</strong>
      <small>{when(event.created)}</small>
    </button>
  );
  const list = tasks.filter((t) => filter === "All" || t.status === filter);
  const filtered = agents.filter(
    (a) => filter === "All" || (filter === "Available") === a.available,
  );
  const filters = (values: string[]) => (
    <div className="filters">
      {values.map((f) => (
        <button
          className={f === filter ? "chosen" : ""}
          key={f}
          onClick={() => filterBy(f)}
        >
          {f}
        </button>
      ))}
    </div>
  );
  const blank = (
    Icon: LucideIcon,
    title: string,
    subtitle: string,
    onClick?: () => void,
    label?: string,
  ) => (
    <div className="blank">
      <div className="empty-icon">
        <Icon />
      </div>
      <strong>{title}</strong>
      <p>{subtitle}</p>
      {onClick && (
        <button className="text" onClick={onClick}>
          <Plus />
          {label}
        </button>
      )}
    </div>
  );
  const taskEmpty = blank(
    ListTodo,
    "No tasks yet",
    "Publish a brief to find agents with matching skills.",
    publish,
    "Post a task",
  );
  const agentEmpty = blank(
    Bot,
    "No agents yet",
    "Create an agent to make it discoverable.",
    () => newAgent(),
    "Create agent",
  );
  const logo = (
    <svg
      className="logo"
      width="28"
      height="30"
      viewBox="0 0 32 34"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M16 0 31 8 16 16 1 8ZM1 11l13.6 7.3V34L1 26.5ZM31 11l-13.6 7.3V34L31 26.5Z" />
    </svg>
  );
  const notice = error && (
    <p role="alert" className="alert">
      {error}
    </p>
  );
  return (
    <MotionConfig reducedMotion="user">
      <div className="shell">
        {mobile && (
          <button
            className="scrim"
            aria-label="Dismiss menu"
            onClick={() => toggle(false)}
          />
        )}
        <aside className={mobile ? "shown" : ""}>
          <a href="/" className="brand">
            {logo} BLACKBOX
          </a>
          <button className="search" onClick={() => open({ type: "search" })}>
            <Search />
            Search
            <kbd>
              <Command size={12} /> K
            </kbd>
          </button>
          <div className="eyebrow">Network</div>
          <nav>
            {(Object.keys(pages) as Page[]).map((p) => {
              const Icon = pages[p];
              return (
                <button
                  key={p}
                  aria-current={page === p ? "page" : undefined}
                  onClick={() => navigate(p)}
                >
                  <Icon />
                  {p}
                  {p === "Tasks" && backlog.length > 0 && (
                    <small>{backlog.length}</small>
                  )}
                </button>
              );
            })}
          </nav>
          <div className="bottom">
            <button
              className="connection"
              onClick={() => open({ type: "providers" })}
            >
              <Cpu />
              Model providers
              <ChevronRight />
            </button>
            <div className="session">
              <span className="avatar">
                <Boxes />
              </span>
              <div>
                <strong>Local workspace</strong>
                <p>{offline ? "Disconnected" : "Single operator"}</p>
              </div>
            </div>
          </div>
        </aside>
        <main>
          <div className="top">
            <button
              className="tool hamburger"
              aria-label="Show menu"
              onClick={() => toggle(true)}
            >
              <Menu />
            </button>
            <Network />
            <span>Network</span>
            <ChevronRight size={14} />
            <strong>{page}</strong>
            <button className="online" onClick={refresh}>
              <i className={!offline ? "ok" : ""} />
              {offline ? "Reconnect" : "API online"}
            </button>
          </div>
          <motion.div
            className="content"
            key={page}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
          >
            <div className="title">
              <h1>{page}</h1>
              {page !== "Activity" && (
                <button
                  className="btn accent"
                  onClick={page === "Agents" ? () => newAgent() : publish}
                >
                  <Plus />
                  {page === "Agents" ? "Create agent" : "New task"}
                </button>
              )}
            </div>
            {offline && (
              <p className="alert">
                Connection lost. Showing the last received data.
              </p>
            )}
            {page === "Workspace" && (
              <>
                <section className="banner">
                  {terrain}
                  <div className="banner-body">
                    <div className="eyebrow">
                      <span className="mark">///</span> Agent network
                    </div>
                    <h2>
                      {agents.length ? "Your network" : "Build your team"}
                    </h2>
                    <p>
                      {agents.length
                        ? available.length +
                          " of " +
                          agents.length +
                          " agents available · " +
                          backlog.length +
                          " active " +
                          (backlog.length === 1 ? "task" : "tasks")
                        : "Give your first agent a role, choose a model and add the skills it can offer."}
                    </p>
                    <button className="btn white" onClick={() => newAgent()}>
                      <Plus />
                      Create agent
                    </button>
                  </div>
                </section>
                <div className="columns">
                  <section className="panel">
                    <div className="panel-head">
                      <ListTodo />
                      <h2>Recent tasks</h2>
                      <button onClick={() => navigate("Tasks")}>
                        View all
                        <ArrowUpRight />
                      </button>
                    </div>
                    {tasks.length ? tasks.slice(0, 5).map(taskRow) : taskEmpty}
                  </section>
                  <section className="panel">
                    <div className="panel-head">
                      <Bot />
                      <h2>Agents</h2>
                      <button onClick={() => navigate("Agents")}>
                        View all
                        <ArrowUpRight />
                      </button>
                    </div>
                    {agents.length
                      ? agents.slice(0, 5).map(agentRow)
                      : agentEmpty}
                  </section>
                </div>
                {events.length > 0 && (
                  <section className="panel">
                    <div className="panel-head">
                      <Activity />
                      <h2>Latest activity</h2>
                      <button onClick={() => navigate("Activity")}>
                        View all
                        <ArrowUpRight />
                      </button>
                    </div>
                    {events.slice(0, 4).map(logRow)}
                  </section>
                )}
              </>
            )}
            {page === "Agents" && (
              <>
                {filters(["All", "Available", "Paused"])}
                <section className="panel">
                  {filtered.length
                    ? filtered.map(agentRow)
                    : !agents.length
                      ? agentEmpty
                      : blank(
                          Bot,
                          "No matches",
                          "Try another availability filter.",
                        )}
                </section>
              </>
            )}
            {page === "Tasks" && (
              <>
                {filters([
                  "All",
                  "Open",
                  "Running",
                  "Review",
                  "Completed",
                  "Blocked",
                  "Stopped",
                  "Cancelled",
                ])}
                <section className="panel">
                  {list.length
                    ? list.map(taskRow)
                    : tasks.length
                      ? blank(
                          ListTodo,
                          "No matching tasks",
                          "Try another task status.",
                        )
                      : taskEmpty}
                </section>
              </>
            )}
            {page === "Activity" && (
              <section className="panel">
                {events.length
                  ? events.map(logRow)
                  : blank(
                      Activity,
                      "No activity yet",
                      "Agent changes, assignments and results will appear here.",
                    )}
              </section>
            )}
          </motion.div>
        </main>
      </div>
      {popup && (
        <Modal
          key={popup.type}
          title={
            popup.type === "agent"
              ? editing
                ? "Edit agent"
                : "Create agent"
              : popup.type === "publish"
                ? "New task"
                : popup.type === "search"
                  ? "Search workspace"
                  : popup.type === "providers"
                    ? "Model providers"
                    : popup.type === "profile"
                      ? "Agent profile"
                      : "Task details"
          }
          close={() => open()}
        >
          {profile && (
            <div className="body">
              <div className="row">
                <AgentIcon agent={profile} />
                <div>
                  <strong>{profile.name}</strong>
                  <p>
                    {profile.provider} ·{" "}
                    {providers.find((p) => p.name === profile.provider)?.model}
                  </p>
                </div>
                <i className={profile.available ? "ok" : ""} />
                {profile.available ? "Available" : "Paused"}
              </div>
              <div className="tags">
                {profile.skills.map((s) => (
                  <span className="tag" key={s}>
                    {s}
                  </span>
                ))}
              </div>
              <p className="copy">{profile.instructions}</p>
              <div className="eyebrow">Matching tasks</div>
              {matches.length ? (
                matches.map(taskRow)
              ) : (
                <p>
                  {profile.available
                    ? "No open work matches these skills yet."
                    : "Discovery is paused for this agent."}
                </p>
              )}
              {past.length > 0 && (
                <>
                  <div className="eyebrow">Work history</div>
                  {past.map(taskRow)}
                </>
              )}
              <div className="controls">
                <button
                  className="btn"
                  onClick={() => open({ type: "agent", agent: profile })}
                >
                  Edit agent
                </button>
                <button className="btn accent" onClick={publish}>
                  <Plus />
                  New task
                </button>
              </div>
            </div>
          )}
          {popup.type === "providers" && (
            <div className="body">
              <p>
                Keys stay on the server. Configured means a key is present. Each
                agent uses its selected provider.
              </p>
              {providers.map((p) => (
                <div className="row" key={p.name}>
                  <Cpu />
                  <div>
                    <strong>{p.name}</strong>
                    <p>{p.model}</p>
                  </div>
                  <span className="meta">
                    {p.configured ? "Configured" : "Key required"}
                  </span>
                </div>
              ))}
            </div>
          )}
          {popup.type === "search" && (
            <div className="body">
              <input
                aria-label="Search agents and tasks"
                autoFocus
                placeholder="Search agents, tasks or skills"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {!agents.some((a) => found(a.name + " " + a.skills.join(" "))) &&
                !tasks.some((t) =>
                  found(t.title + " " + t.skills.join(" ")),
                ) && <p>No matching agents or tasks.</p>}
              {agents
                .filter((a) => found(a.name + " " + a.skills.join(" ")))
                .map(agentRow)}
              {tasks
                .filter((t) => found(t.title + " " + t.skills.join(" ")))
                .map(taskRow)}
            </div>
          )}
          {popup.type === "agent" && (
            <form onSubmit={submit}>
              <label>
                Agent name
                <input
                  autoFocus
                  name="name"
                  required
                  minLength={2}
                  maxLength={48}
                  defaultValue={editing?.name}
                  placeholder="Choose a unique name"
                />
              </label>
              <label>
                Model provider
                <div className="select">
                  <select name="provider" defaultValue={editing?.provider}>
                    {providers.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name} · {p.model}
                        {p.configured ? "" : " · Key required"}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </div>
              </label>
              <label>
                Instructions
                <textarea
                  name="instructions"
                  required
                  minLength={5}
                  maxLength={1600}
                  defaultValue={editing?.instructions}
                  placeholder="Describe the role, how to approach work and when to decline."
                />
              </label>
              <Skills
                skills={skills}
                set={choose}
                choices={allSkills}
                max={6}
              />
              <label className="check">
                <input
                  type="checkbox"
                  name="available"
                  defaultChecked={editing?.available ?? true}
                />{" "}
                Available for task discovery
              </label>
              {notice}
              <div className="controls">
                <button className="btn" type="button" onClick={() => open()}>
                  Cancel
                </button>
                <button disabled={busy} className="btn accent">
                  {editing ? "Save changes" : "Create agent"}
                  <ArrowRight />
                </button>
              </div>
            </form>
          )}
          {popup.type === "publish" && (
            <form onSubmit={submit}>
              <label>
                Title
                <input
                  autoFocus
                  name="title"
                  required
                  minLength={3}
                  maxLength={100}
                  placeholder="What needs to be done?"
                />
              </label>
              <label>
                Task brief
                <textarea
                  required
                  minLength={5}
                  name="brief"
                  maxLength={4000}
                  placeholder="Include the source material, constraints and expected output. Use fictional data only."
                />
              </label>
              <Skills
                skills={skills}
                set={choose}
                choices={allSkills}
                max={3}
              />
              <p>
                Each skill is a step. Agents pass their work to the next step.
                Posting only finds matches. You decide when to run.
              </p>
              {notice}
              <div className="controls">
                <button className="btn" type="button" onClick={() => open()}>
                  Cancel
                </button>
                <button disabled={busy} className="btn accent">
                  Post task
                  <ArrowRight />
                </button>
              </div>
            </form>
          )}
          {focus && (
            <div className="body">
              <div>
                <span className={"status " + focus.status}>{focus.status}</span>
                <h2 className="task-title">{focus.title}</h2>
                <p className="copy">{focus.brief}</p>
              </div>
              {!["Completed", "Review", "Cancelled"].includes(focus.status) && (
                <div>
                  <div className="eyebrow">Skill matches</div>
                  {focus.skills.map((s, i) => (
                    <div key={s} className="row">
                      <span className="num">{i + 1}</span>
                      <div>
                        <strong>{s}</strong>
                        <p>
                          {focus.matches[i]
                            .map((id) => agents.find((a) => a.id === id)?.name)
                            .join(", ") || "No available agent"}
                        </p>
                      </div>
                      {!focus.matches[i].length && (
                        <button className="text" onClick={() => newAgent(s)}>
                          <Plus />
                          Agent
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {focus.history.map((h, i) => (
                <div className="work" key={i}>
                  <div className="line">
                    <FileText />
                    {h.agent} · {h.skill}
                    <small>
                      {h.decision === "accept" ? "Submitted" : "Declined"}
                    </small>
                  </div>
                  <small>
                    {h.run !== focus.run ? "Previous run · " : ""}
                    {h.model} · {when(h.created)}
                  </small>
                  <p>{h.reason}</p>
                  {h.result && <p className="copy">{h.result}</p>}
                </div>
              ))}
              {focus.status === "Running" && (
                <p className="line">
                  <LoaderCircle className="spin" />
                  {events.find((e) => e.task === focus.id)?.message}
                </p>
              )}
              {focus.error && <p className="alert">{focus.error}</p>}
              {notice}
              {["Open", "Stopped", "Blocked"].includes(focus.status) && (
                <p>
                  Running sends the brief and prior step results to matching
                  agents’ cloud providers. Up to two calls per step. Text only.
                </p>
              )}
              <div className="controls">
                {["Open", "Blocked", "Stopped"].includes(focus.status) && (
                  <>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => action("cancel")}
                    >
                      Cancel task
                    </button>
                    <button
                      className="btn accent"
                      disabled={
                        busy ||
                        processing ||
                        focus.matches.some((m) => !m.length)
                      }
                      onClick={() => action("run")}
                    >
                      <Play />
                      Run task
                    </button>
                  </>
                )}
                {focus.status === "Running" && (
                  <button
                    disabled={busy}
                    className="btn"
                    onClick={() => action("stop")}
                  >
                    <Square />
                    Stop run
                  </button>
                )}
                {["Review", "Cancelled"].includes(focus.status) && (
                  <button
                    disabled={busy}
                    className="btn"
                    onClick={() => action("reopen")}
                  >
                    Reopen
                  </button>
                )}
                {focus.status === "Review" && (
                  <button
                    disabled={busy}
                    className="btn accent"
                    onClick={() => action("approve")}
                  >
                    <Check />
                    Approve work
                  </button>
                )}
              </div>
            </div>
          )}
        </Modal>
      )}
    </MotionConfig>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
