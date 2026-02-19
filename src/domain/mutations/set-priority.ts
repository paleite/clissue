import path from "node:path";

import { z } from "zod";

import { loadConfig } from "../../config.js";
import {
  type IssueFrontMatter,
  readIssue,
  touchUpdatedAt,
  writeIssueFile,
} from "../issue.js";
import { getPriorityName } from "../priority.js";

const priorityInputSchema = z
  .number()
  .int()
  .min(0, "Priority must be a number between 0 and 4.")
  .max(4, "Priority must be a number between 0 and 4.");

export async function setIssuePriority({
  repoRoot,
  identifier,
  priority,
}: {
  repoRoot: string;
  identifier: string;
  priority: number;
}): Promise<{ priority: number; priorityName: string }> {
  const validatedPriority = priorityInputSchema.parse(priority);
  const { config } = await loadConfig(repoRoot);

  const issueDir = path.join(repoRoot, config.issuesDir, identifier);
  const { frontMatter, body, rawYaml } = await readIssue(issueDir);

  const updated: IssueFrontMatter = touchUpdatedAt({
    ...frontMatter,
    priority: validatedPriority,
    priorityName: getPriorityName(validatedPriority),
  });

  await writeIssueFile(issueDir, updated, body, rawYaml);

  return {
    priority: validatedPriority,
    priorityName: getPriorityName(validatedPriority),
  };
}
