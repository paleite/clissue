import crypto from "node:crypto";
import path from "node:path";

import { z } from "zod";

import {
  mergeFrontMatterYaml,
  parseFrontMatter,
  serializeFrontMatter,
} from "../utils/frontmatter.js";
import {
  ensureDir,
  nowIso,
  readDirNames,
  readText,
  writeText,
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

export type IssueFrontMatter = Record<string, unknown>;

export type IssueFrontMatterInput = {
  identifier: string;
  title: string;
  teamKey: string;
  stateName: string;
  labelNames: string[];
  id: string;
  teamId: string;
  stateId: string;
  labelIds: string[];
  priority: number;
  priorityName: string;
  createdAt: string;
  updatedAt: string;
};

export type CodePointer =
  | string
  | {
      path: string;
      lineStart?: number | null | undefined;
      lineEnd?: number | null | undefined;
      note?: string | null | undefined;
    };

export async function readIssue(issueDir: string): Promise<{
  issuePath: string;
  frontMatter: IssueFrontMatter;
  body: string;
  rawYaml: string | null;
}> {
  const issuePath = path.join(issueDir, "issue.md");
  const raw = await readText(issuePath);
  const { frontMatter, body, rawYaml } = parseFrontMatter(raw);

  return {
    issuePath,
    frontMatter: (frontMatter ?? {}) as IssueFrontMatter,
    body,
    rawYaml,
  };
}

export function createIssueFrontMatter(
  input: IssueFrontMatterInput,
): IssueFrontMatter {
  return orderedFrontMatter(input);
}

export function orderedFrontMatter(frontMatter: IssueFrontMatter) {
  const ordered: IssueFrontMatter = {};
  for (const key of FRONT_MATTER_KEY_ORDER) {
    if (Object.hasOwn(frontMatter, key)) {
      ordered[key] = frontMatter[key];
    }
  }

  for (const key of Object.keys(frontMatter)) {
    if (!Object.hasOwn(ordered, key)) {
      ordered[key] = frontMatter[key];
    }
  }

  return ordered;
}

export async function writeIssueFile(
  issueDir: string,
  frontMatter: IssueFrontMatter,
  body: string,
  rawYaml?: string | null,
) {
  const issuePath = path.join(issueDir, "issue.md");
  const yaml = rawYaml ? mergeFrontMatterYaml(rawYaml, frontMatter) : undefined;
  const content = yaml
    ? serializeFrontMatterFromYaml(yaml, body)
    : serializeFrontMatter(orderedFrontMatter(frontMatter), body);
  await writeText(issuePath, content);
}

export function newIssueId() {
  return crypto.randomUUID();
}

export function validateIdentifier(identifier: string) {
  return IDENTIFIER_REGEX.test(identifier);
}

export async function nextIssueNumber(
  issuesDir: string,
  teamKey: string,
): Promise<number> {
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

export async function ensureIssueFolder(issueDir: string): Promise<void> {
  await ensureDir(issueDir);
}

export function ensureIssueBodyTemplate({
  descriptionMarkdown,
  codePointers,
}: {
  descriptionMarkdown?: string;
  codePointers?: CodePointer[];
}): string {
  if (descriptionMarkdown?.trim()) {
    return appendCodePointers(descriptionMarkdown, codePointers);
  }

  const pointersSection = formatCodePointers(codePointers);

  return `## Problem\n\n## Expected\n\n## Repro\n\n## Notes\n\n${pointersSection}`;
}

export function appendCodePointers(
  body: string,
  codePointers?: CodePointer[],
): string {
  if (!codePointers || codePointers.length === 0) {
    return body;
  }

  const pointersSection = formatCodePointers(codePointers);
  if (body.includes("## Code pointers")) {
    return `${body}\n\n${pointersSection}`;
  }

  return `${body}\n\n${pointersSection}`;
}

function formatCodePointers(codePointers?: CodePointer[]): string {
  if (!codePointers || codePointers.length === 0) {
    return "## Code pointers\n";
  }

  const lines = codePointers.map(
    (pointer) => `- ${formatCodePointer(pointer)}`,
  );

  return `## Code pointers\n\n${lines.join("\n")}\n`;
}

function formatCodePointer(pointer: CodePointer): string {
  if (typeof pointer === "string") {
    return pointer;
  }

  const lineStart = pointer.lineStart ?? null;
  const lineEnd = pointer.lineEnd ?? null;
  let range = "";

  if (lineStart && lineEnd) {
    range = `:${lineStart}-${lineEnd}`;
  } else if (lineStart) {
    range = `:${lineStart}`;
  }

  const note = pointer.note ? ` (${pointer.note})` : "";

  return `${pointer.path}${range}${note}`;
}

export function touchUpdatedAt(
  frontMatter: IssueFrontMatter,
): IssueFrontMatter {
  return { ...frontMatter, updatedAt: nowIso() };
}

export function isScalarOrScalarArray(value: unknown): boolean {
  const scalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
  const scalarOrArraySchema = z.union([scalarSchema, z.array(scalarSchema)]);

  return scalarOrArraySchema.safeParse(value).success;
}

function serializeFrontMatterFromYaml(yamlText: string, body: string): string {
  const normalizedYaml = yamlText.endsWith("\n") ? yamlText : `${yamlText}\n`;
  const normalizedBody = body.endsWith("\n") ? body : `${body}\n`;

  return `---\n${normalizedYaml}---\n\n${normalizedBody}`;
}
