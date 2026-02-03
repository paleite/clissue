import path from "node:path";
import crypto from "node:crypto";
import { parseYaml, stringifyYaml } from "../utils/yaml.js";
import { readText, writeText, fileExists, copyFile } from "../utils/fs.js";
import fs from "node:fs/promises";

export type FileAttachment = {
  id: string;
  type: "file";
  filePath: string;
  fileName: string;
  title?: string | null;
  url?: string | null;
  metadata?: unknown;
  source?: unknown;
  createdAt?: string | null;
  createdAtIso: string;
};

export type UrlAttachment = {
  id: string;
  type: "url";
  url: string;
  title?: string | null;
  metadata?: unknown;
  source?: unknown;
  createdAt?: string | null;
  createdAtIso: string;
};

export type Attachment = FileAttachment | UrlAttachment;

export async function readAttachments(
  issueDir: string,
): Promise<{ attachments: Attachment[] }> {
  const attachmentsPath = path.join(issueDir, "attachments.yml");
  if (!(await fileExists(attachmentsPath))) {
    return { attachments: [] };
  }
  const raw = await readText(attachmentsPath);
  const parsed = parseYaml<{ attachments?: Attachment[] }>(raw) || {};
  return { attachments: parsed.attachments ?? [] };
}

export async function writeAttachments(
  issueDir: string,
  attachments: Attachment[],
): Promise<void> {
  const attachmentsPath = path.join(issueDir, "attachments.yml");
  if (!attachments || attachments.length === 0) {
    if (await fileExists(attachmentsPath)) {
      await fs.unlink(attachmentsPath);
    }
    return;
  }
  const content = stringifyYaml({ attachments });
  await writeText(attachmentsPath, content);
}

export async function addFileAttachment(
  issueDir: string,
  sourcePath: string,
  filename: string | null,
  createdAtIso: string,
): Promise<FileAttachment> {
  const attachmentsDir = path.join(issueDir, "attachments");
  const fileName = filename || path.basename(sourcePath);
  const destPath = path.join(attachmentsDir, fileName);
  await copyFile(sourcePath, destPath);
  return {
    id: crypto.randomUUID(),
    type: "file",
    filePath: path.relative(issueDir, destPath),
    fileName,
    createdAtIso,
  };
}

export function addUrlAttachment(
  url: string,
  createdAtIso: string,
): UrlAttachment {
  return {
    id: crypto.randomUUID(),
    type: "url",
    url,
    createdAtIso,
  };
}
