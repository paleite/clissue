import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  DEFAULT_CONFIG,
  loadConfig,
  writeDefaultConfig,
} from "../src/config.js";
import { writeText } from "../src/utils/fs.js";

describe("config", () => {
  it("returns defaults when no config file exists", async () => {
    const repoRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "clissue-config-"),
    );

    const { config, configPath } = await loadConfig(repoRoot);

    expect(config).toEqual(DEFAULT_CONFIG);
    expect(configPath).toBe(path.join(repoRoot, "clissue.config.json"));
  });

  it("merges partial config and nested minimumProposal values", async () => {
    const repoRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "clissue-config-"),
    );
    const configPath = path.join(repoRoot, "clissue.config.json");
    await writeText(
      configPath,
      `${JSON.stringify(
        {
          issuesDir: "tickets",
          minimumProposal: {
            minimumDescriptionCharacters: 900,
          },
        },
        null,
        2,
      )}\n`,
    );

    const { config } = await loadConfig(repoRoot);

    expect(config.issuesDir).toBe("tickets");
    expect(config.minimumProposal.minimumDescriptionCharacters).toBe(900);
    expect(config.minimumProposal.minimumAcceptanceCriteriaCount).toBe(
      DEFAULT_CONFIG.minimumProposal.minimumAcceptanceCriteriaCount,
    );
  });

  it("writes default config only once", async () => {
    const repoRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "clissue-config-"),
    );
    const configPath = path.join(repoRoot, "clissue.config.json");

    await writeDefaultConfig(repoRoot);
    const firstContent = await fs.readFile(configPath, "utf8");
    expect(firstContent).toContain('"issuesDir": "issues"');

    await writeText(configPath, '{\n  "issuesDir": "custom"\n}\n');
    await writeDefaultConfig(repoRoot);

    const secondContent = await fs.readFile(configPath, "utf8");
    expect(secondContent).toContain('"issuesDir": "custom"');
  });
});
