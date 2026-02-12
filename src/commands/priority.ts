import path from "node:path";

import { z } from "zod";

import { loadConfig } from "../config.js";
import { readIssue, touchUpdatedAt, writeIssueFile } from "../domain/issue.js";
import { getPriorityName, listPriorities } from "../domain/priority.js";

type PriorityOptions = {
  list?: boolean;
  identifier?: string;
  priority?: string | number;
};

const priorityInputSchema = z.object({
  identifier: z
    .string()
    .min(1, "Provide --identifier and --priority, or use --list."),
  priority: z.coerce
    .number()
    .int()
    .min(0, "Priority must be a number between 0 and 4.")
    .max(4, "Priority must be a number between 0 and 4."),
});

export async function priorityCommand(options: PriorityOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);

  if (options.list) {
    listPriorityOptions();

    return;
  }

  const { identifier, priority } = priorityInputSchema.parse(options);
  const value = priority;

  const issueDir = path.join(repoRoot, config.issuesDir, identifier);
  const { frontMatter, body, rawYaml } = await readIssue(issueDir);
  const updated = touchUpdatedAt({
    ...frontMatter,
    priority: value,
    priorityName: getPriorityName(value),
  });
  await writeIssueFile(issueDir, updated, body, rawYaml);
  console.log(
    `Updated priority for ${identifier} to ${getPriorityName(value)}`,
  );
}

function listPriorityOptions() {
  for (const entry of listPriorities()) {
    console.log(`${entry.value}: ${entry.name}`);
  }
}
