import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { createIssueFrontMatter } from "../src/domain/issue.js";
import { lintRepo } from "../src/domain/lint.js";
import { serializeFrontMatter } from "../src/utils/frontmatter.js";
import { ensureDir, writeText } from "../src/utils/fs.js";

async function setupRepo() {
  const repoRoot = await fs.mkdtemp(path.join(os.tmpdir(), "issue-as-code-"));
  await writeText(
    path.join(repoRoot, "issue-as-code.config.json"),
    `${JSON.stringify(
      {
        providerCommandTemplate: "",
        maximumProviderRetries: 1,
        confidenceThreshold: 0.7,
        dataDir: ".issue-as-code",
        registriesDir: "issues/registry",
        issuesDir: "issues",
      },
      null,
      2,
    )}\n`,
  );

  const registryDir = path.join(repoRoot, "issues/registry");
  await ensureDir(registryDir);
  await writeText(
    path.join(registryDir, "teams.yml"),
    "teams:\n  - id: team-1\n    key: ALE\n    name: Alpha\n",
  );
  await writeText(
    path.join(registryDir, "workflow-states.yml"),
    "states:\n  - id: state-1\n    teamId: team-1\n    name: Todo\n    position: 1\n",
  );
  await writeText(
    path.join(registryDir, "issue-labels.yml"),
    "labels:\n  - id: label-1\n    name: bug\n  - id: label-2\n    name: ui\n",
  );

  return repoRoot;
}

describe("lint", () => {
  it("sorts labelNames and labelIds when fixing", async () => {
    const repoRoot = await setupRepo();
    const issueDir = path.join(repoRoot, "issues/ALE-1");
    await ensureDir(issueDir);
    const frontMatter = createIssueFrontMatter({
      identifier: "ALE-1",
      title: "Test",
      teamKey: "ALE",
      stateName: "Todo",
      labelNames: ["ui", "bug"],
      id: "issue-1",
      teamId: "team-1",
      stateId: "state-1",
      labelIds: ["label-2", "label-1"],
      priority: 0,
      priorityName: "No priority",
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });
    await writeText(
      path.join(issueDir, "issue.md"),
      serializeFrontMatter(frontMatter, "## Problem\n"),
    );
    await writeText(path.join(issueDir, "relations.yml"), "relations: []\n");
    await writeText(
      path.join(issueDir, "attachments.yml"),
      "attachments: []\n",
    );

    const diagnostics = await lintRepo(
      repoRoot,
      {
        dataDir: ".issue-as-code",
        registriesDir: "issues/registry",
        issuesDir: "issues",
      },
      { fix: true },
    );
    expect(diagnostics.length).toBeGreaterThan(0);

    const updated = await fs.readFile(path.join(issueDir, "issue.md"), "utf8");
    expect(updated).toContain("labelNames:\n  - bug\n  - ui");
    expect(updated).toContain("labelIds:\n  - label-1\n  - label-2");
  });

  it("reports unknown teamId", async () => {
    const repoRoot = await setupRepo();
    const issueDir = path.join(repoRoot, "issues/ALE-1");
    await ensureDir(issueDir);
    const frontMatter = createIssueFrontMatter({
      identifier: "ALE-1",
      title: "Test",
      teamKey: "ALE",
      stateName: "Todo",
      labelNames: [],
      id: "issue-1",
      teamId: "team-unknown",
      stateId: "state-1",
      labelIds: [],
      priority: 0,
      priorityName: "No priority",
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });
    await writeText(
      path.join(issueDir, "issue.md"),
      serializeFrontMatter(frontMatter, "## Problem\n"),
    );
    await writeText(path.join(issueDir, "relations.yml"), "relations: []\n");
    await writeText(
      path.join(issueDir, "attachments.yml"),
      "attachments: []\n",
    );

    const diagnostics = await lintRepo(
      repoRoot,
      {
        dataDir: ".issue-as-code",
        registriesDir: "issues/registry",
        issuesDir: "issues",
      },
      { fix: false },
    );
    expect(diagnostics.some((diag) => diag.field === "teamId")).toBe(true);
  });
});
