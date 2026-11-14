import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { attachCommand } from "../src/commands/attach.js";
import { exportCommand } from "../src/commands/export.js";
import { listCommand } from "../src/commands/list.js";
import { newCommand } from "../src/commands/new.js";
import { priorityCommand } from "../src/commands/priority.js";
import { relationCommand } from "../src/commands/relation.js";
import { stateCommand } from "../src/commands/state.js";
import {
  createIssueFrontMatter,
  readIssue,
  writeIssueFile,
} from "../src/domain/issue.js";
import { readRelations, writeRelations } from "../src/domain/relations.js";
import { ensureDir, readText, writeText } from "../src/utils/fs.js";

async function setupRepo() {
  const repoRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), "clissue-commands-"),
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
    "states:\n  - id: state-1\n    teamId: team-1\n    name: Todo\n    type: unstarted\n    position: 1\n  - id: state-2\n    teamId: team-1\n    name: In Progress\n    type: started\n    position: 2\n  - id: state-3\n    teamId: team-1\n    name: Done\n    type: completed\n    position: 3\n  - id: state-4\n    teamId: team-1\n    name: Canceled\n    type: canceled\n    position: 4\n  - id: state-5\n    teamId: team-1\n    name: Triage\n    type: backlog\n    position: 0\n",
  );
  await writeText(
    path.join(registryDir, "issue-labels.yml"),
    "labels:\n  - id: label-1\n    name: bug\n  - id: label-2\n    name: ui\n",
  );

  return repoRoot;
}

async function setupMultiTeamRepo() {
  const repoRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), "clissue-commands-multi-"),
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
    "teams:\n  - id: team-1\n    key: ALE\n    name: Alpha\n  - id: team-2\n    key: BIZ\n    name: Biz\n",
  );
  await writeText(
    path.join(registryDir, "workflow-states.yml"),
    "states:\n  - id: state-1\n    teamId: team-1\n    name: Todo\n    type: unstarted\n    position: 1\n  - id: state-2\n    teamId: team-2\n    name: Todo\n    type: unstarted\n    position: 1\n",
  );
  await writeText(
    path.join(registryDir, "issue-labels.yml"),
    "labels:\n  - id: label-1\n    name: bug\n  - id: label-2\n    name: ui\n",
  );

  return repoRoot;
}

