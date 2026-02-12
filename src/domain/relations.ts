import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { fileExists, readText, writeText } from "../utils/fs.js";
import { parseYaml, stringifyYaml } from "../utils/yaml.js";

export type IssueRelation = {
  relationId: string;
  type: string;
  relatedIssueId: string;
};

export async function readRelations(
  issueDir: string,
): Promise<{ relations: IssueRelation[] }> {
  const relationsPath = path.join(issueDir, "relations.yml");
  if (!(await fileExists(relationsPath))) {
    return { relations: [] };
  }

  const raw = await readText(relationsPath);
  const parsed = parseYaml<{ relations?: IssueRelation[] }>(raw) ?? {};

  return { relations: parsed.relations ?? [] };
}

export async function writeRelations(
  issueDir: string,
  relations: IssueRelation[],
): Promise<void> {
  const relationsPath = path.join(issueDir, "relations.yml");

  if (relations.length === 0) {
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
  relatedIssueId,
}: {
  type: string;
  relatedIssueId: string;
}): IssueRelation {
  return {
    relationId: crypto.randomUUID(),
    type,
    relatedIssueId,
  };
}
