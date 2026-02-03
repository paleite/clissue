import path from "path";
import crypto from "crypto";
import { parseYaml, stringifyYaml } from "../utils/yaml.js";
import { readText, writeText, fileExists } from "../utils/fs.js";
import fs from "fs/promises";

export async function readRelations(issueDir: $TSFixMe) {
  const relationsPath = path.join(issueDir, "relations.yml");
  if (!(await fileExists(relationsPath))) {
    return { relations: [] };
  }
  const raw = await readText(relationsPath);
  const parsed = parseYaml(raw) || {};
  return { relations: parsed.relations ?? [] };
}

export async function writeRelations(issueDir: $TSFixMe, relations: $TSFixMe) {
  const relationsPath = path.join(issueDir, "relations.yml");
  if (!relations || relations.length === 0) {
    if (await fileExists(relationsPath)) {
      await fs.unlink(relationsPath);
    }
    return;
  }
  const content = stringifyYaml({ relations });
  await writeText(relationsPath, content);
}

export function buildRelation({
  type,
  relatedIssueId
}: $TSFixMe) {
  return {
    relationId: crypto.randomUUID(),
    type,
    relatedIssueId,
  };
}
