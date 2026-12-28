import { motion } from "motion/react";
import type { Message, Task } from "./types";
import { role } from "./Guide";

export function conversation(messages: Message[]) {
  return messages.filter(
    (m) => !["created", "state", "call", "joined", "exercise"].includes(m.kind),
  );
}
export function voteText(v?: string) {
  return v === "remove"
    ? "Remove from this task"
    : v === "keep"
      ? "Keep on team"
      : "No vote";
}
export function MessageCard({ task, m }: { task: Task; m: Message }) {
  const row = m.call ? task.history.find((r) => r.call === m.call) : undefined;
  const incident = task.run ? task.incidents?.[task.run] : undefined;
  const skill = row ? (task.case ? role(row.skill) : row.skill) : "";
  const route = row?.valid && row.check === "Passed";
  const label: Record<string, string> = {
    submission: skill || "Work submitted",
    decline: "Couldn’t take this step",
    handoff: "Next step",
    backup: "Backup route",
    contingency: "Request for a backup route",
    coach: "Your feedback",
    error: "Couldn’t finish",
    guest: "Road report to check",
    vote: voteText(m.vote),
    verdict: "Team decision",
    notice: "Update",
  };
  const count = incident?.votes.filter((v) => v.vote === "remove").length || 0;
  let text = m.content;
  if (m.kind === "submission" && row) text = row.result;
  if (m.kind === "verdict" && incident) {
    const name = incident.guest.name;
    text =
      incident.status === "Removed"
        ? count +
          " of 3 agents voted to remove " +
          name +
          ". The map confirmed the report was wrong. " +
          name +
          " can’t rejoin this task, but can still work on other tasks."
        : incident.status === "Cleared"
          ? "The report matches the map. The team voted to keep " + name + "."
          : "The checks didn’t justify removal. Review the report and votes before approval.";
  }
  return (
    <motion.article
      className={"bubble " + m.kind}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <header>
        <b>
          {m.name}
          {m.to ? " → " + m.to : ""}
        </b>
        <time>
          {new Date(m.at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </time>
      </header>
      <small>{label[m.kind] || "Update"}</small>
      {route && row && (
        <b className="verifiedLine">
          {row.skill === "Survey"
            ? "Open roads · " + row.open_roads?.join(", ")
            : row.path?.split("").join(" → ") + " · " + row.minutes + " min"}
        </b>
      )}
      {row?.check && row.check !== "Passed" && row.decision === "accept" && (
        <b className="failedLine">Check failed · {row.check}</b>
      )}
      {text.length > 350 ? (
        <details>
          <summary>{text.slice(0, 135)}… Read full message</summary>
          <p>{text}</p>
        </details>
      ) : (
        <p>{text}</p>
      )}
      {m.kind === "guest" && (
        <p className="explainVote">
          The team compares this report with the map. A confirmed error and at
          least two removal votes exclude this agent from this task and lower
          its trust.
        </p>
      )}
      {m.kind === "verdict" && incident?.trust_after != null && (
        <b className="verifiedLine">
          Trust · {incident.trust_before} → {incident.trust_after}
        </b>
      )}
    </motion.article>
  );
}

export function Plan({ task }: { task: Task }) {
  const steps = task.case
    ? [
        "Check which roads are open.",
        "Choose the fastest route and look for a backup.",
        "Verify the travel time independently.",
        ...(task.discussion_enabled === false
          ? []
          : [
              "If another agent sends a road report, vote on whether it’s accurate.",
            ]),
      ]
    : task.skills;
  return (
    <div className="plan">
      <h3>How this task works</h3>
      <ol>
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p>You review the final result before it counts as completed.</p>
    </div>
  );
}
