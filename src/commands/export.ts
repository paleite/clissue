import path from "node:path";

import { loadConfig } from "../config.js";
import { parseIdentifier } from "../domain/identifiers.js";
import { readIssue, validateIdentifier } from "../domain/issue.js";
import {
  guardSpreadsheetFormula,
  type LinearCsvRow,
  serializeLinearCsv,
  toLinearPriority,
} from "../domain/linear-export.js";
import {
  findTeamByKey,
  loadRegistries,
  type Registries,
  type StateRegistryEntry,
  type TeamRegistryEntry,
} from "../domain/registries.js";
import { readRelations } from "../domain/relations.js";
import { readDirNames, writeText } from "../utils/fs.js";

const DEFAULT_OUTPUT_PATH = "linear-export.csv";
const CLOSED_STATE_TYPES: Record<string, true> = {
  completed: true,
  canceled: true,
  duplicate: true,
};

type ExportOptions = {
  output?: string | undefined;
  team?: string | undefined;
  open?: boolean | undefined;
};

type IssueRecord = {
  identifier: string;
  issueDir: string;
  frontMatter: Record<string, unknown>;
  body: string;
  teamId: string | null;
  teamKey: string;
  state: StateRegistryEntry | undefined;
};

type Selection = {
  records: IssueRecord[];
  openCount: number;
  relatedCount: number;
};

export async function exportCommand(options: ExportOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  const teamFilter = resolveTeamFilter(registries, options.team);
  const issuesDir = path.join(repoRoot, config.issuesDir);
  const identifiers = (await readDirNames(issuesDir))
    .filter(validateIdentifier)
    .sort(compareIdentifiers);

  const stateById = new Map(
    registries.states.map((state) => [state.id, state]),
  );
  const teamById = new Map(registries.teams.map((team) => [team.id, team]));
  const labelById = new Map(
    registries.labels.map((label) => [label.id, label.name]),
  );

  const records: IssueRecord[] = [];
  let skipped = 0;
  for (const identifier of identifiers) {
    const issueDir = path.join(issuesDir, identifier);
    const { frontMatter, body } = await readIssue(issueDir);
    const teamKey = resolveTeamKey(identifier, frontMatter, teamById);
    if (teamFilter && teamKey !== teamFilter) {
      skipped += 1;
      continue;
    }

    const teamId = readString(frontMatter.teamId);
    records.push({
      identifier,
      issueDir,
      frontMatter,
      body,
      teamId,
      teamKey,
      state: resolveIssueState(
        frontMatter,
        registries.states,
        stateById,
        teamId,
      ),
    });
  }

  const selection = options.open
    ? await selectOpenAndRelated(records)
    : { records, openCount: records.length, relatedCount: 0 };
  const rows = selection.records.map((record) =>
    buildLinearRow(record, labelById),
  );

  const requestedOutput = options.output?.trim() ?? "";
  const outputPath = path.resolve(
    repoRoot,
    requestedOutput.length > 0 ? requestedOutput : DEFAULT_OUTPUT_PATH,
  );
  await writeText(outputPath, serializeLinearCsv(rows));

  const relativePath = path.relative(repoRoot, outputPath);
  const displayPath =
    path.isAbsolute(requestedOutput) || relativePath.length === 0
      ? outputPath
      : relativePath;
  const openPart = options.open
    ? ` (${selection.openCount} open, ${selection.relatedCount} related)`
    : "";
  const skippedPart = skipped > 0 ? ` (${skipped} other team skipped)` : "";
  console.log(
    `Exported ${rows.length} issue${rows.length === 1 ? "" : "s"} to ${displayPath}${openPart}${skippedPart}`,
  );
}

/**
 * Seeds are issues whose state type is not completed or canceled. One hop of
 * relations is added in both directions, so a closed issue that links to an
 * open issue is included even when the relation is stored on the closed issue.
 */
async function selectOpenAndRelated(
  records: IssueRecord[],
): Promise<Selection> {
  const identifierById = new Map<string, string>();
  for (const record of records) {
    const id = readString(record.frontMatter.id);
    if (id) {
      identifierById.set(id, record.identifier);
    }
  }

  const adjacency = new Map<string, Set<string>>();
  for (const record of records) {
    const { relations } = await readRelations(record.issueDir);
    for (const relation of relations) {
      const relatedIdentifier = identifierById.get(relation.relatedIssueId);
      if (!relatedIdentifier || relatedIdentifier === record.identifier) {
        continue;
      }

      addNeighbor(adjacency, record.identifier, relatedIdentifier);
      addNeighbor(adjacency, relatedIdentifier, record.identifier);
    }
  }

  const selected = new Set<string>();
  let openCount = 0;
  for (const record of records) {
    if (!isClosed(record.state)) {
      selected.add(record.identifier);
      openCount += 1;
    }
  }

  let relatedCount = 0;
  for (const identifier of [...selected]) {
    for (const relatedIdentifier of adjacency.get(identifier) ?? []) {
      if (!selected.has(relatedIdentifier)) {
        selected.add(relatedIdentifier);
        relatedCount += 1;
      }
    }
  }

  return {
    records: records.filter((record) => selected.has(record.identifier)),
    openCount,
    relatedCount,
  };
}

