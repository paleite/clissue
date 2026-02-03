import path from "node:path";
import { loadConfig } from "../config.js";
import {
  loadRegistries,
  type Registries,
  type StateRegistryEntry,
} from "../domain/registries.js";
import { readIssue, writeIssueFile, touchUpdatedAt } from "../domain/issue.js";

type StateOptions = {
  list?: boolean;
  identifier?: string;
  state?: string;
};

export async function stateCommand(options: StateOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  if (options.list) {
    listStates(registries);
    return;
  }

  if (!options.identifier || !options.state) {
    throw new Error("Provide --identifier and --state, or use --list.");
  }

  const issueDir = path.join(repoRoot, config.issuesDir, options.identifier);
  const { frontMatter, body } = await readIssue(issueDir);

  const teamId =
    typeof frontMatter.teamId === "string" ? frontMatter.teamId : "";
  if (!teamId) {
    throw new Error("Issue front-matter missing teamId.");
  }
  const state = findState(registries, options.state, teamId);
  if (!state) {
    throw new Error(`Unknown state: ${options.state}`);
  }

  const updated = touchUpdatedAt({
    ...frontMatter,
    stateId: state.id,
    stateName: state.name,
  });
  await writeIssueFile(issueDir, updated, body);
  console.log(`Updated state for ${options.identifier} to ${state.name}`);
}

function listStates(registries: Registries) {
  const sorted = [...registries.states].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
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
    candidates.find((state) => state.id === input) ||
    candidates.find((state) => state.name.toLowerCase() === normalized) ||
    null
  );
}
