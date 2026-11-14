import path from "node:path";

import { loadConfig } from "../config.js";
import { resolveTeamForReading } from "../domain/clissue-state.js";
import { readIssue } from "../domain/issue.js";
import { getSingleTeam, loadRegistries } from "../domain/registries.js";
import { readRelations } from "../domain/relations.js";
import { fileExists, readDirNames } from "../utils/fs.js";

export async function listCommand(options?: {
  showTriage?: boolean;
  showClosed?: boolean;
}) {
  const showTriage = options?.showTriage ?? false;
  const showClosed = options?.showClosed ?? false;
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);
  const issuesDir = path.join(repoRoot, config.issuesDir);
  const issueFolders = (await readDirNames(issuesDir)).filter(
    (dir) => dir !== "registry",
  );
  const { team } = await resolveTeamForReading(
    repoRoot,
    config,
    registries.teams,
  );
  const teamId = team?.id ?? getSingleTeam(registries.teams)?.id ?? "";
  const statesForTeam = registries.states
    .filter((state) => state.teamId === teamId)
    .sort((a, b) => a.position - b.position);
  const stateOrder = new Map(
    statesForTeam.map((state, index) => [state.name, index]),
  );
  const issueIdMap = new Map<string, string>();
  const issueStateTypeMap = new Map<string, WorkflowStateIdentifier>();
  const issueRecords: Array<{
    folder: string;
    issueDir: string;
    title: string;
    stateName: string;
    stateType: WorkflowStateIdentifier;
    priority: number;
    teamId: string;
    labelNames: string[];
  }> = [];

  for (const folder of issueFolders) {
    const issueDir = path.join(issuesDir, folder);
    if (!(await fileExists(path.join(issueDir, "issue.md")))) {
      continue;
    }

    const { body, frontMatter } = await readIssue(issueDir);
    if (typeof frontMatter.id === "string") {
      issueIdMap.set(frontMatter.id, folder);
    }

    const title =
      (typeof frontMatter.title === "string" ? frontMatter.title : undefined) ??
      extractTitle(body) ??
      folder;
    const stateName =
      typeof frontMatter.stateName === "string"
        ? frontMatter.stateName
        : "Unknown";
    const stateType = resolveWorkflowStateType(
      registries.states,
      typeof frontMatter.stateId === "string" ? frontMatter.stateId : "",
    );
    issueStateTypeMap.set(folder, stateType);
    const priority =
      typeof frontMatter.priority === "number"
        ? frontMatter.priority
        : Number(frontMatter.priority) || 0;
    const rowTeamId =
      typeof frontMatter.teamId === "string" ? frontMatter.teamId : "";
    const labelNames = Array.isArray(frontMatter.labelNames)
      ? frontMatter.labelNames.filter(
          (name): name is string => typeof name === "string",
        )
      : [];

    if (teamId && rowTeamId !== teamId) {
      continue;
    }

    if (!showTriage && isTriageState(stateName)) {
      continue;
    }

    if (!showClosed && (stateType === "done" || stateType === "canceled")) {
      continue;
    }

    issueRecords.push({
      folder,
      issueDir,
      title,
      stateName,
      stateType,
      priority,
      teamId: rowTeamId,
      labelNames,
    });
  }

  const rows = await Promise.all(
    issueRecords.map(async (issue) => {
      const { relations } = await readRelations(issue.issueDir);
      const blockedBy = relations
        .filter((relation) => relation.type === "blocked-by")
        .map((relation) => {
          const identifier = issueIdMap.get(relation.relatedIssueId);
          if (!identifier) {
            return null;
          }

          const stateType = issueStateTypeMap.get(identifier) ?? "unknown";
          const stateGlyph = getWorkflowStateGlyph(stateType);

          return `${stateGlyph} ${identifier}`;
        })
        .filter((entry): entry is string => entry !== null)
        .sort((a, b) => a.localeCompare(b));

      return {
        ...issue,
        blockedBy,
      };
    }),
  );

  rows.sort((a, b) => {
    const aOrder = stateOrder.get(a.stateName);
    const bOrder = stateOrder.get(b.stateName);
    if (aOrder !== undefined && bOrder !== undefined) {
      return (
        aOrder - bOrder ||
        a.priority - b.priority ||
        a.folder.localeCompare(b.folder)
      );
    }

    if (aOrder !== undefined) {
      return -1;
    }

    if (bOrder !== undefined) {
      return 1;
    }

    return (
      a.stateName.localeCompare(b.stateName) ||
      a.priority - b.priority ||
      a.folder.localeCompare(b.folder)
    );
  });

  for (const row of rows) {
    const labels = row.labelNames.join(", ");
    const blockedBy = row.blockedBy.join(", ");
    const stateGlyph = getWorkflowStateGlyph(row.stateType);
    const priorityGlyph = getPriorityGlyph(row.priority);
    const priority = priorityLabel(row.priority);
    const labelsPart = labels.length > 0 ? ` [labels: ${labels}]` : "";
    const blockedByPart =
      blockedBy.length > 0 ? ` (blocked by: ${blockedBy})` : "";
    console.log(
      `${priorityGlyph} ${priority} ${row.folder} ${stateGlyph} ${row.stateName} ${row.title}${labelsPart}${blockedByPart}`,
    );
  }
}

function extractTitle(body: string): string | null {
  const match = body.match(/^#\s+(.+)$/m);

  return match?.[1]?.trim() ?? null;
}

type WorkflowStateIdentifier =
  | "backlog"
  | "todo"
  | "in-progress"
  | "done"
  | "canceled"
  | "duplicate"
  | "unknown";

const workflowStateToGlyphMap: Record<WorkflowStateIdentifier, string> = {
  backlog: "◌",
  todo: "○",
  "in-progress": "◐",
  done: "✓",
  canceled: "Ⓧ",
  duplicate: "⧉",
  unknown: "◌",
};

const priorityToGlyphMap: Record<number, string> = {
  0: "⋯",
  1: "!",
  2: "▇",
  3: "▅",
  4: "▂",
};

function getPriorityGlyph(priority: number): string {
  return priorityToGlyphMap[priority] ?? "⋯";
}

function priorityLabel(priority: number): string {
  switch (priority) {
    case 1:
      return "Urgent";
    case 2:
      return "High";
    case 3:
      return "Medium";
    case 4:
      return "Low";
    default:
      return "No priority";
  }
}

function resolveWorkflowStateType(
  states: Array<{ id: string; type?: string; name: string }>,
  stateId: string,
): WorkflowStateIdentifier {
  const match = states.find((state) => state.id === stateId);
  switch (match?.type) {
    case "backlog":
      return "backlog";
    case "unstarted":
      return "todo";
    case "started":
      return "in-progress";
    case "completed":
      return "done";
    case "canceled":
      return "canceled";
    case "duplicate":
      return "duplicate";
    default:
      return "unknown";
  }
}

function getWorkflowStateGlyph(state: WorkflowStateIdentifier): string {
  return workflowStateToGlyphMap[state];
}

function isTriageState(stateName: string): boolean {
  return stateName.trim().toLowerCase() === "triage";
}
