export interface Person {
  id: string;
  display_name: string;
}
export interface Agent {
  id: string;
  name: string;
  owner_id: string;
  instructions: string;
  skills: string[];
  available: boolean;
  created: string;
}
export interface Work {
  run: string;
  agent: string;
  agent_id: string;
  skill: string;
  decision: "accept" | "decline";
  reason: string;
  result: string;

  created: string;
}
export interface Task {
  id: string;
  title: string;
  brief: string;
  skills: string[];
  matches: string[][];
  created: string;
  status: string;
  history: Work[];
  error: string;
  run?: string;
}
export interface Log {
  id: string;
  message: string;
  created: string;
  task?: string;
}
export interface Workspace {
  agents: Agent[];
  tasks: Task[];
  events: Log[];
  profiles: Person[];
}
export async function api<T>(
  path = "",
  body?: unknown,
  method = body ? "POST" : "GET",
): Promise<T> {
  const response = await fetch("/api/workspace" + path, {
    method,
    headers: { "X-Blackbox": "workspace", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw Error(
      typeof problem?.detail === "string"
        ? problem.detail
        : (problem?.detail?.[0]?.msg ??
            "The workspace is unavailable. Check your local server."),
    );
  }
  return response.json();
}
