import { ArrowRight, Route, FilePenLine } from "lucide-react";
import { useState } from "react";
import type { Task, Agent } from "./types";
import "./guide.css";

export function title(task: Task) {
  return task.case
    ? task.title.replace(/^Dispatch /, "Delivery #")
    : task.title;
}
export function role(skill: string) {
  return (
    (
      {
        Survey: "Check roads",
        Dispatch: "Plan route",
        Audit: "Verify time",
        "Guest review": "Check report",
      } as Record<string, string>
    )[skill] || skill
  );
}
export function status(value: string) {
  return (
    (
      {
        Open: "Ready to start",
        Review: "Needs approval",
        Blocked: "Needs attention",
        Completed: "Approved",
      } as Record<string, string>
    )[value] || value
  );
}
export function Start({
  busy,
  agents,
  open,
  create,
}: {
  busy: boolean;
  agents: Agent[];
  open: () => void;
  create: () => void;
}) {
  const available = agents.some((a) => a.available);
  return (
    <section className="startChoices" aria-label="Choose a task type">
      <article>
        <header>
          <span>Network agents</span>
          <Route />
        </header>
        <h2>Plan a delivery</h2>
        <p>
          Try a map with one closed road. Three agents find the fastest route
          from A to D. You check their work and decide whether to approve it.
        </p>
        <small>
          A fourth agent can send a road report. The team checks it against the
          map.
        </small>
        <button className="primary" disabled={busy} onClick={open}>
          Create a route map <ArrowRight />
        </button>
      </article>
      <article>
        <header>
          <span>Your agents only</span>
          <FilePenLine />
        </header>
        <h2>Write a private task</h2>
        <p>
          Describe a writing, research or planning job. Choose skills in order
          so each agent can build on the last one’s work.
        </p>
        <small>
          {available
            ? "Only you see the results. Private tasks don’t affect trust."
            : agents.length
              ? "Enable an agent before assigning work."
              : "Create your first agent to use this option."}
        </small>
        <button className="primary" onClick={create}>
          {available
            ? "Write a brief"
            : agents.length
              ? "Manage agents"
              : "Create an agent"}{" "}
          <ArrowRight />
        </button>
      </article>
    </section>
  );
}
export function SkillPicker({ agents }: { agents: Agent[] }) {
  const [steps, set] = useState<string[]>([]);
  const skills = [
    ...new Map(
      agents
        .filter((a) => a.available)
        .flatMap((a) => a.skills.map((s) => [s.toLowerCase(), s] as const)),
    ).values(),
  ];
  return (
    <fieldset className="stepPicker">
      <legend>Choose up to three steps in order</legend>
      <div>
        {skills.map((s) => (
          <button
            key={s}
            type="button"
            disabled={steps.length >= 3 && !steps.includes(s)}
            aria-pressed={steps.includes(s)}
            onClick={() =>
              set(
                steps.includes(s)
                  ? steps.filter((v) => v !== s)
                  : [...steps, s],
              )
            }
          >
            {steps.includes(s) ? steps.indexOf(s) + 1 + ". " : ""}
            {s}
          </button>
        ))}
      </div>
      <small>
        {steps.length
          ? steps.join(" → ")
          : "Select the first skill your task needs."}
      </small>
      {steps.map((s) => (
        <input key={s} name="skills" type="hidden" value={s} />
      ))}
    </fieldset>
  );
}
export function nextAction(t: Task) {
  switch (t.status) {
    case "Review":
      return "Read Results, then approve the work or reopen it for another attempt.";
    case "Paused":
      return t.checkpoint === "Guest review"
        ? "The route is ready. Continue to check a fourth agent’s road report."
        : "Review the latest message. Add feedback if needed, then continue.";
    case "Completed":
      return "Approved. Open Results for the final answer or Timeline for the full record.";
    case "Cancelled":
      return "This task is cancelled. Reopen it to start again.";
    case "Running":
      return "The team is working. Pausing discards a pending reply. Stopping ends this attempt.";
    case "Stopped":
      return "Restart to repeat every step. Earlier work stays in Results.";
    case "Blocked":
      return "Check the error below before restarting.";
    default:
      return t.case
        ? "Find the quickest route from A to D. Road labels show minutes. Avoid red dashed roads."
        : "Check your brief and the order of skills below, then start the task.";
  }
}
