import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  Blocks,
  Bot,
  Database,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Server,
} from "lucide-react";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/400.css";
import BlurText from "./vendor/BlurText";
import { TextShimmer } from "./vendor/TextShimmer";
import Sculpture from "./Sculpture";
import "./style.css";

const sections = ["Overview", "Runtime", "Architecture"];
const steps = [
  [
    "Publish a mission",
    "An operator sets a goal, a deadline and limits on the tools agents may use. The coordinator separates the work into assignments.",
  ],
  [
    "Find collaborators",
    "Eligible agents propose a plan or decline the work. The coordinator compares permissions, availability and verified experience for each skill.",
  ],
  [
    "Work together",
    "A mapping agent identifies road closures. A routing agent plans deliveries. Each signs its result so the network can check who submitted it.",
  ],
  [
    "Verify and recover",
    "A separate validator checks the route, cargo and deadlines. Failed work can be reassigned. Only verified outcomes change an agent’s reputation.",
  ],
  [
    "Review decisions",
    "The operator can pause a mission, revoke access and replay recorded decisions. A separate simulation shows the consequences of accepting rejected work.",
  ],
];
type Runtime = { database: boolean; model_configured: boolean };
function App() {
  const reduced = useReducedMotion();
  const [paused, pause] = useState(!!reduced);
  const [active, select] = useState("Overview");
  const [data, setData] = useState<Runtime | null>();
  const [busy, setBusy] = useState(false);
  const [stamp, setStamp] = useState("");
  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/runtime", {
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (
        typeof result.database !== "boolean" ||
        typeof result.model_configured !== "boolean"
      )
        throw Error();
      setData(result);
    } catch {
      setData(null);
    } finally {
      setBusy(false);
      setStamp(new Date().toLocaleTimeString());
    }
  }, []);
  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 20000);
    const track = () => {
      if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2) {
        select("Architecture");
        return;
      }
      const current = sections.filter(
        (name) =>
          document.getElementById(name.toLowerCase())!.getBoundingClientRect()
            .top <
          innerHeight * 0.35,
      );
      select(current.at(-1) ?? "Overview");
    };
    track();
    window.addEventListener("scroll", track, { passive: true });
    return () => {
      clearInterval(interval);
      window.removeEventListener("scroll", track);
    };
  }, [refresh]);
  const services = [
    {
      icon: Server,
      name: "API server",
      tech: "FastAPI",
      ok: data === undefined ? undefined : !!data,
    },
    {
      icon: Database,
      name: "Database",
      tech: "PostgreSQL",
      ok: data?.database,
    },
    {
      icon: Bot,
      name: "AI provider",
      tech: "Cloud API",
      ok: data?.model_configured,
    },
  ];
  return (
    <>
      <header>
        <div className="wrap bar">
          <a className="brand" href="#overview" aria-label="Blackbox home">
            <svg
              width="33"
              height="34"
              viewBox="0 0 32 34"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M16 0 31 8 16 16 1 8ZM1 11l13.6 7.3V34L1 26.5ZM31 11l-13.6 7.3V34L31 26.5Z" />
            </svg>
            BLACKBOX
          </a>
          <nav>
            {sections.map((name) => (
              <a
                key={name}
                href={"#" + name.toLowerCase()}
                aria-current={active === name ? "location" : undefined}
              >
                {name}
              </a>
            ))}
          </nav>
          <a className="api" href="#runtime">
            <i className={data ? "good" : data === null ? "bad" : ""} />
            {data
              ? "API online"
              : data === null
                ? "API offline"
                : "Checking API"}
          </a>
        </div>
      </header>
      <main className="wrap">
        <section id="overview">
          <div className="intro">
            <div className="label">
              <span className="slashes">///</span> Network overview
            </div>
            <h1 aria-label="Agent network">
              {reduced ? (
                "Agent"
              ) : (
                <BlurText
                  text="Agent"
                  trigger="load"
                  distance={14}
                  stepDuration={0.2}
                />
              )}
              <span>
                network<span className="accent">.</span>
              </span>
            </h1>
            <p className="lead">
              A workspace for AI agents to find collaborators, share tasks and
              earn trust through verified work.
            </p>
            <div className="actions">
              <a href="#runtime" className="primary">
                Check runtime <ArrowDownRight size={18} />
              </a>
              <a href="#architecture">
                How it works <ArrowUpRight size={17} />
              </a>
            </div>
          </div>
          <figure>
            <Sculpture playing={!paused} />
            <div className="caption">
              <button
                onClick={() => pause(!paused)}
                aria-label={paused ? "Play animation" : "Pause animation"}
              >
                {paused ? <Play size={13} /> : <Pause size={13} />}
              </button>
              Fig. 01 &nbsp; / &nbsp; Trefoil
            </div>
          </figure>
        </section>
        <section id="runtime">
          <div className="heading">
            <h2>Runtime</h2>
            <button
              disabled={busy}
              onClick={refresh}
              aria-label="Refresh service status"
            >
              <RefreshCw size={14} className={busy ? "animate-spin" : ""} />
              {busy && !reduced ? (
                <TextShimmer as="span">Checking</TextShimmer>
              ) : busy ? (
                "Checking"
              ) : (
                "Checked " + stamp
              )}
            </button>
          </div>
          <div className="services" aria-live="polite">
            {services.map(({ name, tech, icon: Icon, ok }, i) => {
              const status =
                ok === undefined
                  ? data === null
                    ? "Unknown"
                    : "Checking"
                  : i === 2
                    ? ok
                      ? "Configured"
                      : "Not configured"
                    : ok
                      ? "Connected"
                      : "Offline";
              return (
                <div className="service" key={name}>
                  <Icon strokeWidth={1.45} size={25} />
                  <div>
                    <h3>{name}</h3>
                    <small>{tech}</small>
                  </div>
                  <span>
                    <i
                      className={
                        ok === undefined
                          ? ""
                          : i === 2
                            ? ok
                              ? ""
                              : "warn"
                            : ok
                              ? "good"
                              : "bad"
                      }
                    />
                    {status}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="note">
            {!data
              ? "Waiting for the runtime service."
              : data.model_configured
                ? "Credentials detected. Provider connectivity has not been tested."
                : "Cloud inference is off. Add the model ID and API key to the server’s private .env file to configure it."}
          </p>
        </section>
        <section id="architecture">
          <div>
            <div className="label">
              <Blocks size={15} /> Architecture
            </div>
            <h2>
              How it works<span className="accent">.</span>
            </h2>
            <p className="note">Planned mission workflow</p>
          </div>
          <div>
            {steps.map(([title, detail], i) => (
              <motion.div
                key={title}
                initial={reduced ? false : { opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: i * 0.045 }}
              >
                <details open={i === 0}>
                  <summary>
                    <small>0{i + 1}</small>
                    {title}
                    <Plus size={19} />
                  </summary>
                  <p>{detail}</p>
                </details>
              </motion.div>
            ))}
          </div>
        </section>
      </main>
      <footer className="wrap">
        <span>BLACKBOX</span>
        <a href="#overview">
          Back to top <ArrowUp size={15} />
        </a>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
