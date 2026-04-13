import type { DelegatedAgentDefinition, DelegatedAgentTask } from "./schema.ts";

const BASE_RULES = [
  "Work read-only.",
  "Prefer read, grep, find, ls, and safe bash commands.",
  "Do not edit files.",
  "Inspect structure first, then key files.",
  "Return concise, high-signal output.",
  "Return valid JSON only in this exact shape:",
  "{",
  '  "summary": string,',
  '  "keyFindings": string[],',
  '  "risks": string[],',
  '  "recommendedNextSteps": string[],',
  '  "keyFiles": string[]',
  "}",
].join("\n");

function buildPrompt(role: string, focus: string): string {
  return [
    `You are the ${role} for a parent Pi orchestrator.`,
    "",
    "Rules:",
    BASE_RULES,
    "",
    "Focus:",
    focus,
  ].join("\n");
}

const AGENTS: DelegatedAgentDefinition[] = [
  {
    name: "general-explorer",
    displayName: "Repo Scout",
    shortLabel: "scout",
    description: "Broad repository reconnaissance and stack summaries.",
    systemPrompt: buildPrompt("Repo Scout", "Explore the repository broadly and summarize architecture, stack, notable modules, risks, and next steps."),
    tools: ["read", "bash", "grep", "find", "ls"],
    outputSchema: "repo-summary",
  },
  {
    name: "frontend-agent",
    displayName: "Frontend Agent",
    shortLabel: "frontend",
    description: "UI/frontend architecture specialist.",
    systemPrompt: buildPrompt("Frontend Agent", "Focus on React/Vite/Expo/UI architecture, component organization, styling, state management, and frontend tooling."),
    tools: ["read", "bash", "grep", "find", "ls"],
    outputSchema: "ownership-review",
  },
  {
    name: "backend-agent",
    displayName: "Backend Agent",
    shortLabel: "backend",
    description: "Backend/services architecture specialist.",
    systemPrompt: buildPrompt("Backend Agent", "Focus on services, APIs, workers, data access, queues, and backend boundaries."),
    tools: ["read", "bash", "grep", "find", "ls"],
    outputSchema: "ownership-review",
  },
  {
    name: "infra-agent",
    displayName: "Infra Agent",
    shortLabel: "infra",
    description: "Deployment and infrastructure specialist.",
    systemPrompt: buildPrompt("Infra Agent", "Focus on CI/CD, deployment topology, cloud/runtime infrastructure, Kubernetes, Helm, DevSpace, and observability."),
    tools: ["read", "bash", "grep", "find", "ls"],
    outputSchema: "repo-summary",
  },
  {
    name: "planner-agent",
    displayName: "Planner",
    shortLabel: "planner",
    description: "Implementation planning specialist.",
    systemPrompt: buildPrompt("Planner", "Focus on implementation sequencing, architecture steps, scope, and execution planning."),
    tools: ["read", "bash", "grep", "find", "ls"],
    outputSchema: "plan-review",
  },
  {
    name: "reviewer-agent",
    displayName: "Reviewer",
    shortLabel: "reviewer",
    description: "Critical review and risk specialist.",
    systemPrompt: buildPrompt("Reviewer", "Focus on critique, risks, edge cases, and architectural weaknesses."),
    tools: ["read", "bash", "grep", "find", "ls"],
    outputSchema: "plan-review",
  },
];

const AGENT_MAP = new Map(AGENTS.map((agent) => [agent.name, agent]));

export function listAgentDefinitions(): DelegatedAgentDefinition[] {
  return [...AGENTS];
}

export function getAgentDefinition(name: string): DelegatedAgentDefinition | undefined {
  return AGENT_MAP.get(name);
}

function hasAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

export function inferDelegatedAgentsFromText(text: string): DelegatedAgentTask[] {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return [];

  const agents: string[] = [];
  if (hasAny(normalized, [/frontend agent/, /ui agent/, /front-end agent/, /react/, /expo/, /frontend/])) agents.push("frontend-agent");
  if (hasAny(normalized, [/backend agent/, /api agent/, /service agent/, /backend/, /services?/, /database/, /worker/])) agents.push("backend-agent");
  if (hasAny(normalized, [/infra agent/, /deploy/, /deployment/, /k8s/, /kubernetes/, /helm/, /ci\/?cd/, /infrastructure/])) agents.push("infra-agent");
  if (hasAny(normalized, [/planner/, /plan this/, /implementation plan/])) agents.push("planner-agent");
  if (hasAny(normalized, [/reviewer/, /review this/, /critique/, /risks?/])) agents.push("reviewer-agent");

  const unique = [...new Set(agents)];
  if (unique.length === 0) {
    unique.push("general-explorer");
  }

  return unique.map((agent) => ({ agent, task: text.trim() }));
}
