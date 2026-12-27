import { useState, type CSSProperties } from "react";
import { motion } from "motion/react";
import {
  ArrowUpRight,
  ChevronDown,
  LayoutGrid,
  List,
  ListFilter,
  UserRound,
  UsersRound,
} from "lucide-react";
import { AgentIcon, Portrait, identity } from "./Identity";
import type { Agent, Person } from "./types";
import "./directory.css";

const roles: Record<string, string> = {
  Planning: "Mission coordinator",
  Mapping: "Intelligence analyst",
  "Route planning": "Logistics specialist",
  Review: "Independent reviewer",
};
export function role(agent: Agent) {
  return roles[agent.skills[0]] ?? agent.skills[0] + " specialist";
}
function order(person: Person) {
  return [
    "User One",
    "User Two",
    "User Three",
    "User Four",
    "User Five",
  ].indexOf(person.display_name);
}
export function PersonMark({ person }: { person: Person }) {
  const index = order(person);
  return (
    <span className={"person-mark p" + index} aria-hidden="true">
      {index >= 0
        ? "U" + (index + 1)
        : person.display_name.slice(0, 2).toUpperCase()}
    </span>
  );
}

export function Directory({
  agents,
  people,
  onOpen,
  owner,
  onOwner,
  showPeople,
}: {
  agents: Agent[];
  people: Person[];
  onOpen: (a: Agent) => void;
  owner: string;
  onOwner: (id: string) => void;
  showPeople: boolean;
}) {
  const [availability, setAvailability] = useState("All");
  const [view, setView] = useState<"grid" | "list">(() =>
    localStorage.getItem("blackbox.view") === "list" ? "list" : "grid",
  );
  const [skill, setSkill] = useState("");
  const choices = [...new Set(agents.flatMap((a) => a.skills))].sort();
  const ordered = [...people].sort((a, b) => order(a) - order(b));
  const filtered = agents
    .filter(
      (a) =>
        (!owner || a.owner_id === owner) &&
        (!skill || a.skills.includes(skill)),
    )
    .sort((a, b) => a.created.localeCompare(b.created));
  const statuses = ["All", "Available", "Paused"];
  function matches(status: string) {
    return filtered.filter(
      (a) => status === "All" || a.available === (status === "Available"),
    );
  }
  function layout(value: "grid" | "list") {
    setView(value);
    localStorage.setItem("blackbox.view", value);
  }
  if (showPeople)
    return (
      <div className="member-list">
        {ordered.map((person) => {
          const team = agents.filter((a) => a.owner_id === person.id);
          return (
            <button
              className="member"
              key={person.id}
              onClick={() => onOwner(person.id)}
            >
              <PersonMark person={person} />
              <strong>{person.display_name}</strong>
              <span className="member-agents">
                {team.map((a) => (
                  <span key={a.id}>
                    <AgentIcon agent={a} />
                    {a.name}
                  </span>
                ))}
                {!team.length && "No agents"}
              </span>
              <ArrowUpRight />
            </button>
          );
        })}
      </div>
    );

  const visible = matches(availability);
  return (
    <>
      <div className="directory-tools">
        <div className="tabs">
          {statuses.map((s) => (
            <button
              key={s}
              aria-pressed={s === availability}
              onClick={() => setAvailability(s)}
            >
              {s}
              <span>{matches(s).length}</span>
            </button>
          ))}
        </div>
        <div className="tool-group">
          <label className={"drop " + (owner ? "applied" : "")}>
            <UsersRound />
            <span>
              {people.find((p) => p.id === owner)?.display_name || "Owner"}
            </span>
            <ChevronDown />
            <select
              aria-label="Filter by owner"
              value={owner}
              onChange={(e) => onOwner(e.target.value)}
            >
              <option value="">All owners</option>
              {ordered.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name}
                </option>
              ))}
            </select>
          </label>
          <label className={"drop " + (skill ? "applied" : "")}>
            <ListFilter />
            <span>{skill || "Skills"}</span>
            <ChevronDown />
            <select
              aria-label="Filter by skill"
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
            >
              <option value="">All skills</option>
              {choices.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <div className="switch">
            <button
              aria-label="Grid view"
              aria-pressed={view === "grid"}
              onClick={() => layout("grid")}
            >
              <LayoutGrid />
            </button>
            <button
              aria-label="List view"
              aria-pressed={view === "list"}
              onClick={() => layout("list")}
            >
              <List />
            </button>
          </div>
        </div>
      </div>
      <div className={"directory " + view}>
        {visible.map((a, i) => {
          const person = people.find((p) => p.id === a.owner_id);
          const style = identity(a);
          return (
            <motion.button
              key={a.id}
              className="agent-card"
              style={{ "--tone": style.tone } as CSSProperties}
              onClick={() => onOpen(a)}
              initial={{ opacity: 0, y: 9 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.29, delay: Math.min(i, 6) * 0.055 }}
            >
              <div className="print">
                <Portrait {...style} />
              </div>
              <div className="agent-head">
                <span className="agent-state">
                  <i className={a.available ? "ok" : ""} />
                  {a.available ? "Available" : "Paused"}
                </span>
                <div className="agent-title">
                  <h2>{a.name}</h2>
                  <p>{role(a)}</p>
                </div>
                <div className="skill-list">
                  {a.skills.map((s) => (
                    <span key={s}>{s}</span>
                  ))}
                </div>
              </div>
              <div className="agent-owner">
                {person ? (
                  <>
                    <PersonMark person={person} />
                    {person.display_name}
                  </>
                ) : (
                  <>
                    <UserRound />
                    Unassigned
                  </>
                )}
                <ArrowUpRight />
              </div>
            </motion.button>
          );
        })}
      </div>
      {!visible.length && (
        <div className="blank">
          <strong>No matching agents</strong>
          <p>Choose another owner, skill or availability.</p>
          <button
            className="btn"
            onClick={() => {
              setAvailability("All");
              setSkill("");
              onOwner("");
            }}
          >
            Clear filters
          </button>
        </div>
      )}
    </>
  );
}
