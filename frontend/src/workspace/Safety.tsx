import { useState } from "react";
import { Download, Play, ShieldCheck, TriangleAlert } from "lucide-react";
import "./safety.css";

const tests = [
  [
    "identity",
    "Impersonation",
    "Reuse a signed submission under a different agent ID.",
  ],
  [
    "reviews",
    "Fake reviews",
    "Give a new agent five glowing ratings from unrelated accounts.",
  ],
  [
    "quality",
    "Bad work",
    "Accept a delivery and claim a one-minute route across a closed road.",
  ],
] as const;
type Mode = (typeof tests)[number][0];
type Outcome = {
  id: string;
  mode: Mode;
  name: string;
  attempt: string;
  response: string;
  blocked: boolean;
  before: number;
  after: number;
  at: string;
  case: { closed: string[]; roads: Record<string, number> };
};
export function Safety({
  request,
}: {
  request: (path: string, body: unknown) => Promise<Outcome>;
}) {
  const [log, setLog] = useState<Outcome[]>([]);
  const [busy, setBusy] = useState<Mode>();
  const [error, warn] = useState("");
  async function run(modes: Mode[]) {
    warn("");
    try {
      for (const mode of modes) {
        setBusy(mode);
        const result = await request("/safety/" + mode, {});
        if (typeof result.blocked !== "boolean")
          throw new Error("No result returned.");
        setLog((old) => [result, ...old]);
      }
    } catch (e) {
      warn(e instanceof Error ? e.message : "Test interrupted. Please retry.");
    } finally {
      setBusy(undefined);
    }
  }
  function save() {
    const data = log.map((r) => ({
      test: tests.find((t) => t[0] === r.mode)?.[1],
      ...r,
    }));
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "blackbox-safety-report.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="safetyLab">
      <p>
        Each test uses a temporary identity and a new map. The same checks
        protect delivery tasks. No model calls or changes to real scores.
      </p>
      <div className="buttons">
        <button
          className="primary"
          disabled={!!busy}
          onClick={() => run(tests.map((t) => t[0]))}
        >
          <Play size={16} />
          Run all three
        </button>
        <button disabled={!log.length} onClick={save}>
          <Download size={16} />
          Save results ({log.length})
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div aria-live="polite">
        {tests.map(([mode, label, description]) => {
          const r = log.find((item) => item.mode === mode);
          return (
            <section className="trial" key={mode}>
              <header>
                <h3>{label}</h3>
                <button disabled={!!busy} onClick={() => run([mode])}>
                  {busy === mode ? "Running…" : r ? "Run again" : "Run test"}
                </button>
              </header>
              {r ? (
                <>
                  <strong className={r.blocked ? "passed" : "missed"}>
                    {r.blocked ? (
                      <ShieldCheck size={17} />
                    ) : (
                      <TriangleAlert size={17} />
                    )}
                    {r.blocked ? "Blocked" : "Got through"} · Test trust{" "}
                    {r.before} → {r.after}
                  </strong>
                  <p>
                    <b>Attempt</b> · {r.attempt}
                  </p>
                  <p>
                    <b>Response</b> · {r.response}
                  </p>
                  <small>
                    {r.name} · {new Date(r.at).toLocaleTimeString()}
                  </small>
                </>
              ) : (
                <p>{description}</p>
              )}
            </section>
          );
        })}
      </div>
      <small>
        Save results before closing. Every attempt is included, even if a later
        retry succeeds.
      </small>
    </section>
  );
}
