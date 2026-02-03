import path from "path";
import crypto from "crypto";
import {
  parseFrontMatter,
  serializeFrontMatter,
} from "../utils/frontmatter.js";
import {
  readText,
  writeText,
  ensureDir,
  readDirNames,
  fileExists,
  nowIso,
} from "../utils/fs.js";
import { IDENTIFIER_REGEX } from "./identifiers.js";

const FRONT_MATTER_KEY_ORDER = [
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

export async function readIssue(issueDir) {
  const issuePath = path.join(issueDir, "issue.md");
  const raw = await readText(issuePath);
  const { frontMatter, body, rawYaml } = parseFrontMatter(raw);
  return { issuePath, frontMatter, body, rawYaml };
}

export function createIssueFrontMatter({
  identifier,
  title,
  teamKey,
  stateName,
  labelNames,
  id,
  teamId,
  stateId,
  labelIds,
  priority,
  priorityName,
  createdAt,
  updatedAt,
}) {
  const frontMatter = {
    identifier,
    title,
    teamKey,
    stateName,
    labelNames,
    id,
    teamId,
    stateId,
    labelIds,
    priority,
    priorityName,
    createdAt,
    updatedAt,
  };
  return orderedFrontMatter(frontMatter);
}

export function orderedFrontMatter(frontMatter) {
  const ordered = {};
  for (const key of FRONT_MATTER_KEY_ORDER) {
    if (Object.prototype.hasOwnProperty.call(frontMatter, key)) {
      ordered[key] = frontMatter[key];
    }
  }
  for (const key of Object.keys(frontMatter)) {
    if (!Object.prototype.hasOwnProperty.call(ordered, key)) {
      ordered[key] = frontMatter[key];
    }
  }
  return ordered;
}

export async function writeIssueFile(issueDir, frontMatter, body) {
  const issuePath = path.join(issueDir, "issue.md");
  const content = serializeFrontMatter(orderedFrontMatter(frontMatter), body);
  await writeText(issuePath, content);
}

export function newIssueId() {
  return crypto.randomUUID();
}

export function validateIdentifier(identifier) {
  return IDENTIFIER_REGEX.test(identifier);
}

export async function nextIssueNumber(issuesDir, teamKey) {
  const dirs = await readDirNames(issuesDir);
  let max = 0;
  for (const dir of dirs) {
    const parts = dir.split("-");
    if (parts[0] !== teamKey) {
      continue;
    }
    const parsed = Number(parts[1]);
    if (!Number.isNaN(parsed) && parsed > max) {
      max = parsed;
    }
  }
  return max + 1;
}

export function ensureRelationsFileContent() {
  return "relations: []\n";
}

export function ensureAttachmentsFileContent() {
  return "attachments: []\n";
}

export async function ensureIssueFolder(issueDir) {
  await ensureDir(issueDir);
}

export function ensureIssueBodyTemplate({ descriptionMarkdown, codePointers }) {
  if (descriptionMarkdown && descriptionMarkdown.trim()) {
    return appendCodePointers(descriptionMarkdown, codePointers);
  }
  const pointersSection = formatCodePointers(codePointers);
  return `## Problem\n\n## Expected\n\n## Repro\n\n## Notes\n\n${pointersSection}`;
}

export function appendCodePointers(body, codePointers) {
  if (!codePointers || codePointers.length === 0) {
    return body;
  }
  const pointersSection = formatCodePointers(codePointers);
  if (body.includes("## Code pointers")) {
    return `${body}\n\n${pointersSection}`;
  }
  return `${body}\n\n${pointersSection}`;
}

function formatCodePointers(codePointers) {
  if (!codePointers || codePointers.length === 0) {
    return "## Code pointers\n";
  }
  const lines = codePointers.map(
    (pointer) => `- ${formatCodePointer(pointer)}`,
  );
  return `## Code pointers\n\n${lines.join("\n")}\n`;
}

function formatCodePointer(pointer) {
  if (typeof pointer === "string") {
    return pointer;
  }
  const lineStart = pointer.lineStart ? pointer.lineStart : null;
  const lineEnd = pointer.lineEnd ? pointer.lineEnd : null;
  let range = "";
  if (lineStart && lineEnd) {
    range = `:${lineStart}-${lineEnd}`;
  } else if (lineStart) {
    range = `:${lineStart}`;
  }
  const note = pointer.note ? ` (${pointer.note})` : "";
  return `${pointer.path}${range}${note}`;
}

export function touchUpdatedAt(frontMatter) {
  return { ...frontMatter, updatedAt: nowIso() };
}

export function isScalarOrScalarArray(value) {
  if (value === null) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every(
      (item) =>
        typeof item === "string" ||
        typeof item === "number" ||
        typeof item === "boolean" ||
        item === null,
    );
  }
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}
