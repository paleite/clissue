import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { ensureDir, writeText } from "../src/utils/fs.js";
import { runProviderWithRepair } from "../src/utils/provider.js";

describe("provider", () => {
  it("returns an explicit failure when provider command template is empty", async () => {
    const dataDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "clissue-provider-"),
    );
    const result = await runProviderWithRepair({
      providerCommandTemplate: "",
      inputText: "hello",
      schemaJson: {},
      maxRetries: 0,
      dataDir,
    });

    expect(result).toEqual({
      reason: "providerCommandTemplate not configured",
      stdout: "",
      stderr: "",
    });
  });

  it("uses stdout when provider does not write output file", async () => {
    const dataDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "clissue-provider-"),
    );
    const result = await runProviderWithRepair({
      providerCommandTemplate:
        'node -e "process.stdout.write(JSON.stringify({answer:42}))"',
      inputText: "hello",
      schemaJson: {},
      maxRetries: 0,
      dataDir,
    });

    expect("payload" in result ? result.payload : null).toEqual({ answer: 42 });
  });

  it("retries once and succeeds with validated payload", async () => {
    const dataDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "clissue-provider-"),
    );
    const scriptsDir = path.join(dataDir, "scripts");
    await ensureDir(scriptsDir);
    const counterPath = path.join(dataDir, "counter.txt");
    const scriptPath = path.join(scriptsDir, "provider-script.cjs");
    await writeText(
      scriptPath,
      `const fs = require("node:fs");
const outputPath = process.argv[2];
const counterPath = ${JSON.stringify(counterPath)};
let counter = 0;
try {
  counter = Number(fs.readFileSync(counterPath, "utf8")) || 0;
} catch {}

counter += 1;
fs.writeFileSync(counterPath, String(counter));
if (counter === 1) {
  fs.writeFileSync(outputPath, "not-json");
} else {
  fs.writeFileSync(outputPath, JSON.stringify({ valid: true }));
}
`,
    );

    const result = await runProviderWithRepair({
      providerCommandTemplate: `node ${scriptPath} {{outputFilePath}}`,
      inputText: "hello",
      schemaJson: { type: "object" },
      maxRetries: 1,
      dataDir,
      validate: (payload) =>
        payload &&
        typeof payload === "object" &&
        (payload as Record<string, unknown>).valid === true
          ? { ok: true }
          : { ok: false, error: "invalid payload shape" },
    });

    expect("payload" in result ? result.payload : null).toEqual({
      valid: true,
    });
  });

  it("returns validation failure reason after exhausting retries", async () => {
    const dataDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "clissue-provider-"),
    );
    const scriptsDir = path.join(dataDir, "scripts");
    await ensureDir(scriptsDir);
    const scriptPath = path.join(scriptsDir, "provider-script.cjs");
    await writeText(
      scriptPath,
      `const fs = require("node:fs");
const outputPath = process.argv[2];
fs.writeFileSync(outputPath, JSON.stringify({ status: "bad" }));
`,
    );

    const result = await runProviderWithRepair({
      providerCommandTemplate: `node ${scriptPath} {{outputFilePath}}`,
      inputText: "hello",
      schemaJson: { type: "object" },
      maxRetries: 1,
      dataDir,
      validate: () => ({ ok: false, error: "schema mismatch" }),
    });

    expect("reason" in result ? result.reason : "").toBe("schema mismatch");
  });
});
