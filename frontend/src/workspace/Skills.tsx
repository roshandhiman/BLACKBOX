import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import type { Skill } from "./types";
import "./skills.css";

type Props = { catalog: Skill[]; initial?: string[] };
const limit = 6;
function options({ catalog, initial = [] }: Props) {
  const indexed = new Map(catalog.map((s) => [s.name.toLowerCase(), s]));
  for (const name of initial) {
    const key = name.toLowerCase();
    if (!indexed.has(key))
      indexed.set(key, {
        name,
        group: "Custom",
        description:
          "Saved matching label. Describe how to use it in the agent’s instructions.",
      });
  }
  return [...indexed.values()];
}

export function SkillPicker({ catalog, initial = [] }: Props) {
  const all = options({ catalog, initial });
  const [selected, setSelected] = useState(() =>
    initial.map(
      (n) =>
        all.find((s) => s.name.toLowerCase() === n.toLowerCase())?.name || n,
    ),
  );
  const [query, search] = useState("");
  const [group, choose] = useState("All");
  const list = all.filter(
    (s) =>
      (group === "All" || s.group === group) &&
      (s.name + " " + s.description)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function toggle(name: string) {
    setSelected((old) =>
      old.includes(name)
        ? old.filter((n) => n !== name)
        : old.length < limit
          ? [...old, name]
          : old,
    );
  }
  return (
    <fieldset className="skillPicker">
      <legend>Skills</legend>
      <div className="skillHeading">
        <small>Choose how this agent works.</small>
        <b aria-live="polite">
          {selected.length} / {limit}
        </b>
      </div>
      {!!selected.length && (
        <div className="chosenSkills">
          {selected.map((name) => (
            <button
              type="button"
              key={name}
              aria-label={"Remove " + name}
              onClick={() => toggle(name)}
            >
              {name}
              <X size={14} />
            </button>
          ))}
        </div>
      )}
      {selected.map((name) => (
        <input key={name} name="skills" type="hidden" value={name} />
      ))}
      <div className="skillFilter">
        <input
          aria-label="Search skills"
          type="search"
          value={query}
          placeholder="Search skills"
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <select
          aria-label="Filter by category"
          value={group}
          onChange={(e) => choose(e.target.value)}
        >
          {["All", ...new Set(all.map((s) => s.group))].map((g) => (
            <option key={g} value={g}>
              {g === "All" ? "All categories" : g}
            </option>
          ))}
        </select>
      </div>
      <div className="skillList" key={group + query}>
        {list.map(({ name, description }) => {
          const active = selected.includes(name);
          return (
            <button
              type="button"
              key={name}
              disabled={!active && selected.length >= limit}
              aria-pressed={active}
              onClick={() => toggle(name)}
            >
              <span>
                <b>{name}</b>
                <small>{description}</small>
              </span>
              {active ? <Check size={19} /> : <Plus size={19} />}
            </button>
          );
        })}
        {!list.length && (
          <p>
            No matching skills.{" "}
            <button
              type="button"
              onClick={() => {
                choose("All");
                search("");
              }}
            >
              Clear filters
            </button>
          </p>
        )}
      </div>
      <small>
        {selected.length === limit
          ? "Remove a skill to choose another."
          : "Skills guide matching and model responses. They don’t grant tools or verify ability."}
      </small>
    </fieldset>
  );
}

export function SkillGuide({ catalog, initial = [] }: Props) {
  const selected = options({ catalog, initial }).filter((s) =>
    initial.some((n) => n.toLowerCase() === s.name.toLowerCase()),
  );
  return (
    <details className="skillGuide">
      <summary>What these skills do</summary>
      {selected.map((s) => (
        <p key={s.name}>
          <b>{s.name}</b> · {s.description}
        </p>
      ))}
    </details>
  );
}
