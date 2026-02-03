import fs from "node:fs/promises";
import path from "node:path";

import os from "os";
import { describe, expect, it } from "vitest";

import {
  createIssueFrontMatter,
  ensureIssueFolder,
  writeIssueFile,
} from "../src/domain/issue.js";
import {
  rebuildProjection,
  searchProjection,
} from "../src/domain/projection.js";
import { ensureDir, writeText } from "../src/utils/fs.js";

async function setupRepo() {
  const repoRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), "issue-as-code-proj-"),
  );
  await ensureDir(path.join(repoRoot, "issues"));
  const registryDir = path.join(repoRoot, "issues/registry");
  await ensureDir(registryDir);
  await writeText(
    path.join(registryDir, "teams.yml"),
    "teams:\n  - id: team-1\n    key: ALE\n    name: Alpha\n",
  );
  await writeText(
    path.join(registryDir, "workflow-states.yml"),
    "states:\n  - id: state-1\n    teamId: team-1\n    name: Todo\n    type: unstarted\n    position: 1\n",
  );
  await writeText(
    path.join(registryDir, "issue-labels.yml"),
    "labels:\n  - id: label-1\n    name: bug\n",
  );

  return repoRoot;
}

describe("projection", () => {
  it("rebuilds and searches", async () => {
    const repoRoot = await setupRepo();
    const config = {
      dataDir: ".issue-as-code",
      registriesDir: "issues/registry",
      issuesDir: "issues",
    };

    const issueDir = path.join(repoRoot, "issues/ALE-1");
    await ensureIssueFolder(issueDir);
    const frontMatter = createIssueFrontMatter({
      identifier: "ALE-1",
      title: "Fix scroll",
      teamKey: "ALE",
      stateName: "Todo",
      labelNames: [],
      id: "issue-1",
      teamId: "team-1",
      stateId: "state-1",
      labelIds: [],
      priority: 0,
      priorityName: "No priority",
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });
    await writeIssueFile(
      issueDir,
      frontMatter,
      "## Problem\n\nKnob scroll issue.\n",
    );
    await writeText(path.join(issueDir, "relations.yml"), "relations: []\n");
    await writeText(
      path.join(issueDir, "attachments.yml"),
      "attachments: []\n",
    );

    await rebuildProjection(repoRoot, config);
    const results = await searchProjection(repoRoot, config, "scroll");
    expect(results[0]).toBeDefined();
    expect(results[0]?.identifier).toBe("ALE-1");
  });
});
