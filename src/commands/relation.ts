import path from "node:path";
import { loadConfig } from "../config.js";
import { readIssue, writeIssueFile, touchUpdatedAt } from "../domain/issue.js";
import {
  readRelations,
  writeRelations,
  buildRelation,
  type IssueRelation,
} from "../domain/relations.js";

type RelationOptions = {
  identifier: string;
  relatedIdentifier: string;
  type: string;
  remove?: boolean;
};

export async function relationCommand(options: RelationOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const issueDir = path.join(repoRoot, config.issuesDir, options.identifier);
  const relatedDir = path.join(
    repoRoot,
    config.issuesDir,
    options.relatedIdentifier,
  );

  const { frontMatter, body } = await readIssue(issueDir);
  const relatedIssue = await readIssue(relatedDir);

  const { relations } = await readRelations(issueDir);
  const relatedIssueId = (relatedIssue.frontMatter as { id: string }).id;

  if (options.remove) {
    const filtered = (relations as IssueRelation[]).filter(
      (relation) =>
        !(
          relation.type === options.type &&
          relation.relatedIssueId === relatedIssueId
        ),
    );
    await writeRelations(issueDir, filtered);
  } else {
    const exists = (relations as IssueRelation[]).some(
      (relation) =>
        relation.type === options.type &&
        relation.relatedIssueId === relatedIssueId,
    );
    if (!exists) {
      relations.push(buildRelation({ type: options.type, relatedIssueId }));
      await writeRelations(issueDir, relations);
    }
  }

  const updated = touchUpdatedAt(frontMatter);
  await writeIssueFile(issueDir, updated, body);
  console.log(
    `Relation ${options.remove ? "removed" : "added"} for ${options.identifier}`,
  );
}
