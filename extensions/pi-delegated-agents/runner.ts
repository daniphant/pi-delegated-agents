import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

import type { ChildStatus, DelegatedAgentResult, RunnerConfig } from "./schema.ts";
import { extractJsonObject, safeReadJson, writeJsonAtomic } from "./utils.ts";

function updateChildStatus(config: RunnerConfig, patch: Partial<ChildStatus>): void {
  const current = safeReadJson<ChildStatus>(config.child.statusPath);
  const now = Date.now();
  writeJsonAtomic(config.child.statusPath, {
    id: config.child.id,
    runId: config.runId,
    index: config.child.index,
    agent: config.child.definition.name,
    displayName: config.child.definition.displayName,
    shortLabel: config.child.definition.shortLabel,
    task: config.child.task,
    cwd: config.cwd,
    state: current?.state ?? "queued",
    phase: current?.phase ?? "Queued",
    startedAt: current?.startedAt ?? now,
    updatedAt: now,
    outputLogPath: config.child.outputLogPath,
    resultPath: config.child.resultPath,
    pid: current?.pid ?? process.pid,
    ...current,
    ...patch,
  });
}

function buildPrompt(config: RunnerConfig): string {
  return [
    config.child.definition.systemPrompt,
    "",
    `Task: ${config.child.task}`,
  ].join("\n");
}

function parseAgentResult(config: RunnerConfig, rawText: string, stderr: string, exitCode: number): DelegatedAgentResult {
  const raw = rawText.trim() || stderr.trim();
  const extracted = extractJsonObject(raw);
  if (!extracted) {
    return {
      agent: config.child.definition.name,
      displayName: config.child.definition.displayName,
      success: false,
      summary: raw || `Agent exited with code ${exitCode} without usable JSON output.`,
      keyFindings: [],
      risks: ["Delegated agent did not return valid JSON output."],
      recommendedNextSteps: ["Inspect the delegated agent output log."],
      keyFiles: [],
      rawOutput: raw,
      error: "Invalid JSON output",
    };
  }

  try {
    const parsed = JSON.parse(extracted) as Omit<DelegatedAgentResult, "agent" | "displayName" | "success"> & { success?: boolean };
    return {
      agent: config.child.definition.name,
      displayName: config.child.definition.displayName,
      success: exitCode === 0 && parsed.success !== false,
      summary: parsed.summary ?? "",
      keyFindings: Array.isArray(parsed.keyFindings) ? parsed.keyFindings.map(String) : [],
      risks: Array.isArray(parsed.risks) ? parsed.risks.map(String) : [],
      recommendedNextSteps: Array.isArray(parsed.recommendedNextSteps) ? parsed.recommendedNextSteps.map(String) : [],
      keyFiles: Array.isArray(parsed.keyFiles) ? parsed.keyFiles.map(String) : [],
      rawOutput: raw,
    };
  } catch (error) {
    return {
      agent: config.child.definition.name,
      displayName: config.child.definition.displayName,
      success: false,
      summary: raw || "Failed to parse delegated agent output.",
      keyFindings: [],
      risks: [error instanceof Error ? error.message : String(error)],
      recommendedNextSteps: ["Inspect the delegated agent output log."],
      keyFiles: [],
      rawOutput: raw,
      error: "Malformed JSON output",
    };
  }
}

