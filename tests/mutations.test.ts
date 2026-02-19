import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  createIssueFrontMatter,
  readIssue,
  writeIssueFile,
} from "../src/domain/issue.js";
import { setIssuePriority } from "../src/domain/mutations/set-priority.js";
import { setIssueState } from "../src/domain/mutations/set-state.js";
import { ensureDir, writeText } from "../src/utils/fs.js";

async function setupRepo() {
  const repoRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), "clissue-mutations-"),
  );
  await writeText(
    path.join(repoRoot, "clissue.config.json"),
    `${JSON.stringify(
      {
        maximumProviderRetries: 1,
        confidenceThreshold: 0.7,
        dataDir: ".clissue",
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
    "states:\n  - id: state-1\n    teamId: team-1\n    name: Todo\n    type: unstarted\n    position: 1\n  - id: state-2\n    teamId: team-1\n    name: In Progress\n    type: started\n    position: 2\n",
  );
  await writeText(path.join(registryDir, "issue-labels.yml"), "labels: []\n");

  return repoRoot;
}

async function writeIssue(repoRoot: string, identifier: string) {
  const issueDir = path.join(repoRoot, "issues", identifier);
  await ensureDir(issueDir);
  const frontMatter = createIssueFrontMatter({
    identifier,
    title: identifier,
    teamKey: "ALE",
    stateName: "Todo",
    labelNames: [],
    id: identifier.toLowerCase(),
    teamId: "team-1",
    stateId: "state-1",
    labelIds: [],
    priority: 0,
    priorityName: "No priority",
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
  });
  await writeIssueFile(issueDir, frontMatter, "## Problem\n\nSample body.\n");
}

describe("domain mutation services", () => {
  it("updates issue state via shared service", async () => {
    const repoRoot = await setupRepo();
    await writeIssue(repoRoot, "ALE-1");

    const result = await setIssueState({
      repoRoot,
      identifier: "ALE-1",
      state: "In Progress",
    });

    const issue = await readIssue(path.join(repoRoot, "issues", "ALE-1"));
    expect(result.state.id).toBe("state-2");
    expect(issue.frontMatter.stateId).toBe("state-2");
    expect(issue.frontMatter.stateName).toBe("In Progress");
  });

  it("updates issue priority via shared service", async () => {
    const repoRoot = await setupRepo();
    await writeIssue(repoRoot, "ALE-2");

    const result = await setIssuePriority({
      repoRoot,
      identifier: "ALE-2",
      priority: 2,
    });

    const issue = await readIssue(path.join(repoRoot, "issues", "ALE-2"));
    expect(result.priorityName).toBe("High");
    expect(issue.frontMatter.priority).toBe(2);
    expect(issue.frontMatter.priorityName).toBe("High");
  });

  it("throws on invalid state and priority inputs", async () => {
    const repoRoot = await setupRepo();
    await writeIssue(repoRoot, "ALE-3");

    await expect(
      setIssueState({
        repoRoot,
        identifier: "ALE-3",
        state: "Not a real state",
      }),
    ).rejects.toThrowError("Unknown state: Not a real state");

    await expect(
      setIssuePriority({
        repoRoot,
        identifier: "ALE-3",
        priority: 7,
      }),
    ).rejects.toThrowError();
  });
});
