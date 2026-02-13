import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  BUILTIN_PROVIDER_COMMAND_TEMPLATE,
  DEFAULT_CONFIG,
  DEFAULT_CONFIG_FILE,
  loadConfig,
  upgradeConfig,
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

  it("uses built-in provider template when key is missing", async () => {
    const repoRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "clissue-config-"),
    );
    const configPath = path.join(repoRoot, "clissue.config.json");
    await writeText(
      configPath,
      `${JSON.stringify(
        {
          issuesDir: "issues",
        },
        null,
        2,
      )}\n`,
    );

    const { config } = await loadConfig(repoRoot);
    expect(config.providerCommandTemplate).toBe(
      BUILTIN_PROVIDER_COMMAND_TEMPLATE,
    );
  });

  it("throws when providerCommandTemplate is set to an empty string", async () => {
    const repoRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "clissue-config-"),
    );
    const configPath = path.join(repoRoot, "clissue.config.json");
    await writeText(
      configPath,
      `${JSON.stringify(
        {
          providerCommandTemplate: "   ",
        },
        null,
        2,
      )}\n`,
    );

    await expect(loadConfig(repoRoot)).rejects.toThrow(
      /providerCommandTemplate must be non-empty when set/,
    );
  });

  it("upgrades config by adding missing defaults and removing built-in provider override", async () => {
    const repoRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "clissue-config-"),
    );
    const configPath = path.join(repoRoot, "clissue.config.json");
    await writeText(
      configPath,
      `${JSON.stringify(
        {
          issuesDir: "issues",
          providerCommandTemplate: BUILTIN_PROVIDER_COMMAND_TEMPLATE,
          minimumProposal: {
            minimumDescriptionCharacters: 900,
          },
        },
        null,
        2,
      )}\n`,
    );

    const result = await upgradeConfig(repoRoot);
    expect(result.updated).toBe(true);
    expect(
      result.changes.some((entry) => entry.includes("providerCommandTemplate")),
    ).toBe(true);

    const upgradedRaw = JSON.parse(
      await fs.readFile(configPath, "utf8"),
    ) as Record<string, unknown>;
    expect(Object.hasOwn(upgradedRaw, "providerCommandTemplate")).toBe(false);
    expect(upgradedRaw.maximumProviderRetries).toBe(
      DEFAULT_CONFIG_FILE.maximumProviderRetries,
    );
    expect(
      (upgradedRaw.minimumProposal as Record<string, unknown>)
        .minimumAcceptanceCriteriaCount,
    ).toBe(DEFAULT_CONFIG_FILE.minimumProposal.minimumAcceptanceCriteriaCount);
  });
});
