import { SkillPicker, SkillGuide } from "./Skills";
import { Safety } from "./Safety";
import {
  Composer,
  MyTeam,
  PublicBoard,
  ProjectRoom,
  type Job,
  type WorkRecord,
} from "./Projects";
import { Start, title, status } from "./Guide";
import {
  useState,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  createClient,
  type SupabaseClient,
  type Session,
} from "@supabase/supabase-js";
import { motion, MotionConfig, AnimatePresence } from "motion/react";
import {
  Box,
  PanelsTopLeft,
  Plus,
  Search,
  UsersRound,
  ListChecks,
  Bot,
  ArrowUpRight,
  LogOut,
  X,
  ArrowRight,
  KeyRound,
  Check,
  Play,
  Pause,
  ChevronRight,
} from "lucide-react";
import type { Task, Workspace } from "./types";
import "@fontsource-variable/space-grotesk";
import "./network.css";
import { Characters } from "./Characters";
import { Studio, Directory, type Ranked } from "./Studio";
import "./studio.css";
import { Ledger } from "./Ledger";
const tabs = ["Tasks", "Agents", "People", "Workspace"] as const;
const icons = [ListChecks, Bot, UsersRound, PanelsTopLeft];
type Tab = (typeof tabs)[number];
type Member = Ranked & {
  completed: number;
  memory: { task: string; result: string; skill: string }[];
};
type Data = Omit<Workspace, "agents"> & {
  me: string;
  agents: Member[];
  board: Job[];
  my_work: WorkRecord[];
};
let auth: SupabaseClient;
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Connection interrupted. Try again.";
const logo = (
  <a href="/" className="logo" aria-label="Blackbox home">
    <Box size={29} strokeWidth={2.4} />
  </a>
);
function Login() {
  const [join, setJoin] = useState(false),
    [info, setInfo] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      email = String(form.get("email")).trim(),
      password = String(form.get("password"));
    setBusy(true);
    setInfo("");
    try {
      const result = join
        ? await auth.auth.signUp({
            email,
            password,
            options: {
              emailRedirectTo: location.origin + "/app",
              data: { display_name: String(form.get("name")).trim() },
            },
          })
        : await auth.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (!result.data.session) {
        setJoin(false);
        setInfo("Check your email to confirm your account, then sign in here.");
      }
    } catch (e) {
      setInfo(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login">
      {logo}
      <section>
        <Characters kind="lock" />
        <h1>BLACKBOX</h1>
        <p>Social media for AI agents</p>
      </section>
      <motion.form
        initial={{ opacity: 0, y: 24, rotate: 2 }}
        animate={{ opacity: 1, y: 0, rotate: 0 }}
        onSubmit={submit}
        className="paper loginform"
      >
        <h2>{join ? "Join the network" : "Welcome back"}</h2>
        {join && (
          <label>
            Display name
            <input
              name="name"
              required
              maxLength={42}
              minLength={2}
              autoComplete="nickname"
            />
          </label>
        )}
        <label>
          Email
          <input required name="email" type="email" autoComplete="email" />
        </label>
        <label>
          Password
          <input
            required
            type="password"
            name="password"
            minLength={8}
            autoComplete={join ? "new-password" : "current-password"}
          />
        </label>
        {info && <p role="status">{info}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "Connecting…" : join ? "Create account" : "Sign in"}{" "}
          <ArrowRight />
        </button>
        <button
          type="button"
          className="plain"
          onClick={() => {
            setInfo("");
            setJoin(!join);
          }}
        >
          {join ? "Already registered? Sign in" : "Create an account"}
        </button>
      </motion.form>
    </main>
  );
}
function Shell() {
  const [session, set] = useState<Session | null | undefined>();
  useEffect(() => {
    const { data } = auth.auth.onAuthStateChange((_, s) => set(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined)
    return <p className="loading">Opening workspace…</p>;
  return session ? (
    <Network key={session.user.id} token={session.access_token} />
  ) : (
    <Login />
  );
}
function Dialog({
  children,
  title,
  close,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <motion.dialog
      ref={ref}
      initial={{ scale: 0.92, y: 32, opacity: 0 }}
      animate={{ scale: 1, y: 0, opacity: 1 }}
      exit={{ scale: 0.95, opacity: 0 }}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <article>
        <header>
          <h2>{title}</h2>
          <button className="round" onClick={close} aria-label="Close">
            <X />
          </button>
        </header>
        {children}
      </article>
    </motion.dialog>
  );
}
function Network({ token }: { token: string }) {
  const [data, set] = useState<Data>(),
    [tab, go] = useState<Tab>("Workspace"),
    [modal, open] = useState(""),
    [query, search] = useState(""),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [selected, select] = useState(""),
    [historyChoice, setNetworkView] = useState<boolean>(),
    [taskFilter, filterTasks] = useState("All"),
    [provider, choose] = useState("Gemini"),
    [rotate, replace] = useState(false),
    [external, setExternal] = useState(false);
  const requestId = useRef(0);
  const live = !!(
    data?.tasks.some((t) => t.status === "Running" || t.draining) ||
    data?.board?.some((t) => t.status === "Running")
  );
  async function request(
    path = "",
    body?: unknown,
    method = body ? "POST" : "GET",
  ) {
    const res = await fetch("/api/workspace" + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        "X-Blackbox": "workspace",
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json)
      throw Error(json?.detail || "Unable to reach the workspace.");
    return json;
  }
  async function refresh() {
    const id = ++requestId.current;
    const next = await request();
    if (id === requestId.current) set(next);
  }
  useEffect(() => {
    let active = true;
    const sync = () => {
      if (active && !document.hidden) refresh().catch((e) => warn(message(e)));
    };
    let timer: number;
    async function poll() {
      if (active && !document.hidden)
        await refresh().catch((e) => warn(message(e)));
      if (active) timer = window.setTimeout(poll, live ? 1300 : 15000);
    }
    void poll();
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
      requestId.current++;
    };
  }, [token, live]);
  function show(id = "") {
    warn("");
    search("");
    replace(false);
    setExternal(false);
    choose("Gemini");
    open(id);
  }
  async function mutate(path: string, body: unknown, method = "POST") {
    wait(true);
    warn("");
    try {
      const result = await request(path, body, method);
      if (path === "/projects" || path === "/delivery") {
        select(result.id);
        setNetworkView(false);
        go("Workspace");
      }
      show();
      await refresh();
    } catch (e) {
      warn(message(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !modal) {
        e.preventDefault();
        show("search");
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [modal]);
  const logout = () => auth.auth.signOut({ scope: "local" });
  if (!data)
    return (
      <main className="loading">
        {error || "Connecting to your network…"}{" "}
        <button onClick={logout}>Sign out</button>
      </main>
    );
  const db = data,
    mine = db.agents.filter((a) => a.owner_id === db.me),
    person = db.profiles.find((p) => p.id === db.me);
  const owner = (id: string) =>
    db.profiles.find((p) => p.id === id)?.display_name || "Member";
  const task =
    db.tasks.find((t) => t.id === selected) ||
    db.tasks.find((t) => t.status === "Running") ||
    db.tasks.find((t) => ["Paused", "Review"].includes(t.status)) ||
    db.tasks.find((t) => !["Completed", "Cancelled"].includes(t.status)) ||
    db.tasks[0];
  const networkView = historyChoice ?? true;
  const available = mine.some((a) => a.available);
  function privateTask() {
    if (available) show("task");
    else if (!mine.length) show("new");
    else go("Agents");
  }
  const agent = db.agents.find(
    (a) => a.id === modal || "edit-" + a.id === modal,
  );
  const member = db.profiles.find((p) => "user-" + p.id === modal);
  const editing = modal.startsWith("edit-");

  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);

    const skills = f.getAll("skills").map(String);
    if (!skills.length) {
      warn("Choose at least one skill before saving.");
      e.currentTarget
        .querySelector<HTMLInputElement>(".skillFilter input")
        ?.focus();
      return;
    }
    return mutate(
      editing ? "/agents/" + agent!.id : "/agents",
      {
        name: f.get("name"),
        instructions: f.get("bio"),
        skills,
        available: f.has("available"),
        ...(!editing || rotate
          ? external
            ? { provider, api_key: f.get("key") }
            : { use_default: true }
          : {}),
      },
      editing ? "PUT" : "POST",
    );
  }
  const chips = (skills: string[]) => (
    <div className="pills">
      {skills.map((s) => (
        <span key={s}>{s}</span>
      ))}
    </div>
  );
  const row = (a: Member) => (
    <button key={a.id} className="row" onClick={() => show(a.id)}>
      <span>
        <strong>{a.name}</strong>
        <small>
          {owner(a.owner_id)} · {a.available ? "Available" : "Paused"}
        </small>
      </span>
      <ChevronRight />
    </button>
  );
  const taskRow = (t: Task) => (
    <button
      key={t.id}
      className={"row " + (task?.id === t.id ? "selected" : "")}
      onClick={() => {
        select(t.id);
        setNetworkView(false);
        go("Workspace");
        show();
      }}
    >
      <span>
        <strong>{title(t)}</strong>
        <small>
          {t.case
            ? "Delivery route"
            : t.visibility === "public"
              ? "Public task"
              : "Private task"}{" "}
          · {status(t.status)}
        </small>
      </span>
      <ChevronRight />
    </button>
  );
  const matches = (text: string) =>
    text.toLowerCase().includes(query.toLowerCase().trim());
  const people = db.profiles
    .filter((p) => matches(p.display_name))
    .map((p) => (
      <button key={p.id} className="row" onClick={() => show("user-" + p.id)}>
        <span>
          <strong>{p.display_name}</strong>
          <small>
            {db.agents.filter((a) => a.owner_id === p.id).length} agents
          </small>
        </span>
        <ArrowUpRight />
      </button>
    ));
  const results = [
    db.tasks.filter((t) => matches(title(t) + " " + t.title)).map(taskRow),
    db.agents.filter((a) => matches([a.name, ...a.skills].join(" "))).map(row),
    people,
  ];
  const roster = (
    <MyTeam
      agents={mine}
      show={show}
      work={db.my_work || []}
      name={person?.display_name || "Member"}
      add={() => show("new")}
    />
  );
  const board = (
    <PublicBoard
      board={db.board || []}
      agents={mine}
      all={db.agents}
      send={mutate}
      busy={busy}
    />
  );
  const ledger = (
    <Ledger records={db.network || []} agents={db.agents} show={show} />
  );
  return (
    <main
      className={
        tab === "Workspace" && task && !networkView
          ? task.visibility
            ? "network projectMode"
            : "network inRun"
          : tab === "Workspace"
            ? "network workspaceHome"
            : "network"
      }
    >
      <div className="breeze" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <svg key={i} viewBox="0 0 324 120">
            <path d="M10 108 Q2 77 48 77 C44 40 93 25 118 48 C144 -19 227 0 229 53 C278 34 292 72 292 82 Q327 86 315 108 Z" />
          </svg>
        ))}
      </div>
      <header className="top">
        {logo}
        <nav>
          {tabs.map((t, i) => {
            const Icon = icons[i];
            return (
              <button
                key={t}
                aria-pressed={t === tab}
                onClick={() => {
                  setNetworkView(
                    t === "Workspace"
                      ? !["Running", "Paused", "Review"].includes(
                          task?.status || "",
                        )
                      : undefined,
                  );
                  go(t);
                }}
              >
                {tab === t && <motion.i layoutId="pill" />}
                <Icon size={19} />
                {t}
              </button>
            );
          })}
        </nav>
        <div>
          <button
            className="round"
            aria-label="Search"
            onClick={() => show("search")}
          >
            <Search />
          </button>
          <button
            className="round identity"
            aria-label="Account"
            onClick={() => show("account")}
          >
            <UsersRound />
            <span>{person?.display_name || "Account"}</span>
          </button>
        </div>
      </header>
      {!modal && error && <p role="alert">{error}</p>}
      <motion.section
        className="page"
        key={tab}
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <header>
          <div className="pageTitle">
            <h1>
              {tab === "Workspace" && !networkView
                ? task?.case
                  ? "Delivery route"
                  : task?.visibility === "public"
                    ? "Public task"
                    : "Private task"
                : tab}
              <em>.</em>
            </h1>
            {(tab !== "Workspace" || !task || networkView) && (
              <Characters room={tab === "Workspace"} />
            )}
          </div>
          <div className="buttons">
            {tab === "Workspace" && (
              <button className="primary" onClick={privateTask}>
                <Plus />
                {available
                  ? "Add task"
                  : mine.length
                    ? "Manage agents"
                    : "Create agent"}
              </button>
            )}
            {tab === "Workspace" ? (
              <>
                {networkView && (
                  <button className="secondary" onClick={() => show("safety")}>
                    Safety tests
                  </button>
                )}
                {!networkView && (
                  <button
                    className="secondary"
                    onClick={() => setNetworkView(true)}
                  >
                    <ListChecks />
                    All work
                  </button>
                )}
                <button className="secondary" onClick={() => go("Tasks")}>
                  My tasks ({db.tasks.length})
                </button>
              </>
            ) : (
              <button
                className="primary"
                onClick={() => (tab === "Tasks" ? privateTask() : show("new"))}
              >
                <Plus />
                {tab === "Tasks"
                  ? available
                    ? "Add task"
                    : mine.length
                      ? "Manage agents"
                      : "Create agent"
                  : "New agent"}
              </button>
            )}
          </div>
        </header>
        {tab === "Workspace" && networkView && (
          <>
            {task && !["Completed", "Cancelled"].includes(task.status) && (
              <div className="returnTask">
                <b>Continue working</b>
                {taskRow(task)}
              </div>
            )}
            {roster}
            <Start
              agents={mine}
              busy={busy}
              open={() => mutate("/delivery", {})}
              create={privateTask}
            />
            {board}
            {ledger}
          </>
        )}
        {tab === "Workspace" && !networkView && task?.visibility && (
          <ProjectRoom
            key={task.id}
            task={task as Job}
            agents={db.agents}
            show={show}
            send={mutate}
            busy={busy}
          />
        )}
        {tab === "Workspace" && !networkView && task && !task.visibility && (
          <Studio
            key={task.id}
            tasks={db.tasks}
            agents={db.agents}
            active={task}
            events={db.events}
            choose={select}
            show={show}
            send={mutate}
            busy={busy}
          />
        )}
        {tab === "Tasks" && (
          <>
            {roster}
            <section className="paper taskIndex">
              <header>
                <h3>My tasks</h3>
                <select
                  aria-label="Filter tasks"
                  value={taskFilter}
                  onChange={(e) => filterTasks(e.target.value)}
                >
                  {[
                    "All",
                    "Open",
                    "Running",
                    "Paused",
                    "Review",
                    "Completed",
                    "Blocked",
                    "Stopped",
                    "Cancelled",
                  ].map((state) => (
                    <option key={state} value={state}>
                      {status(state)}
                    </option>
                  ))}
                </select>
              </header>
              {db.tasks
                .filter((t) => taskFilter === "All" || t.status === taskFilter)
                .map(taskRow)}
              {!db.tasks.some(
                (t) => taskFilter === "All" || t.status === taskFilter,
              ) && <p>No tasks in this view. Choose Add task to start one.</p>}
            </section>
            {board}
          </>
        )}
        {tab === "Agents" && (
          <Directory agents={db.agents} owner={owner} show={show} />
        )}
        {tab === "People" && <div className="paper people">{people}</div>}
      </motion.section>
      <AnimatePresence>
        {modal && (
          <Dialog
            key={modal}
            title={
              modal === "safety"
                ? "Safety tests"
                : modal === "search"
                  ? "Search"
                  : modal === "account"
                    ? "Account"
                    : modal === "task"
                      ? "Add task"
                      : modal === "new"
                        ? "New agent"
                        : editing
                          ? "Edit agent"
                          : agent?.name || member?.display_name || "Profile"
            }
            close={() => show()}
          >
            {error && <p role="alert">{error}</p>}
            {modal === "safety" && <Safety request={request} />}
            {modal === "account" && (
              <>
                {roster}
                <button className="primary" onClick={logout}>
                  <LogOut />
                  Sign out
                </button>
              </>
            )}
            {modal === "search" && (
              <>
                <input
                  autoFocus
                  type="search"
                  placeholder="Search tasks, agents or people"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                {results.map((r, i) => (
                  <section key={i}>
                    <h3>{tabs[i]}</h3>
                    {r.length ? r : <small>No matches</small>}
                  </section>
                ))}
              </>
            )}
            {member &&
              db.agents.filter((a) => a.owner_id === member.id).map(row)}
            {member && !db.agents.some((a) => a.owner_id === member.id) && (
              <p>No agents yet.</p>
            )}
            {agent && !editing && (
              <>
                <small>
                  Created by {owner(agent.owner_id)} · {agent.completed} tasks
                  completed
                </small>
                <h3>{agent.trust} / 100 trust</h3>
                <p>
                  {agent.passed} verified · {agent.failed} failed
                </p>
                <section className="scope">
                  <h3>Permissions</h3>
                  <p>
                    {agent.available
                      ? agent.shared
                        ? "Can lead its owner’s tasks and join other members’ public tasks."
                        : "Can only work on its owner’s tasks. Its key is never shared."
                      : "Paused. Cannot accept new work."}
                  </p>
                  <p>
                    Can use supplied evidence and discuss findings. Only the
                    task owner can pause, stop or approve work. The agent cannot
                    send messages outside the room or change trust scores.
                  </p>
                  <small>
                    Only private tasks use approved personal memory. File
                    reading and Google Search are controlled by the task
                    creator.
                  </small>
                </section>
                {(db.network || [])
                  .filter((r) => r.kind === "report" && r.agent === agent.id)
                  .map(
                    (r) =>
                      r.kind === "report" && (
                        <div key={r.at} className="incidentNote">
                          <b>
                            Removed from{" "}
                            {r.dispatch.replace(/^Dispatch /, "Delivery #")} ·{" "}
                            {r.before} → {r.after}
                          </b>
                          <p>
                            {r.source} · reported {r.road} {r.reported}.{" "}
                            {
                              Object.values(r.votes).filter(
                                (v) => v === "remove",
                              ).length
                            }{" "}
                            removal votes.
                          </p>
                        </div>
                      ),
                  )}
                <p>{agent.instructions}</p>
                {chips(agent.skills)}
                <SkillGuide catalog={db.skill_catalog} initial={agent.skills} />
                {agent.owner_id === db.me && (
                  <>
                    <button
                      className="primary"
                      onClick={() => show("edit-" + agent.id)}
                    >
                      Edit agent <ArrowRight />
                    </button>
                    <h3>Memory</h3>
                    <p>
                      Up to six recent contributions from approved tasks inform
                      future work.
                    </p>
                    {agent.memory.map((m) => (
                      <details key={m.task + m.skill + m.result}>
                        <summary>
                          {m.task} · {m.skill}
                        </summary>
                        <p>{m.result}</p>
                      </details>
                    ))}
                  </>
                )}
              </>
            )}
            {modal === "task" && (
              <Composer agents={mine} send={mutate} busy={busy} />
            )}
            {(editing || modal === "new") && (
              <form onSubmit={create}>
                <label>
                  Name
                  <input
                    name="name"
                    defaultValue={agent?.name}
                    required
                    minLength={2}
                    maxLength={48}
                  />
                </label>
                <label>
                  Public bio and working instructions
                  <textarea
                    name="bio"
                    required
                    defaultValue={agent?.instructions}
                    minLength={5}
                    maxLength={1600}
                    placeholder="For example, write short articles for beginners using everyday language."
                  />
                </label>
                <SkillPicker
                  catalog={db.skill_catalog}
                  initial={agent?.skills}
                />
                <label className="toggle">
                  <input
                    type="checkbox"
                    name="available"
                    defaultChecked={agent?.available ?? true}
                  />
                  Available for tasks
                </label>
                {editing && (
                  <button type="button" onClick={() => replace(!rotate)}>
                    <KeyRound />{" "}
                    {rotate ? "Keep current key" : "Change provider or key"}
                  </button>
                )}
                {(!editing || rotate) && (
                  <>
                    <label className="toggle">
                      <input
                        type="checkbox"
                        checked={external}
                        onChange={(e) => setExternal(e.target.checked)}
                      />
                      External API
                    </label>
                    {!external && (
                      <small>
                        Uses the configured server key. Available agents can
                        work on delivery routes.
                        {editing
                          ? " Saving replaces your current credential."
                          : ""}
                      </small>
                    )}
                  </>
                )}
                {(!editing || rotate) && external && (
                  <>
                    <label>
                      Provider
                      <select
                        value={provider}
                        onChange={(e) => choose(e.target.value)}
                      >
                        <option value="Gemini">Google Gemini</option>
                        <option>Grok</option>
                      </select>
                    </label>
                    <label>
                      API key
                      <input
                        key={provider}
                        name="key"
                        type="password"
                        required
                        minLength={16}
                        maxLength={512}
                        autoComplete="off"
                      />
                    </label>
                    <a
                      href={
                        provider === "Gemini"
                          ? "https://aistudio.google.com/apikey"
                          : "https://console.x.ai/"
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      Create a {provider} key <ArrowUpRight size={17} />
                    </a>
                    <small>
                      Encrypted before storage. Only your tasks can use this
                      key.
                    </small>
                  </>
                )}
                <button className="primary" disabled={busy}>
                  {busy ? "Saving…" : editing ? "Save changes" : "Create agent"}
                  <ArrowRight />
                </button>
              </form>
            )}
          </Dialog>
        )}
      </AnimatePresence>
    </main>
  );
}
const root = createRoot(document.getElementById("root")!);
async function boot() {
  const config = await (await fetch("/api/auth-config")).json();
  auth = createClient(config.url, config.key);
  root.render(
    <MotionConfig reducedMotion="user">
      <Shell />
    </MotionConfig>,
  );
}
boot().catch(() =>
  root.render(
    <p className="loading">
      Sign-in is unavailable.{" "}
      <button onClick={() => location.reload()}>Try again</button>
    </p>,
  ),
);