async function writeIssue(
  repoRoot: string,
  identifier: string,
  input?: {
    id?: string;
    stateId?: string;
    stateName?: string;
    priority?: number;
    title?: string;
    teamKey?: string;
    teamId?: string;
    labelNames?: string[];
    body?: string;
  },
) {
  const issueDir = path.join(repoRoot, "issues", identifier);
  await ensureDir(issueDir);
  const frontMatter = createIssueFrontMatter({
    identifier,
    title: input?.title ?? identifier,
    teamKey: input?.teamKey ?? "ALE",
    stateName: input?.stateName ?? "Todo",
    labelNames: input?.labelNames ?? [],
    id: input?.id ?? identifier.toLowerCase(),
    teamId: input?.teamId ?? "team-1",
    stateId: input?.stateId ?? "state-1",
    labelIds: [],
    priority: input?.priority ?? 0,
    priorityName: "No priority",
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
  });
  await writeIssueFile(
    issueDir,
    frontMatter,
    input?.body ?? "## Problem\n\nSample body.\n",
  );
  await writeText(path.join(issueDir, "relations.yml"), "relations: []\n");
  await writeText(path.join(issueDir, "attachments.yml"), "attachments: []\n");

  return issueDir;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("commands", () => {
  it("exports a Linear-compatible CSV", async () => {
    const repoRoot = await setupMultiTeamRepo();
    await writeIssue(repoRoot, "ALE-1", {
      title: 'Fix "quoted", comma',
      stateId: "state-2",
      stateName: "In Progress",
      priority: 3,
      labelNames: ["bug", "ui"],
      body: "## Problem\n\nLine one.\nLine two.\n",
    });
    await writeIssue(repoRoot, "ALE-2", {
      title: "Another alpha issue",
    });
    await writeIssue(repoRoot, "BIZ-1", {
      title: "A biz issue",
      teamKey: "BIZ",
      teamId: "team-2",
      stateName: "Todo",
    });
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await exportCommand({ output: "out/linear.csv" });
    const csv = await readText(path.join(repoRoot, "out/linear.csv"));

    expect(csv.startsWith("Id,Team,Title,Description,Status,Estimate,")).toBe(
      true,
    );
    expect(csv).toContain('"Fix ""quoted"", comma"');
    expect(csv).toContain(",Medium,");
    expect(csv).toContain('"bug, ui"');
    expect(csv).toContain('"## Problem\n\nLine one.\nLine two."');
    expect(csv).toContain("A biz issue");
    expect(logSpy).toHaveBeenCalledWith("Exported 3 issues to out/linear.csv");

    await exportCommand({ output: "biz.csv", team: "BIZ" });
    const bizCsv = await readText(path.join(repoRoot, "biz.csv"));
    expect(bizCsv).toContain("A biz issue");
    expect(bizCsv).not.toContain("Another alpha issue");
    expect(logSpy).toHaveBeenCalledWith(
      "Exported 1 issue to biz.csv (2 other team skipped)",
    );

    await expect(
      exportCommand({ output: "missing.csv", team: "NOPE" }),
    ).rejects.toThrow("Unknown team key: NOPE");
  });

  it("exports only open issues and directly related issues", async () => {
    const repoRoot = await setupRepo();
    const openIssue = await writeIssue(repoRoot, "ALE-1", {});
    await writeIssue(repoRoot, "ALE-2", {
      stateId: "state-3",
      stateName: "Done",
    });
    await writeIssue(repoRoot, "ALE-3", {
      stateId: "state-4",
      stateName: "Canceled",
    });
    await writeIssue(repoRoot, "ALE-4", {
      stateId: "state-2",
      stateName: "In Progress",
    });
    const linkedClosedIssue = await writeIssue(repoRoot, "ALE-5", {
      stateId: "state-3",
      stateName: "Done",
    });
    await writeRelations(openIssue, [
      { relationId: "rel-1", type: "related", relatedIssueId: "ale-2" },
    ]);
    await writeRelations(linkedClosedIssue, [
      { relationId: "rel-2", type: "blocked-by", relatedIssueId: "ale-1" },
    ]);
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await exportCommand({ output: "open.csv", open: true });
    const csv = await readText(path.join(repoRoot, "open.csv"));

    expect(csv).toContain("ALE-1");
    expect(csv).toContain("ALE-2");
    expect(csv).toContain("ALE-4");
    expect(csv).toContain("ALE-5");
    expect(csv).not.toContain("ALE-3");
    expect(logSpy).toHaveBeenCalledWith(
      "Exported 4 issues to open.csv (2 open, 2 related)",
    );
  });

  it("lists priorities and updates issue priority", async () => {
    const repoRoot = await setupRepo();
    await writeIssue(repoRoot, "ALE-1");
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await priorityCommand({ list: true });
    expect(logSpy.mock.calls.some((call) => call[0] === "0: No priority")).toBe(
      true,
    );

    await priorityCommand({ identifier: "ALE-1", priority: "2" });
    const issue = await readIssue(path.join(repoRoot, "issues", "ALE-1"));
    expect(issue.frontMatter.priority).toBe(2);
    expect(issue.frontMatter.priorityName).toBe("High");
  });

  it("lists states and updates state by name", async () => {
    const repoRoot = await setupRepo();
    await writeIssue(repoRoot, "ALE-1");
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await stateCommand({ list: true });
    expect(
      logSpy.mock.calls.some((call) =>
        String(call[0]).includes("In Progress (started) [state-2]"),
      ),
    ).toBe(true);

    await stateCommand({ identifier: "ALE-1", state: "In Progress" });
    const issue = await readIssue(path.join(repoRoot, "issues", "ALE-1"));
    expect(issue.frontMatter.stateId).toBe("state-2");
    expect(issue.frontMatter.stateName).toBe("In Progress");
  });

  it("creates new issues from the only configured team without team key", async () => {
    const repoRoot = await setupRepo();
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await newCommand({ title: "Fix broken picker" });

    const issue = await readIssue(path.join(repoRoot, "issues", "ALE-1"));
    expect(issue.frontMatter.teamKey).toBe("ALE");
    expect(issue.frontMatter.teamId).toBe("team-1");
    expect(issue.frontMatter.identifier).toBe("ALE-1");
    const stateRaw = JSON.parse(
      await fs.readFile(path.join(repoRoot, ".clissue", "state.json"), "utf8"),
    ) as { lastTeamId?: string };
    expect(stateRaw.lastTeamId).toBe("team-1");
  });

  it("remembers last picked team across multi-team issue creation", async () => {
    const repoRoot = await setupMultiTeamRepo();
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await newCommand({ teamKey: "BIZ", title: "First" });
    await newCommand({ title: "Second" });

    const first = await readIssue(path.join(repoRoot, "issues", "BIZ-1"));
    const second = await readIssue(path.join(repoRoot, "issues", "BIZ-2"));
    expect(first.frontMatter.teamKey).toBe("BIZ");
    expect(second.frontMatter.teamKey).toBe("BIZ");

    const stateRaw = JSON.parse(
      await fs.readFile(path.join(repoRoot, ".clissue", "state.json"), "utf8"),
    ) as { lastTeamId?: string };
    expect(stateRaw.lastTeamId).toBe("team-2");
  });

  it("lists issues from last picked team", async () => {
    const repoRoot = await setupMultiTeamRepo();
    await writeIssue(repoRoot, "ALE-1", {
      teamKey: "ALE",
      teamId: "team-1",
    });
    await writeIssue(repoRoot, "BIZ-1", {
      teamKey: "BIZ",
      teamId: "team-2",
    });
    await writeText(
      path.join(repoRoot, ".clissue", "state.json"),
      `${JSON.stringify({ lastTeamId: "team-2" }, null, 2)}\n`,
    );
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await listCommand();

    expect(
      logSpy.mock.calls.some((call) => String(call[0]).includes("BIZ-1")),
    ).toBe(true);
    expect(
      logSpy.mock.calls.some((call) => String(call[0]).includes("ALE-1")),
    ).toBe(false);
  });

  it("adds deduplicated relations and removes them", async () => {
    const repoRoot = await setupRepo();
    await writeIssue(repoRoot, "ALE-1", { id: "issue-1" });
    await writeIssue(repoRoot, "ALE-2", { id: "issue-2" });
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await relationCommand({
      identifier: "ALE-1",
      relatedIdentifier: "ALE-2",
      type: "blocked-by",
    });
    await relationCommand({
      identifier: "ALE-1",
      relatedIdentifier: "ALE-2",
      type: "blocked-by",
    });

    const issueDir = path.join(repoRoot, "issues", "ALE-1");
    const afterAdd = await readRelations(issueDir);
    expect(afterAdd.relations).toHaveLength(1);
    expect(afterAdd.relations[0]?.relatedIssueId).toBe("issue-2");

    await relationCommand({
      identifier: "ALE-1",
      relatedIdentifier: "ALE-2",
      type: "blocked-by",
      remove: true,
    });
    const afterRemove = await readRelations(issueDir);
    expect(afterRemove.relations).toHaveLength(0);
  });

  it("attaches url and file entries", async () => {
    const repoRoot = await setupRepo();
    const issueDir = await writeIssue(repoRoot, "ALE-1");
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await attachCommand({ identifier: "ALE-1", url: "https://example.com" });
    const sourcePath = path.join(repoRoot, "screenshot.png");
    await writeText(sourcePath, "binary-placeholder");
    await attachCommand({ identifier: "ALE-1", file: sourcePath });

    const attachmentsRaw = await fs.readFile(
      path.join(issueDir, "attachments.yml"),
      "utf8",
    );
    expect(attachmentsRaw).toContain("type: url");
    expect(attachmentsRaw).toContain("https://example.com");
    expect(attachmentsRaw).toContain("type: file");
    expect(attachmentsRaw).toContain("attachments/screenshot.png");
    expect(
      await fs
        .stat(path.join(issueDir, "attachments", "screenshot.png"))
        .then(() => true)
        .catch(() => false),
    ).toBe(true);
  });

  it("hides triage and closed issues by default", async () => {
    const repoRoot = await setupRepo();
    await writeIssue(repoRoot, "ALE-1", {
      id: "issue-1",
      title: "Fix knobs",
      priority: 2,
      labelNames: ["bug", "ui"],
    });
    await writeIssue(repoRoot, "ALE-2", {
      id: "issue-2",
      title: "Render stable footer",
      stateId: "state-3",
      stateName: "Done",
      priority: 1,
    });
    await writeIssue(repoRoot, "ALE-3", {
      id: "issue-3",
      title: "Audit stale ideas",
      stateId: "state-5",
      stateName: "Triage",
      priority: 4,
    });
    await writeIssue(repoRoot, "ALE-4", {
      id: "issue-4",
      title: "Remove old fallback",
      stateId: "state-4",
      stateName: "Canceled",
      priority: 4,
    });
    await writeText(
      path.join(repoRoot, "issues", "ALE-1", "relations.yml"),
      "relations:\n  - relationId: rel-1\n    type: blocked-by\n    relatedIssueId: issue-2\n",
    );
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await listCommand();

    const lines = logSpy.mock.calls.map((call) => String(call[0]));
    const hasListedRow = (identifier: string) =>
      lines.some((line) =>
        new RegExp(`^\\S+\\s.+\\s${identifier}\\s\\S+\\s`).test(line),
      );

    expect(lines.some((line) => line.includes("ALE-1"))).toBe(true);
    expect(hasListedRow("ALE-2")).toBe(false);
    expect(hasListedRow("ALE-3")).toBe(false);
    expect(hasListedRow("ALE-4")).toBe(false);
    expect(lines.some((line) => line.includes("[labels: bug, ui]"))).toBe(true);
    expect(lines.some((line) => line.includes("(blocked by: ✓ ALE-2)"))).toBe(
      true,
    );
  });

  it("shows triage and closed issues when requested", async () => {
    const repoRoot = await setupRepo();
    await writeIssue(repoRoot, "ALE-1", {
      id: "issue-1",
      title: "Active issue",
    });
    await writeIssue(repoRoot, "ALE-2", {
      id: "issue-2",
      title: "Completed issue",
      stateId: "state-3",
      stateName: "Done",
    });
    await writeIssue(repoRoot, "ALE-3", {
      id: "issue-3",
      title: "Canceled issue",
      stateId: "state-4",
      stateName: "Canceled",
    });
    await writeIssue(repoRoot, "ALE-4", {
      id: "issue-4",
      title: "Triage issue",
      stateId: "state-5",
      stateName: "Triage",
    });
    vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await listCommand({ showClosed: true, showTriage: true });

    const lines = logSpy.mock.calls.map((call) => String(call[0]));
    expect(lines.some((line) => line.includes("ALE-1"))).toBe(true);
    expect(lines.some((line) => line.includes("ALE-2"))).toBe(true);
    expect(lines.some((line) => line.includes("ALE-3"))).toBe(true);
    expect(lines.some((line) => line.includes("ALE-4"))).toBe(true);
  });
});
