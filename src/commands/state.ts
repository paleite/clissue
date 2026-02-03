import path from "path";
import { loadConfig } from "../config.js";
import { loadRegistries } from "../domain/registries.js";
import { readIssue, writeIssueFile, touchUpdatedAt } from "../domain/issue.js";

export async function stateCommand(options: $TSFixMe) {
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

  const state = findState(registries, options.state, frontMatter.teamId);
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

function listStates(registries: $TSFixMe) {
  const sorted = [...registries.states].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
  for (const state of sorted) {
    console.log(`${state.name} (${state.type}) [${state.id}]`);
  }
}

function findState(registries: $TSFixMe, input: $TSFixMe, teamId: $TSFixMe) {
  const normalized = input.toLowerCase();
  const candidates = registries.states.filter(
    (state: $TSFixMe) => state.teamId === teamId,
  );
  return (
    candidates.find((state: $TSFixMe) => state.id === input) ||
    candidates.find(
      (state: $TSFixMe) => state.name.toLowerCase() === normalized,
    ) ||
    null
  );
}