function addNeighbor(
  adjacency: Map<string, Set<string>>,
  from: string,
  to: string,
) {
  const neighbors = adjacency.get(from);
  if (neighbors) {
    neighbors.add(to);

    return;
  }

  adjacency.set(from, new Set([to]));
}

function isClosed(state: StateRegistryEntry | undefined) {
  return state ? CLOSED_STATE_TYPES[state.type] === true : false;
}

function resolveIssueState(
  frontMatter: Record<string, unknown>,
  states: StateRegistryEntry[],
  stateById: Map<string, StateRegistryEntry>,
  teamId: string | null,
): StateRegistryEntry | undefined {
  const stateId = readString(frontMatter.stateId);

  return (
    (stateId ? stateById.get(stateId) : undefined) ??
    findStateByName(states, teamId, readString(frontMatter.stateName))
  );
}

function resolveTeamFilter(
  registries: Registries,
  input: string | undefined,
): string | null {
  const teamKey = input?.trim();
  if (!teamKey) {
    return null;
  }

  const team = findTeamByKey(registries.teams, teamKey);
  if (!team) {
    throw new RangeError(`Unknown team key: ${teamKey}`);
  }

  return team.key;
}

function buildLinearRow(
  record: IssueRecord,
  labelById: Map<string, string>,
): LinearCsvRow {
  const { frontMatter, state, teamKey, identifier } = record;
  const stateName = readString(frontMatter.stateName) ?? state?.name ?? "";
  const priority =
    typeof frontMatter.priority === "number" &&
    Number.isFinite(frontMatter.priority)
      ? frontMatter.priority
      : 0;
  const updated = readString(frontMatter.updatedAt) ?? "";
  const labelNames = readStringArray(frontMatter.labelNames);
  const labelIds = readStringArray(frontMatter.labelIds);
  const labels =
    labelNames.length > 0
      ? labelNames
      : labelIds
          .map((labelId) => labelById.get(labelId))
          .filter((name): name is string => name !== undefined);

  // clissue stores no started/completed/canceled timestamps. Supplying the
  // last-updated time lets Linear infer the correct workflow-state type when
  // the exported status name does not already exist in the target team.
  const started = state?.type === "started" ? updated : "";
  const completed = state?.type === "completed" ? updated : "";
  const canceled = state?.type === "canceled" ? updated : "";

  return {
    Id: readString(frontMatter.id) ?? identifier,
    Team: teamKey,
    Title: guardSpreadsheetFormula(readString(frontMatter.title) ?? identifier),
    Description: guardSpreadsheetFormula(record.body.trimEnd()),
    Status: stateName,
    Estimate: "",
    Priority: toLinearPriority(priority),
    Project: "",
    Creator: "",
    Assignee: "",
    Labels: labels.join(", "),
    "Cycle Number": "",
    "Cycle Name": "",
    "Cycle Start": "",
    "Cycle End": "",
    Created: readString(frontMatter.createdAt) ?? "",
    Updated: updated,
    Started: started,
    Completed: completed,
    Canceled: canceled,
    Archived: "",
  };
}

function resolveTeamKey(
  identifier: string,
  frontMatter: Record<string, unknown>,
  teamById: Map<string, TeamRegistryEntry>,
): string {
  const explicitKey = readString(frontMatter.teamKey);
  if (explicitKey) {
    return explicitKey;
  }

  const teamId = readString(frontMatter.teamId);
  const team = teamId ? teamById.get(teamId) : undefined;

  return team?.key ?? parseIdentifier(identifier)?.teamKey ?? "";
}

function findStateByName(
  states: StateRegistryEntry[],
  teamId: string | null,
  stateName: string | null,
): StateRegistryEntry | undefined {
  if (!stateName) {
    return undefined;
  }

  const normalized = stateName.toLowerCase();

  return states.find(
    (state) =>
      (!teamId || state.teamId === teamId) &&
      state.name.toLowerCase() === normalized,
  );
}

function compareIdentifiers(a: string, b: string) {
  const parsedA = parseIdentifier(a);
  const parsedB = parseIdentifier(b);
  if (parsedA && parsedB) {
    return (
      parsedA.teamKey.localeCompare(parsedB.teamKey) ||
      parsedA.number - parsedB.number
    );
  }

  return a.localeCompare(b);
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string");
}
