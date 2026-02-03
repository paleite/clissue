import fs from "node:fs/promises";
import path from "node:path";

import type { Config } from "../config.js";
import { fileExists, readDirNames, readText, writeText } from "../utils/fs.js";
import { parseYaml, stringifyYaml } from "../utils/yaml.js";
import type { Attachment } from "./attachments.js";
import { IDENTIFIER_REGEX } from "./identifiers.js";
import {
  isScalarOrScalarArray,
  type IssueFrontMatter,
  orderedFrontMatter,
  readIssue,
  touchUpdatedAt,
  writeIssueFile,
} from "./issue.js";
import { getPriorityName } from "./priority.js";
import { loadRegistries, type Registries } from "./registries.js";
import type { IssueRelation } from "./relations.js";

type DiagnosticLevel = "error" | "warning";

type Diagnostic = {
  level: DiagnosticLevel;
  message: string;
  filePath: string;
  field: string;
};

type DiagnosticBase = Omit<Diagnostic, "filePath">;

type LintOptions = {
  fix: boolean;
};

type LintConfig = Pick<Config, "dataDir" | "registriesDir" | "issuesDir">;

type RegistryLists = Pick<Registries, "teams" | "states" | "labels">;

export async function lintRepo(
  repoRoot: string,
  config: LintConfig,
  { fix }: LintOptions,
): Promise<Diagnostic[]> {
  const diagnostics: Diagnostic[] = [];
  const { teams, states, labels } = await loadRegistries(repoRoot, config);
  const issuesDir = path.join(repoRoot, config.issuesDir);
  const issueDirs = (await readDirNames(issuesDir)).filter(
    (dir) => dir !== "registry",
  );
  const issueIdMap = await buildIssueIdMap(issuesDir, issueDirs);
  const { idMapPath, priorIdMap, updatedIdMap } = await loadIdMap(
    repoRoot,
    config,
  );

  for (const issueFolder of issueDirs) {
    const issueDir = path.join(issuesDir, issueFolder);
    const folderDiagnostics = await lintIssueFolder({
      issueDir,
      issueFolder,
      registries: { teams, states, labels },
      issueIdMap,
      priorIdMap,
      updatedIdMap,
      fix,
    });
    diagnostics.push(...folderDiagnostics);
  }

  if (fix) {
    await writeText(idMapPath, `${JSON.stringify(updatedIdMap, null, 2)}\n`);
  }

  return diagnostics;
}

function getString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function getStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string");
}

function getNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value);
}

async function buildIssueIdMap(
  issuesDir: string,
  issueDirs: string[],
): Promise<Map<string, string>> {
  const issueIdMap = new Map<string, string>();
  for (const issueFolder of issueDirs) {
    const issueDir = path.join(issuesDir, issueFolder);
    const issuePath = path.join(issueDir, "issue.md");
    if (!(await fileExists(issuePath))) {
      continue;
    }
    try {
      const { frontMatter } = await readIssue(issueDir);
      const id = getString(frontMatter.id);
      if (id) {
        issueIdMap.set(id, issueFolder);
      }
    } catch {
      // Ignore parse errors here; diagnostics will be reported in main loop.
    }
  }

  return issueIdMap;
}

async function loadIdMap(repoRoot: string, config: LintConfig) {
  const idMapPath = path.join(repoRoot, config.dataDir, "issue-ids.json");
  const priorIdMap: Record<string, string> = (await fileExists(idMapPath))
    ? (JSON.parse(await readText(idMapPath)) as Record<string, string>)
    : {};
  const updatedIdMap: Record<string, string> = { ...priorIdMap };

  return { idMapPath, priorIdMap, updatedIdMap };
}

