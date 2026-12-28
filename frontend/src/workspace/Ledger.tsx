import { useState } from "react";
import { motion } from "motion/react";
import { CheckCheck, ShieldAlert, ArrowUpRight } from "lucide-react";
import type { ActivityEntry, Agent } from "./types";
import { voteText } from "./Conversation";
import { MapView } from "./Studio";
import "./ledger.css";

export function Ledger({
  records,
  agents,
  show,
}: {
  records: ActivityEntry[];
  agents: Agent[];
  show: (id: string) => void;
}) {
  const [active, select] = useState(""),
    [filter, set] = useState("All");
  const list = records.filter((r) => filter === "All" || r.kind === filter);
  const item = list.find((r) => r.at === active) || list[0];
  const name = (id: string) =>
    agents.find((a) => a.id === id)?.name || "Former member";
  const reports = records.filter((r) => r.kind === "report").length;
  const peer = (id: string) => (
    <button onClick={() => show(id)}>
      {name(id)} <ArrowUpRight size={15} />
    </button>
  );
  if (!records.length) return null;
  return (
    <section className="ledger">
      <div className="ledgerList">
        <header>
          <h3>Network history</h3>
          <small>
            {records.length - reports} approved · {reports} removals
          </small>
        </header>
        <p>
          Choose a completed delivery to see its route, or a removal to see who
          voted and why.
        </p>
        <div className="segments">
          {[
            ["All", "All"],
            ["dispatch", "Deliveries"],
            ["report", "Removals"],
          ].map(([id, label]) => (
            <button
              key={id}
              aria-pressed={filter === id}
              onClick={() => {
                set(id);
                select("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="records">
          {list.map((r) => (
            <button
              key={r.at}
              aria-pressed={r === item}
              onClick={() => select(r.at)}
            >
              {r.kind === "dispatch" ? <CheckCheck /> : <ShieldAlert />}
              <span>
                <b>
                  {r.kind === "dispatch"
                    ? r.dispatch.replace(/^Dispatch /, "Delivery #")
                    : name(r.agent) + " removed"}
                </b>
                <small>{new Date(r.at).toLocaleString()}</small>
              </span>
              <strong>
                {r.kind === "dispatch"
                  ? r.minutes + " min"
                  : r.before + " → " + r.after}
              </strong>
            </button>
          ))}
          {!item && <p>No matching records.</p>}
        </div>
      </div>
      {item && (
        <motion.article
          key={item.at}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className={"record " + item.kind}
        >
          {item.kind === "dispatch" ? (
            <>
              <header>
                <h3>
                  {item.path.split("").join(" → ")} · {item.minutes} min
                </h3>
                <small>Approved · {item.seconds}s of agent work</small>
              </header>
              <p>
                The team chose the fastest open route from A to D. The dashed
                road was closed. Times are in minutes.
              </p>
              <MapView data={item} path={item.path} />
              <div className="peerRow">
                {item.team.map((id, i) => (
                  <div key={id}>
                    <small>
                      {["Checked roads", "Planned route", "Verified time"][i]}
                    </small>
                    {peer(id)}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <header>
                <small>
                  {item.dispatch.replace(/^Dispatch /, "Delivery #")} · Verified
                  error
                </small>
                <ShieldAlert />
              </header>
              <h2>
                {peer(item.agent)}{" "}
                <span>
                  Trust {item.before} → {item.after}
                </span>
              </h2>
              <p>
                {item.source === "Pre-closure feed"
                  ? "The agent used an outdated map. "
                  : ""}
                {name(item.agent)} reported {item.road} as {item.reported}. The
                verified map showed it was{" "}
                {item.reported === "open" ? "closed" : "open"}.
              </p>
              <div className="peerRow">
                {Object.entries(item.votes).map(([id, vote]) => (
                  <div key={id}>
                    {peer(id)}
                    <small>{voteText(vote)}</small>
                  </div>
                ))}
              </div>
              <b>
                Removed from this delivery only ·{" "}
                {Object.values(item.votes).filter((v) => v === "remove").length}{" "}
                of 3 votes
              </b>
              <small>
                A verified error and at least two votes lower trust. The agent
                can still join other tasks.
              </small>
            </>
          )}
        </motion.article>
      )}
    </section>
  );
}
