import path from "node:path";

import { z } from "zod";

import { loadConfig } from "../config.js";
import { readIssue, touchUpdatedAt, writeIssueFile } from "../domain/issue.js";
import {
  loadRegistries,
  type Registries,
  type StateRegistryEntry,
} from "../domain/registries.js";

type StateOptions = {
  list?: boolean;
  identifier?: string;
  state?: string;
};

const stateInputSchema = z.object({
  identifier: z
    .string()
    .min(1, "Provide --identifier and --state, or use --list."),
  state: z.string().min(1, "Provide --identifier and --state, or use --list."),
});

export async function stateCommand(options: StateOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  if (options.list) {
    listStates(registries);

    return;
  }

  const { identifier, state: stateInput } = stateInputSchema.parse(options);

  const issueDir = path.join(repoRoot, config.issuesDir, identifier);
  const { frontMatter, body } = await readIssue(issueDir);

  const teamId =
    typeof frontMatter.teamId === "string" ? frontMatter.teamId : "";
  if (!teamId) {
    throw new TypeError("Issue front-matter missing teamId.");
  }
  const state = findState(registries, stateInput, teamId);
  if (!state) {
    throw new RangeError(`Unknown state: ${stateInput}`);
  }

  const updated = touchUpdatedAt({
    ...frontMatter,
    stateId: state.id,
    stateName: state.name,
  });
  await writeIssueFile(issueDir, updated, body);
  console.log(`Updated state for ${identifier} to ${state.name}`);
}

function listStates(registries: Registries) {
  const sorted = [...registries.states].sort((a, b) => a.position - b.position);
  for (const state of sorted) {
    console.log(`${state.name} (${state.type}) [${state.id}]`);
  }
}

function findState(
  registries: Registries,
  input: string,
  teamId: string,
): StateRegistryEntry | null {
  const normalized = input.toLowerCase();
  const candidates = registries.states.filter(
    (state) => state.teamId === teamId,
  );

  return (
    candidates.find((state) => state.id === input) ??
    candidates.find((state) => state.name.toLowerCase() === normalized) ??
    null
  );
}