async function lintIssueFolder({
  issueDir,
  issueFolder,
  registries,
  issueIdMap,
  priorIdMap,
  updatedIdMap,
  fix,
}: {
  issueDir: string;
  issueFolder: string;
  registries: RegistryLists;
  issueIdMap: Map<string, string>;
  priorIdMap: Record<string, string>;
  updatedIdMap: Record<string, string>;
  fix?: boolean;
}): Promise<Diagnostic[]> {
  const shouldFix = Boolean(fix);
  const diagnostics: Diagnostic[] = [];
  const issuePath = path.join(issueDir, "issue.md");

  if (!IDENTIFIER_REGEX.test(issueFolder)) {
    diagnostics.push({
      level: "error",
      message: "Issue folder name does not match identifier format",
      filePath: issueDir,
      field: "folder",
    });

    return diagnostics;
  }

  if (!(await fileExists(issuePath))) {
    diagnostics.push({
      level: "error",
      message: "Issue folder missing issue.md",
      filePath: issuePath,
      field: "issue.md",
    });

    return diagnostics;
  }

  const { frontMatter, body, rawYaml } = await readIssue(issueDir);
  if (!rawYaml) {
    diagnostics.push({
      level: "error",
      message: "Missing YAML front-matter",
      filePath: issuePath,
      field: "frontMatter",
    });

    return diagnostics;
  }

  const frontMatterErrors = validateFrontMatter(frontMatter);
  for (const error of frontMatterErrors) {
    diagnostics.push({
      level: "error",
      message: error.message,
      filePath: issuePath,
      field: error.field,
    });
  }

  if (getString(frontMatter.identifier) !== issueFolder) {
    diagnostics.push({
      level: "error",
      message: "Front-matter identifier does not match folder name",
      filePath: issuePath,
      field: "identifier",
    });
  }

  const issueId = getString(frontMatter.id);
  if (priorIdMap[issueFolder] && priorIdMap[issueFolder] !== issueId) {
    diagnostics.push({
      level: "error",
      message: "Issue.id changed for existing issue",
      filePath: issuePath,
      field: "id",
    });
  }

  updatedIdMap[issueFolder] = issueId;

  const registryDiagnostics = validateRegistryReferences(
    frontMatter,
    registries,
  );
  diagnostics.push(
    ...registryDiagnostics.map((diag) => ({ ...diag, filePath: issuePath })),
  );

  const labelDiagnostics = validateLabelOrdering(
    frontMatter,
    registries.labels,
  );
  diagnostics.push(
    ...labelDiagnostics.map((diag) => ({ ...diag, filePath: issuePath })),
  );

  const formattingDiagnostics = validateFrontMatterFormatting(
    frontMatter,
    rawYaml,
  );
  diagnostics.push(
    ...formattingDiagnostics.map((diag) => ({
      ...diag,
      filePath: issuePath,
    })),
  );

  if (shouldFix) {
    const fixed = applyFixes(frontMatter, registries);
    const needsFormatFix = formattingDiagnostics.length > 0;
    if (fixed.changed || needsFormatFix) {
      const updatedFrontMatter = touchUpdatedAt(fixed.frontMatter);
      await writeIssueFile(
        issueDir,
        orderedFrontMatter(updatedFrontMatter),
        body,
      );
    }
  }

  const relationDiagnostics = await validateRelations(
    issueDir,
    issueFolder,
    issueIdMap,
  );
  diagnostics.push(
    ...relationDiagnostics.map((diag) => ({
      ...diag,
      filePath: path.join(issueDir, "relations.yml"),
    })),
  );

  const attachmentDiagnostics = await validateAttachments(issueDir);
  diagnostics.push(
    ...attachmentDiagnostics.map((diag) => ({
      ...diag,
      filePath: path.join(issueDir, "attachments.yml"),
    })),
  );

  if (shouldFix) {
    await removeEmptyYaml(path.join(issueDir, "relations.yml"), "relations");
    await removeEmptyYaml(
      path.join(issueDir, "attachments.yml"),
      "attachments",
    );
  }

  return diagnostics;
}

async function removeEmptyYaml(filePath: string, key: string): Promise<void> {
  if (!(await fileExists(filePath))) {
    return;
  }
  const raw = await readText(filePath);
  const parsed = parseYaml<Record<string, unknown>>(raw) ?? {};
  const value = parsed[key];
  if (Array.isArray(value) && value.length === 0) {
    await fs.unlink(filePath);
  }
}

function validateFrontMatter(frontMatter: IssueFrontMatter) {
  const errors: Array<{ field: string; message: string }> = [];
  const requiredFields = [
    "identifier",
    "title",
    "teamKey",
    "stateName",
    "labelNames",
    "id",
    "teamId",
    "stateId",
    "labelIds",
    "priority",
    "priorityName",
    "createdAt",
    "updatedAt",
  ];
  for (const field of requiredFields) {
    if (frontMatter[field] === undefined) {
      errors.push({ field, message: `Missing required field: ${field}` });
    }
  }
  const identifier = getString(frontMatter.identifier);
  if (identifier && !IDENTIFIER_REGEX.test(identifier)) {
    errors.push({
      field: "identifier",
      message: "Identifier does not match required format",
    });
  }
  for (const [key, value] of Object.entries(frontMatter)) {
    if (!isScalarOrScalarArray(value)) {
      errors.push({
        field: key,
        message: "Front-matter contains nested objects",
      });
    }
  }

  return errors;
}

