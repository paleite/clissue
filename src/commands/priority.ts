import { z } from "zod";

import { setIssuePriority } from "../domain/mutations/set-priority.js";
import { listPriorities } from "../domain/priority.js";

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

  if (options.list) {
    listPriorityOptions();

    return;
  }

  const { identifier, priority } = priorityInputSchema.parse(options);
  const result = await setIssuePriority({
    repoRoot,
    identifier,
    priority,
  });

  console.log(`Updated priority for ${identifier} to ${result.priorityName}`);
}

function listPriorityOptions() {
  for (const entry of listPriorities()) {
    console.log(`${entry.value}: ${entry.name}`);
  }
}
