import path from "path";
import crypto from "crypto";
import { parseYaml, stringifyYaml } from "../utils/yaml.js";
import { readText, writeText, fileExists, copyFile } from "../utils/fs.js";

export async function readAttachments(issueDir) {
  const attachmentsPath = path.join(issueDir, "attachments.yml");
  if (!(await fileExists(attachmentsPath))) {
    return { attachments: [] };
  }
  const raw = await readText(attachmentsPath);
  const parsed = parseYaml(raw) || {};
  return { attachments: parsed.attachments ?? [] };
}

export async function writeAttachments(issueDir, attachments) {
  const attachmentsPath = path.join(issueDir, "attachments.yml");
  const content = stringifyYaml({ attachments });
  await writeText(attachmentsPath, content);
}

export async function addFileAttachment(
  issueDir,
  sourcePath,
  filename,
  createdAtIso,
) {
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

export function addUrlAttachment(url, createdAtIso) {
  return {
    id: crypto.randomUUID(),
    type: "url",
    url,
    createdAtIso,
  };
}