async function run(config: RunnerConfig): Promise<void> {
  fs.mkdirSync(path.dirname(config.child.outputLogPath), { recursive: true });
  fs.mkdirSync(path.dirname(config.child.resultPath), { recursive: true });
  fs.writeFileSync(config.child.outputLogPath, "", "utf8");

  updateChildStatus(config, { state: "running", phase: "Planning", pid: process.pid });

  const args = [
    "--mode",
    "json",
    "--no-session",
    "--no-extensions",
    "--no-skills",
    "--no-prompt-templates",
    "--tools",
    config.child.definition.tools.join(","),
  ];

  if (config.child.model) args.push("--model", config.child.model);
  args.push(buildPrompt(config));

  let cancelledMessage: string | null = null;
  const child = spawn("pi", args, {
    cwd: config.cwd,
    env: {
      ...process.env,
      PI_OFFLINE: process.env.PI_OFFLINE ?? "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const outputStream = fs.createWriteStream(config.child.outputLogPath, { flags: "a" });

  const requestCancel = (message: string) => {
    if (cancelledMessage) return;
    cancelledMessage = message;
    updateChildStatus(config, {
      state: "failed",
      phase: "Failed",
      summary: message,
      error: message,
      pid: process.pid,
    });
    try {
      child.kill("SIGTERM");
    } catch {}
  };

  process.on("SIGTERM", () => requestCancel("Cancelled by user."));
  process.on("SIGINT", () => requestCancel("Cancelled by user."));

  let assistantText = "";
  let assistantLineBuffer = "";
  let stdoutBuffer = "";
  let stderr = "";

  const appendLogLine = (line: string) => {
    outputStream.write(`${line.replace(/\s+$/g, "")}\n`);
  };

  const flushAssistantBuffer = (force = false) => {
    if (!assistantLineBuffer) return;
    if (!force && assistantLineBuffer.length < 120 && !assistantLineBuffer.includes("\n")) return;
    const parts = assistantLineBuffer.split(/\r?\n/);
    assistantLineBuffer = parts.pop() ?? "";
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed) appendLogLine(`assistant> ${trimmed}`);
    }
    if (force && assistantLineBuffer.trim()) {
      appendLogLine(`assistant> ${assistantLineBuffer.trim()}`);
      assistantLineBuffer = "";
    }
  };

  const updatePhaseForTool = (toolName: string) => {
    const phase = toolName === "read" || toolName === "grep" || toolName === "find" || toolName === "ls"
      ? "Reading"
      : toolName === "bash"
        ? "Exploring"
        : "Summarizing";
    updateChildStatus(config, { state: "running", phase });
  };

  const handleJsonLine = (line: string) => {
    if (!line.trim()) return;
    let event: any;
    try {
      event = JSON.parse(line);
    } catch {
      appendLogLine(line);
      return;
    }

    switch (event.type) {
      case "session": {
        appendLogLine(`session> ${config.child.definition.displayName} started`);
        break;
      }
      case "agent_start":
      case "turn_start": {
        updateChildStatus(config, { state: "running", phase: "Exploring" });
        break;
      }
      case "tool_execution_start": {
        updatePhaseForTool(String(event.toolName || ""));
        appendLogLine(`tool> ${event.toolName}${event.args ? ` ${JSON.stringify(event.args).slice(0, 180)}` : ""}`);
        break;
      }
      case "tool_execution_update": {
        updatePhaseForTool(String(event.toolName || ""));
        appendLogLine(`tool> ${event.toolName} update`);
        break;
      }
      case "tool_execution_end": {
        updateChildStatus(config, { state: "running", phase: "Summarizing" });
        appendLogLine(`tool> ${event.toolName} ${event.isError ? "error" : "done"}`);
        break;
      }
      case "message_update": {
        const delta = event.assistantMessageEvent?.delta;
        if (typeof delta === "string" && delta.length > 0) {
          assistantText += delta;
          assistantLineBuffer += delta;
          flushAssistantBuffer();
          updateChildStatus(config, { state: "running", phase: "Summarizing" });
        }
        break;
      }
      case "message_end": {
        flushAssistantBuffer(true);
        break;
      }
      default:
        break;
    }
  };

  child.stdout.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    stdoutBuffer += text;
    let newlineIndex = stdoutBuffer.indexOf("\n");
    while (newlineIndex !== -1) {
      const line = stdoutBuffer.slice(0, newlineIndex);
      stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
      handleJsonLine(line);
      newlineIndex = stdoutBuffer.indexOf("\n");
    }
  });

  child.stderr.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    stderr += text;
    appendLogLine(`stderr> ${text.trimEnd()}`);
  });

  const exitCode: number = await new Promise<number>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  }).catch((error) => {
    stderr += `\n${error instanceof Error ? error.message : String(error)}`;
    return 1;
  });

  flushAssistantBuffer(true);
  if (stdoutBuffer.trim()) handleJsonLine(stdoutBuffer.trim());
  outputStream.end();

  const result = cancelledMessage
    ? {
        agent: config.child.definition.name,
        displayName: config.child.definition.displayName,
        success: false,
        summary: cancelledMessage,
        keyFindings: [],
        risks: [cancelledMessage],
        recommendedNextSteps: [],
        keyFiles: [],
        rawOutput: assistantText.trim() || stderr.trim(),
        error: cancelledMessage,
      }
    : parseAgentResult(config, assistantText, stderr, exitCode);
  if (!result.summary && exitCode === 0) result.summary = "Completed without a summary.";

  updateChildStatus(config, {
    state: result.success ? "complete" : "failed",
    phase: result.success ? "Complete" : "Failed",
    summary: result.summary,
    error: result.error,
    exitCode,
  });

  writeJsonAtomic(config.child.resultPath, result);
}

const configPath = process.argv[2];
if (!configPath) {
  process.stderr.write("Missing runner config path\n");
  process.exit(1);
}

const raw = fs.readFileSync(configPath, "utf8");
const config = JSON.parse(raw) as RunnerConfig;
try {
  fs.unlinkSync(configPath);
} catch {}

run(config).catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  updateChildStatus(config, {
    state: "failed",
    phase: "Failed",
    summary: message,
    error: message,
  });
  writeJsonAtomic(config.child.resultPath, {
    agent: config.child.definition.name,
    displayName: config.child.definition.displayName,
    success: false,
    summary: message,
    keyFindings: [],
    risks: [message],
    recommendedNextSteps: ["Inspect the delegated agent output log."],
    keyFiles: [],
    error: message,
  } satisfies DelegatedAgentResult);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