function validateFrontMatterFormatting(
  frontMatter: IssueFrontMatter,
  rawYaml: string | null,
): DiagnosticBase[] {
  const diagnostics: DiagnosticBase[] = [];
  if (!rawYaml) {
    return diagnostics;
  }
  const normalized = orderedFrontMatter(frontMatter);
  const serialized = `${stringifyYaml(normalized).trimEnd()}\n`;
  const rawNormalized = `${rawYaml.trimEnd()}\n`;
  if (serialized !== rawNormalized) {
    diagnostics.push({
      level: "error",
      field: "frontMatter",
      message: "Front-matter is not deterministically formatted",
    });
  }

  return diagnostics;
}

function validateRegistryReferences(
  frontMatter: IssueFrontMatter,
  registries: RegistryLists,
): DiagnosticBase[] {
  const diagnostics: DiagnosticBase[] = [];
  const team = findTeam(frontMatter, registries);
  diagnostics.push(...diagnosticsForTeam(frontMatter, registries, team));
  const state = findState(frontMatter, registries);
  diagnostics.push(
    ...diagnosticsForState(frontMatter, registries, team, state),
    ...diagnosticsForLabels(frontMatter, registries),
    ...diagnosticsForPriority(frontMatter),
  );

  return diagnostics;
}

function findTeam(frontMatter: IssueFrontMatter, registries: RegistryLists) {
  return (
    registries.teams.find(
      (item) => item.id === getString(frontMatter.teamId),
    ) ?? null
  );
}

function findState(frontMatter: IssueFrontMatter, registries: RegistryLists) {
  return (
    registries.states.find(
      (item) => item.id === getString(frontMatter.stateId),
    ) ?? null
  );
}

function diagnosticsForTeam(
  frontMatter: IssueFrontMatter,
  registries: RegistryLists,
  team: RegistryLists["teams"][number] | null,
): DiagnosticBase[] {
  if (!team) {
    const available = registries.teams.map((item) => item.id).join(", ");

    return [
      {
        level: "error",
        field: "teamId",
        message: `Unknown teamId: ${getString(frontMatter.teamId)}. Available: ${available.length > 0 ? available : "none"}`,
      },
    ];
  }
  if (getString(frontMatter.teamKey) !== team.key) {
    return [
      {
        level: "error",
        field: "teamKey",
        message: `teamKey does not match teamId (${team.key})`,
      },
    ];
  }

  return [];
}

function diagnosticsForState(
  frontMatter: IssueFrontMatter,
  registries: RegistryLists,
  team: RegistryLists["teams"][number] | null,
  state: RegistryLists["states"][number] | null,
): DiagnosticBase[] {
  if (!state) {
    const available = registries.states.map((item) => item.id).join(", ");

    return [
      {
        level: "error",
        field: "stateId",
        message: `Unknown stateId: ${getString(frontMatter.stateId)}. Available: ${available.length > 0 ? available : "none"}`,
      },
    ];
  }
  if (team && state.teamId !== team.id) {
    return [
      {
        level: "error",
        field: "stateId",
        message: `State ${state.name} does not belong to team ${team.key}`,
      },
    ];
  }
  if (getString(frontMatter.stateName) !== state.name) {
    return [
      {
        level: "error",
        field: "stateName",
        message: `stateName does not match stateId (${state.name})`,
      },
    ];
  }
  if (!state.type) {
    return [
      {
        level: "error",
        field: "state.type",
        message: "Workflow state is missing required type",
      },
    ];
  }
  const allowedTypes = [
    "triage",
    "backlog",
    "unstarted",
    "started",
    "completed",
    "canceled",
  ];
  if (!allowedTypes.includes(state.type)) {
    return [
      {
        level: "error",
        field: "state.type",
        message: `Invalid workflow state type: ${state.type}`,
      },
    ];
  }

  return [];
}

function diagnosticsForLabels(
  frontMatter: IssueFrontMatter,
  registries: RegistryLists,
): DiagnosticBase[] {
  const labelIds = getStringArray(frontMatter.labelIds);
  const diagnostics: DiagnosticBase[] = [];
  for (const labelId of labelIds) {
    const label = registries.labels.find((item) => item.id === labelId);
    if (!label) {
      const available = registries.labels.map((item) => item.id).join(", ");
      diagnostics.push({
        level: "error",
        field: "labelIds",
        message: `Unknown labelId: ${labelId}. Available: ${available.length > 0 ? available : "none"}`,
      });
    }
  }

  return diagnostics;
}

function diagnosticsForPriority(
  frontMatter: IssueFrontMatter,
): DiagnosticBase[] {
  const priorityValue = getNumber(frontMatter.priority);
  const expectedPriorityName = getPriorityName(priorityValue);
  if (getString(frontMatter.priorityName) !== expectedPriorityName) {
    return [
      {
        level: "error",
        field: "priorityName",
        message: `priorityName does not match priority (${expectedPriorityName})`,
      },
    ];
  }

  return [];
}

