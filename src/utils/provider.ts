import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";

import { ensureDir, fileExists, readText, writeText } from "./fs.js";

type ProviderValidationResult = {
  ok: boolean;
  error?: string;
};

type ProviderValidator = (payload: unknown) => ProviderValidationResult;

type RunProviderOptions = {
  providerCommandTemplate: string;
  inputText: string;
  schemaJson: unknown;
  maxRetries: number;
  dataDir: string;
  validate?: ProviderValidator;
};

type ProviderSuccessResult = {
  payload: unknown;
  stdout: string;
  stderr: string;
};

type ProviderFailureResult = {
  reason: string;
  stdout: string;
  stderr: string;
};

type SessionPaths = {
  inputFilePath: string;
  outputFilePath: string;
  schemaFilePath: string;
};

export async function runProviderWithRepair({
  providerCommandTemplate,
  inputText,
  schemaJson,
  maxRetries,
  dataDir,
  validate,
}: RunProviderOptions): Promise<ProviderSuccessResult | ProviderFailureResult> {
  if (!providerCommandTemplate || providerCommandTemplate.trim().length === 0) {
    return {
      reason: "providerCommandTemplate not configured",
      stdout: "",
      stderr: "",
    };
  }

  const sessionId = crypto.randomUUID();
  const sessionDir = path.join(dataDir, "provider", sessionId);
  await ensureDir(sessionDir);
  const paths = buildSessionPaths(sessionDir);

  await writeText(paths.inputFilePath, inputText);
  await writeText(paths.schemaFilePath, JSON.stringify(schemaJson, null, 2));

  let lastStdout = "";
  let lastStderr = "";
  let lastError = "Provider output invalid";

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const repairInstruction = buildRepairInstruction(attempt, lastError);
    const command = buildCommand(
      providerCommandTemplate,
      paths,
      repairInstruction,
    );

    await writeText(paths.outputFilePath, "");
    const result = spawnSync(command, { shell: true, encoding: "utf8" });
    lastStdout = typeof result.stdout === "string" ? result.stdout : "";
    lastStderr = typeof result.stderr === "string" ? result.stderr : "";
    const rawOutput = await readRawOutput(paths.outputFilePath, lastStdout);
    const parsed = parseAndValidate(
      rawOutput,
      validate,
      lastStdout,
      lastStderr,
    );

    if (parsed.ok) {
      return {
        payload: parsed.payload,
        stdout: lastStdout,
        stderr: lastStderr,
      };
    }

    lastError = parsed.error;
  }

  return { reason: lastError, stdout: lastStdout, stderr: lastStderr };
}

function buildSessionPaths(sessionDir: string): SessionPaths {
  return {
    inputFilePath: path.join(sessionDir, "input.txt"),
    outputFilePath: path.join(sessionDir, "output.json"),
    schemaFilePath: path.join(sessionDir, "schema.json"),
  };
}

function buildRepairInstruction(attempt: number, lastError: string): string {
  if (attempt === 0) {
    return "";
  }

  return `Previous output invalid: ${lastError}. Return ONLY valid JSON matching schema.`;
}

function buildCommand(
  template: string,
  paths: SessionPaths,
  repairInstruction: string,
): string {
  return template
    .replaceAll("{{inputFilePath}}", paths.inputFilePath)
    .replaceAll("{{outputFilePath}}", paths.outputFilePath)
    .replaceAll("{{schemaFilePath}}", paths.schemaFilePath)
    .replaceAll("{{repairInstruction}}", repairInstruction);
}

async function readRawOutput(
  outputFilePath: string,
  lastStdout: string,
): Promise<string> {
  let rawOutput = lastStdout;
  if (await fileExists(outputFilePath)) {
    rawOutput = await readText(outputFilePath);
  }

  if ((!rawOutput || rawOutput.trim().length === 0) && lastStdout.trim()) {
    rawOutput = lastStdout;
  }

  return rawOutput;
}

function parseAndValidate(
  rawOutput: string,
  validate: ProviderValidator | undefined,
  lastStdout: string,
  lastStderr: string,
): { ok: true; payload: unknown } | { ok: false; error: string } {
  try {
    const payload: unknown = JSON.parse(rawOutput);

    if (typeof validate === "function") {
      const validation = validate(payload);

      if (!validation.ok) {
        return {
          ok: false,
          error: validation.error ?? "Schema validation failed",
        };
      }
    }

    return { ok: true, payload };
  } catch (error) {
    const base = error instanceof Error ? error.message : String(error);

    return {
      ok: false,
      error: `${base}. stdout=${truncate(lastStdout)} stderr=${truncate(lastStderr)}`,
    };
  }
}

function truncate(value: string, maxLength = 500): string {
  if (!value) {
    return "";
  }

  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength)}...`;
}
