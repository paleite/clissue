import path from "node:path";

import { z } from "zod";

import { loadConfig } from "../../config.js";
import {
  type IssueFrontMatter,
  readIssue,
  touchUpdatedAt,
  writeIssueFile,
} from "../issue.js";
import {
  loadRegistries,
  type Registries,
  type StateRegistryEntry,
} from "../registries.js";

const stateInputSchema = z.object({
  identifier: z.string().min(1, "Provide --identifier and --state."),
  state: z.string().min(1, "Provide --identifier and --state."),
});

const teamIdSchema = z.string().min(1, "Issue front-matter missing teamId.");

export async function setIssueState({
  repoRoot,
  identifier,
  state,
}: {
  repoRoot: string;
  identifier: string;
  state: string;
}): Promise<{ state: StateRegistryEntry }> {
  const validated = stateInputSchema.parse({ identifier, state });
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  const issueDir = path.join(repoRoot, config.issuesDir, validated.identifier);
  const { frontMatter, body, rawYaml } = await readIssue(issueDir);

  const teamId = teamIdSchema.parse(frontMatter.teamId);
  const resolvedState = findState(registries, validated.state, teamId);
  if (!resolvedState) {
    throw new RangeError(`Unknown state: ${validated.state}`);
  }

  const updated: IssueFrontMatter = touchUpdatedAt({
    ...frontMatter,
    stateId: resolvedState.id,
    stateName: resolvedState.name,
  });
  await writeIssueFile(issueDir, updated, body, rawYaml);

  return { state: resolvedState };
}

export function findState(
  registries: Registries,
  input: string,
  teamId: string,
): StateRegistryEntry | null {
  const normalized = input.toLowerCase();
  const candidates = registries.states.filter(
    (stateEntry) => stateEntry.teamId === teamId,
  );

  return (
    candidates.find((stateEntry) => stateEntry.id === input) ??
    candidates.find(
      (stateEntry) => stateEntry.name.toLowerCase() === normalized,
    ) ??
    null
  );
}
