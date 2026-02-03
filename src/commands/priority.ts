import path from "node:path";

import { loadConfig } from "../config.js";
import { readIssue, touchUpdatedAt, writeIssueFile } from "../domain/issue.js";
import { getPriorityName, listPriorities } from "../domain/priority.js";

type PriorityOptions = {
  list?: boolean;
  identifier?: string;
  priority?: string | number;
};

export async function priorityCommand(options: PriorityOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);

  if (options.list) {
    listPriorityOptions();

    return;
  }

  if (!options.identifier || options.priority === undefined) {
    throw new TypeError("Provide --identifier and --priority, or use --list.");
  }

  const value = Number(options.priority);
  if (Number.isNaN(value) || value < 0 || value > 4) {
    throw new RangeError("Priority must be a number between 0 and 4.");
  }

  const issueDir = path.join(repoRoot, config.issuesDir, options.identifier);
  const { frontMatter, body } = await readIssue(issueDir);
  const updated = touchUpdatedAt({
    ...frontMatter,
    priority: value,
    priorityName: getPriorityName(value),
  });
  await writeIssueFile(issueDir, updated, body);
  console.log(
    `Updated priority for ${options.identifier} to ${getPriorityName(value)}`,
  );
}

function listPriorityOptions() {
  for (const entry of listPriorities()) {
    console.log(`${entry.value}: ${entry.name}`);
  }
}