function validateLabelOrdering(
  frontMatter: IssueFrontMatter,
  labels: Registries["labels"],
): DiagnosticBase[] {
  const diagnostics: DiagnosticBase[] = [];
  const labelIds = getStringArray(frontMatter.labelIds);
  const labelNames = getStringArray(frontMatter.labelNames);
  const mappedNames = labelIds.map(
    (id) => labels.find((item) => item.id === id)?.name ?? null,
  );
  const hasMismatch = mappedNames.some(
    (name, index) => name && labelNames[index] !== name,
  );
  if (hasMismatch) {
    diagnostics.push({
      level: "error",
      field: "labelNames",
      message: "labelNames do not match labelIds",
    });
  }
  const sortedNames = [...labelNames].sort((a, b) => a.localeCompare(b));
  if (labelNames.join("::") !== sortedNames.join("::")) {
    diagnostics.push({
      level: "error",
      field: "labelNames",
      message: "labelNames are not sorted",
    });
  }
  if (!Array.isArray(frontMatter.labelNames)) {
    diagnostics.push({
      level: "error",
      field: "labelNames",
      message: "labelNames must be present",
    });
  }

  return diagnostics;
}

function applyFixes(frontMatter: IssueFrontMatter, registries: RegistryLists) {
  let changed = false;
  const team = registries.teams.find(
    (item) => item.id === getString(frontMatter.teamId),
  );
  if (team && getString(frontMatter.teamKey) !== team.key) {
    frontMatter.teamKey = team.key;
    changed = true;
  }
  const state = registries.states.find(
    (item) => item.id === getString(frontMatter.stateId),
  );
  if (state && getString(frontMatter.stateName) !== state.name) {
    frontMatter.stateName = state.name;
    changed = true;
  }

  const labelIds = getStringArray(frontMatter.labelIds);
  const labelMap = new Map(
    registries.labels.map((label) => [label.id, label.name]),
  );
  const labels = labelIds.map((id) => ({
    id,
    name: labelMap.get(id) ?? "",
  }));
  const sorted = labels.slice().sort((a, b) => a.name.localeCompare(b.name));
  const sortedIds = sorted.map((label) => label.id);
  const sortedNames = sorted.map((label) => label.name);
  if (
    getStringArray(frontMatter.labelNames).join("::") !== sortedNames.join("::")
  ) {
    frontMatter.labelNames = sortedNames;
    changed = true;
  }
  if (
    getStringArray(frontMatter.labelIds).join("::") !== sortedIds.join("::")
  ) {
    frontMatter.labelIds = sortedIds;
    changed = true;
  }

  const expectedPriorityName = getPriorityName(getNumber(frontMatter.priority));
  if (getString(frontMatter.priorityName) !== expectedPriorityName) {
    frontMatter.priorityName = expectedPriorityName;
    changed = true;
  }

  return { frontMatter, changed };
}

async function validateRelations(
  issueDir: string,
  issueFolder: string,
  issueIdMap: Map<string, string>,
): Promise<DiagnosticBase[]> {
  const diagnostics: DiagnosticBase[] = [];
  const relationsPath = path.join(issueDir, "relations.yml");
  if (!(await fileExists(relationsPath))) {
    return diagnostics;
  }
  const raw = await readText(relationsPath);
  const parsed = parseYaml<{ relations?: IssueRelation[] }>(raw) ?? {};
  const relations = parsed.relations ?? [];
  if (relations.length === 0) {
    diagnostics.push({
      level: "warning",
      field: "relations.yml",
      message: "relations.yml is empty and can be removed",
    });

    return diagnostics;
  }
  for (const relation of relations) {
    if (!relation.relatedIssueId) {
      diagnostics.push({
        level: "error",
        field: "relatedIssueId",
        message: "Missing relatedIssueId in relation",
      });
      continue;
    }
    const exists = issueIdMap.has(relation.relatedIssueId);
    if (!exists) {
      diagnostics.push({
        level: "error",
        field: "relatedIssueId",
        message: `Unknown relatedIssueId: ${relation.relatedIssueId}`,
      });
    }
  }

  return diagnostics;
}

async function validateAttachments(
  issueDir: string,
): Promise<DiagnosticBase[]> {
  const diagnostics: DiagnosticBase[] = [];
  const attachmentsPath = path.join(issueDir, "attachments.yml");
  if (!(await fileExists(attachmentsPath))) {
    return diagnostics;
  }
  const raw = await readText(attachmentsPath);
  const parsed = parseYaml<{ attachments?: Attachment[] }>(raw) ?? {};
  const attachments = parsed.attachments ?? [];
  if (attachments.length === 0) {
    diagnostics.push({
      level: "warning",
      field: "attachments.yml",
      message: "attachments.yml is empty and can be removed",
    });
  }

  return diagnostics;
}
