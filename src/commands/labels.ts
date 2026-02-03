import path from "path";
import { loadConfig } from "../config.js";
import { loadRegistries } from "../domain/registries.js";
import { readIssue, writeIssueFile, touchUpdatedAt } from "../domain/issue.js";

export async function labelsCommand(options: $TSFixMe) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  if (options.list) {
    listLabels(registries);
    return;
  }

  if (!options.identifier || !options.labels) {
    throw new Error("Provide --identifier and --labels, or use --list.");
  }

  const issueDir = path.join(repoRoot, config.issuesDir, options.identifier);
  const { frontMatter, body } = await readIssue(issueDir);

  const labelInputs = options.labels
    .split(",")
    .map((item: $TSFixMe) => item.trim())
    .filter(Boolean);
  const labelIds: $TSFixMe = [];
  const labelNames = [];
  for (const labelInput of labelInputs) {
    const label = findLabel(registries, labelInput);
    if (!label) {
      throw new Error(`Unknown label: ${labelInput}`);
    }
    labelIds.push(label.id);
    labelNames.push(label.name);
  }

  const sorted = labelNames
    .map((name, index) => ({ name, id: labelIds[index] }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const updated = touchUpdatedAt({
    ...frontMatter,
    labelIds: sorted.map((item) => item.id),
    labelNames: sorted.map((item) => item.name),
  });
  await writeIssueFile(issueDir, updated, body);
  console.log(`Updated labels for ${options.identifier}`);
}

function listLabels(registries: $TSFixMe) {
  const sorted = [...registries.labels].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const label of sorted) {
    console.log(`${label.name} [${label.id}]`);
  }
}

function findLabel(registries: $TSFixMe, input: $TSFixMe) {
  const normalized = input.toLowerCase();
  return (
    registries.labels.find((label: $TSFixMe) => label.id === input) ||
    registries.labels.find(
      (label: $TSFixMe) => label.name.toLowerCase() === normalized,
    ) ||
    null
  );
}
