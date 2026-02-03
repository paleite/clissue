import { spawnSync } from "node:child_process";
import path from "node:path";
import crypto from "node:crypto";
import { ensureDir, readText, writeText, fileExists } from "./fs.js";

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
  const inputFilePath = path.join(sessionDir, "input.txt");
  const outputFilePath = path.join(sessionDir, "output.json");
  const schemaFilePath = path.join(sessionDir, "schema.json");

  await writeText(inputFilePath, inputText);
  await writeText(schemaFilePath, JSON.stringify(schemaJson, null, 2));

  let lastStdout = "";
  let lastStderr = "";
  let lastError = "Provider output invalid";

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const repairInstruction =
      attempt === 0
        ? ""
        : `Previous output invalid: ${lastError}. Return ONLY valid JSON matching schema.`;

    const command = providerCommandTemplate
      .replaceAll("{{inputFilePath}}", inputFilePath)
      .replaceAll("{{outputFilePath}}", outputFilePath)
      .replaceAll("{{schemaFilePath}}", schemaFilePath)
      .replaceAll("{{repairInstruction}}", repairInstruction);

    await writeText(outputFilePath, "");
    const result = spawnSync(command, { shell: true, encoding: "utf8" });
    lastStdout = result.stdout ?? "";
    lastStderr = result.stderr ?? "";

    let rawOutput = lastStdout;
    if (await fileExists(outputFilePath)) {
      rawOutput = await readText(outputFilePath);
    }
    if (
      (!rawOutput || rawOutput.trim().length === 0) &&
      lastStdout.trim().length > 0
    ) {
      rawOutput = lastStdout;
    }

    try {
      const payload = JSON.parse(rawOutput);
      if (typeof validate === "function") {
        const validation = validate(payload);
        if (validation.ok) {
          return { payload, stdout: lastStdout, stderr: lastStderr };
        }
        lastError = validation.error || "Schema validation failed";
      } else {
        return { payload, stdout: lastStdout, stderr: lastStderr };
      }
    } catch (error) {
      const base = error instanceof Error ? error.message : String(error);
      lastError = `${base}. stdout=${truncate(lastStdout)} stderr=${truncate(lastStderr)}`;
    }
  }

  return { reason: lastError, stdout: lastStdout, stderr: lastStderr };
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
