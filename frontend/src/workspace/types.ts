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
  call?: string;
  check?: string;
  path?: string;
  minutes?: number;
  open_roads?: string[];
  signature?: string;
  valid?: boolean;
  handoff?: string;
  run: string;
  agent: string;
  agent_id: string;
  skill: string;
  decision: "accept" | "decline";
  reason: string;
  result: string;

  created: string;
}
export type Message = {
  reason?: string;
  id: string;
  run?: string;
  at: string;
  kind: string;
  actor?: string;
  name: string;
  target?: string;
  to?: string;
  content: string;
  vote?: string;
  call?: string;
  blocked?: boolean;
};
export interface Task {
  visibility?: "public" | "private";
  case?: { roads: Record<string, number>; closed: string[] };
  challenge?: boolean;
  checkpoint?: string;
  guided?: boolean;
  fallback?: { run: string; road: string; path: string; minutes: number };
  draining?: boolean;
  active?: string;
  room?: Message[];
  sessions?: {
    run: string;
    start: string;
    end?: string;
    seconds?: number;
    outcome?: string;
  }[];
  incidents?: Record<
    string,
    {
      guest: { id: string; name: string };
      status: string;
      trust_before?: number;
      trust_after?: number;
      source?: string;
      votes: Message[];
    }
  >;
  discussion_enabled?: boolean;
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
export type ActivityEntry = { at: string; dispatch: string } & (
  | {
      kind: "report";
      agent: string;
      votes: Record<string, string>;
      before: number;
      after: number;
      road: string;
      reported: string;
      source: string;
    }
  | {
      kind: "dispatch";
      team: string[];
      path: string;
      minutes: number;
      closed: string[];
      roads: Record<string, number>;
      seconds: number;
    }
);
export type Skill = { name: string; group: string; description: string };
export interface Workspace {
  skill_catalog: Skill[];
  network: ActivityEntry[];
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
