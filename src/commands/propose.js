import fs from "fs/promises";
import path from "path";
import readline from "readline";
import { z } from "zod";
import { loadConfig } from "../config.js";
import { loadRegistries } from "../domain/registries.js";
import { runProviderWithRepair } from "../utils/provider.js";
import {
  createIssueFrontMatter,
  ensureIssueBodyTemplate,
  ensureIssueFolder,
  newIssueId,
  nextIssueNumber,
  writeIssueFile,
} from "../domain/issue.js";
import { formatIdentifier } from "../domain/identifiers.js";
import {
  nowIso,
  ensureDir,
  writeText,
  fileExists,
  readText,
} from "../utils/fs.js";

const proposeSchema = z.object({
  title: z.string().min(1),
  descriptionMarkdown: z.string().default(""),
  teamId: z.string().min(1),
  teamKey: z.string().min(1),
  stateId: z.string().min(1),
  labelIds: z.array(z.string()),
  priority: z.number().int().min(0),
  codePointers: z.array(z.string()).optional(),
});

const proposeSchemaJson = {
  type: "object",
  additionalProperties: false,
  required: [
    "title",
    "descriptionMarkdown",
    "teamId",
    "teamKey",
    "stateId",
    "labelIds",
    "priority",
  ],
  properties: {
    title: { type: "string" },
    descriptionMarkdown: { type: "string" },
    teamId: { type: "string" },
    teamKey: { type: "string" },
    stateId: { type: "string" },
    labelIds: { type: "array", items: { type: "string" } },
    priority: { type: "integer", minimum: 0 },
    codePointers: { type: "array", items: { type: "string" } },
  },
};

export async function proposeCommand(options) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  const inputText = await resolveInput(options);
  if (!inputText || inputText.trim().length === 0) {
    throw new Error("Input text required for propose");
  }

  const context = {
    input: inputText,
    registries: {
      teams: registries.teams,
      states: registries.states,
      labels: registries.labels,
    },
  };

  const providerResult = await runProviderWithRepair({
    providerCommandTemplate: config.providerCommandTemplate,
    inputText: JSON.stringify(context, null, 2),
    schemaJson: proposeSchemaJson,
    maxRetries: config.maximumProviderRetries,
    dataDir: path.join(repoRoot, config.dataDir),
    validate: (payload) => {
      const result = proposeSchema.safeParse(payload);
      if (result.success) {
        return { ok: true };
      }
      return { ok: false, error: result.error.message };
    },
  });

  if ("reason" in providerResult) {
    throw new Error(`Provider failed: ${providerResult.reason}`);
  }

  const parsed = proposeSchema.safeParse(providerResult.payload);
  const proposal = parsed.success ? parsed.data : null;
  if (!proposal) {
    throw new Error("Provider returned invalid payload after retries.");
  }
  const team = registries.teams.find((item) => item.id === proposal.teamId);
  if (!team || team.key !== proposal.teamKey) {
    throw new Error("Proposed team does not match registries");
  }
  const state = registries.states.find((item) => item.id === proposal.stateId);
  if (!state || state.teamId !== team.id) {
    throw new Error("Proposed state does not belong to team");
  }
  for (const labelId of proposal.labelIds) {
    if (!registries.labels.find((item) => item.id === labelId)) {
      throw new Error(`Unknown labelId in proposal: ${labelId}`);
    }
  }

  const issuesDir = path.join(repoRoot, config.issuesDir);
  const nextNumber = await nextIssueNumber(issuesDir, team.key);
  const identifier = formatIdentifier(team.key, nextNumber);
  const issueDir = path.join(issuesDir, identifier);

  const now = nowIso();
  const labelPairs = proposal.labelIds.map((id) => ({
    id,
    name: registries.labels.find((label) => label.id === id)?.name ?? "",
  }));
  const sortedLabels = labelPairs
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));
  const labelNames = sortedLabels.map((label) => label.name);
  const labelIds = sortedLabels.map((label) => label.id);
  const frontMatter = createIssueFrontMatter({
    identifier,
    teamKey: team.key,
    stateName: state.name,
    labelNames,
    id: newIssueId(),
    teamId: team.id,
    stateId: state.id,
    labelIds,
    priority: proposal.priority,
    createdAtIso: now,
    updatedAtIso: now,
  });

  const body = ensureIssueBodyTemplate({
    title: proposal.title,
    descriptionMarkdown: proposal.descriptionMarkdown,
    codePointers: proposal.codePointers,
  });

  const draftDir = path.join(repoRoot, config.dataDir, "drafts", identifier);
  await ensureIssueFolder(draftDir);
  await writeIssueFile(draftDir, frontMatter, body);

  const shouldAccept =
    options.accept ?? (await promptAccept(identifier, proposal.title));
  if (!shouldAccept) {
    console.log("Proposal discarded.");
    return;
  }

  await ensureIssueFolder(issueDir);
  await writeIssueFile(issueDir, frontMatter, body);
  await updateIdMap(repoRoot, config, identifier, frontMatter.id);

  console.log(`Created ${identifier}`);
}

async function resolveInput(options) {
  if (options.input) {
    return options.input;
  }
  if (options.file) {
    return fs.readFile(options.file, "utf8");
  }
  if (process.stdin.isTTY) {
    return "";
  }
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function promptAccept(identifier, title) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await new Promise((resolve) => {
    rl.question(`Accept proposal ${identifier} (${title})? [y/N] `, resolve);
  });
  rl.close();
  return String(answer).trim().toLowerCase() === "y";
}

async function updateIdMap(repoRoot, config, identifier, issueId) {
  const idMapPath = path.join(repoRoot, config.dataDir, "issue-ids.json");
  await ensureDir(path.dirname(idMapPath));
  let current = {};
  if (await fileExists(idMapPath)) {
    current = JSON.parse(await readText(idMapPath));
  }
  current[identifier] = issueId;
  await writeText(idMapPath, `${JSON.stringify(current, null, 2)}\n`);
}
