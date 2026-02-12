import path from "node:path";

import { z } from "zod";

import { loadConfig } from "../config.js";
import { readIssue, touchUpdatedAt, writeIssueFile } from "../domain/issue.js";
import {
  type LabelRegistryEntry,
  loadRegistries,
  type Registries,
} from "../domain/registries.js";

type LabelsOptions = {
  list?: boolean;
  identifier?: string;
  labels?: string;
};

const labelsInputSchema = z.object({
  identifier: z
    .string()
    .min(1, "Provide --identifier and --labels, or use --list."),
  labels: z
    .string()
    .min(1, "Provide --identifier and --labels, or use --list."),
});

export async function labelsCommand(options: LabelsOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  if (options.list) {
    listLabels(registries);

    return;
  }

  const { identifier, labels } = labelsInputSchema.parse(options);

  const issueDir = path.join(repoRoot, config.issuesDir, identifier);
  const { frontMatter, body, rawYaml } = await readIssue(issueDir);

  const labelInputs = labels
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const labelIds: string[] = [];
  const labelNames: string[] = [];
  for (const labelInput of labelInputs) {
    const label = findLabel(registries, labelInput);
    if (!label) {
      throw new RangeError(`Unknown label: ${labelInput}`);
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
  await writeIssueFile(issueDir, updated, body, rawYaml);
  console.log(`Updated labels for ${identifier}`);
}

function listLabels(registries: Registries) {
  const sorted = [...registries.labels].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const label of sorted) {
    console.log(`${label.name} [${label.id}]`);
  }
}

function findLabel(
  registries: Registries,
  input: string,
): LabelRegistryEntry | null {
  const normalized = input.toLowerCase();

  return (
    registries.labels.find((label) => label.id === input) ??
    registries.labels.find(
      (label) => label.name.toLowerCase() === normalized,
    ) ??
    null
  );
}
