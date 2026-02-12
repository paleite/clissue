import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";

import { z } from "zod";

import { type Config, loadConfig } from "../config.js";
import { formatIdentifier } from "../domain/identifiers.js";
import {
  createIssueFrontMatter,
  ensureIssueBodyTemplate,
  ensureIssueFolder,
  newIssueId,
  nextIssueNumber,
  readIssue,
  touchUpdatedAt,
  writeIssueFile,
} from "../domain/issue.js";
import { getPriorityName } from "../domain/priority.js";
import { loadRegistries } from "../domain/registries.js";
import {
  buildRelation,
  readRelations,
  writeRelations,
} from "../domain/relations.js";
import {
  ensureDir,
  fileExists,
  nowIso,
  readText,
  writeText,
} from "../utils/fs.js";
import { runProviderWithRepair } from "../utils/provider.js";

const RELATION_TYPES = [
  "blocking",
  "blocked-by",
  "related",
  "duplicate-of",
] as const;

type RelationType = (typeof RELATION_TYPES)[number];

const proposeSchema = z.object({
  title: z.string().min(10),
  descriptionMarkdown: z.string().default(""),
  teamId: z.string().min(1),
  teamKey: z.string().min(1),
  stateId: z.string().min(1),
  labelIds: z.array(z.string()),
  priority: z.number().int().min(0).max(4),
  relations: z
    .array(
      z.object({
        type: z.enum(RELATION_TYPES),
        relatedIdentifier: z.string().min(1),
      }),
    )
    .default([]),
  acceptanceCriteria: z.array(z.string().min(6)).default([]),
  definitionOfDone: z.array(z.string().min(6)).default([]),
  codePointers: z
    .array(
      z.object({
        path: z.string().min(1),
        lineStart: z.number().int().positive().nullable().optional(),
        lineEnd: z.number().int().positive().nullable().optional(),
        note: z.string().min(1).nullable().optional(),
      }),
    )
    .default([]),
});

type ProposePayload = z.infer<typeof proposeSchema>;

type ProposeOptions = {
  input?: string;
  file?: string;
  accept?: boolean;
};

type ProposalPreviewInput = {
  identifier: string;
  title: string;
  teamKey: string;
  stateName: string;
  labelNames: string[];
  priority: number;
  draftDir: string;
  body: string;
  relations: ProposePayload["relations"];
};

type ValidationResult = { ok: true } | { ok: false; error: string };

function buildProposalSchemaJson(config: Config) {
  const minimum = config.minimumProposal;

  return {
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
      "relations",
      "acceptanceCriteria",
      "definitionOfDone",
      "codePointers",
    ],
    properties: {
      title: { type: "string", minLength: 10 },
      descriptionMarkdown: {
        type: "string",
        minLength: minimum.minimumDescriptionCharacters || 0,
      },
      teamId: { type: "string" },
      teamKey: { type: "string" },
      stateId: { type: "string" },
      labelIds: { type: "array", items: { type: "string" } },
      priority: { type: "integer", minimum: 0, maximum: 4 },
      relations: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["type", "relatedIdentifier"],
          properties: {
            type: { type: "string", enum: [...RELATION_TYPES] },
            relatedIdentifier: { type: "string", minLength: 1 },
          },
        },
      },
      acceptanceCriteria: {
        type: "array",
        minItems: minimum.minimumAcceptanceCriteriaCount || 0,
        items: { type: "string", minLength: 6 },
      },
      definitionOfDone: {
        type: "array",
        minItems: minimum.minimumDefinitionOfDoneCount || 0,
        items: { type: "string", minLength: 6 },
      },
      codePointers: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["path", "lineStart", "lineEnd", "note"],
          properties: {
            path: { type: "string" },
            lineStart: { type: ["integer", "null"], minimum: 1 },
            lineEnd: { type: ["integer", "null"], minimum: 1 },
            note: { type: ["string", "null"] },
          },
        },
      },
    },
  };
}

export async function proposeCommand(options: ProposeOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  const inputText = await resolveInput(options);
  z.string().min(1, "Input text required for propose").parse(inputText.trim());

  const context = {
    input: inputText,
    proposalQualityProfile: config.proposalQualityProfile,
    proposalTemplateMarkdown: config.proposalTemplateMarkdown,
    minimumProposal: config.minimumProposal,
    registries: {
      teams: registries.teams,
      states: registries.states,
      labels: registries.labels,
    },
  };

  const providerResult = await runProviderWithRepair({
    providerCommandTemplate: config.providerCommandTemplate,
    inputText: JSON.stringify(context, null, 2),
    schemaJson: buildProposalSchemaJson(config),
    maxRetries: config.maximumProviderRetries,
    dataDir: path.join(repoRoot, config.dataDir),
    validate: (payload) => validateProposalPayload(payload, config),
  });

  if ("reason" in providerResult) {
    const stdout = providerResult.stdout
      ? ` stdout=${providerResult.stdout}`
      : "";
    const stderr = providerResult.stderr
      ? ` stderr=${providerResult.stderr}`
      : "";
    throw new Error(
      `Provider failed: ${providerResult.reason}.${stdout}${stderr}`,
    );
  }

  const parsed = proposeSchema.safeParse(providerResult.payload);
  const proposal = parsed.success ? parsed.data : null;
  if (!proposal) {
    throw new TypeError("Provider returned invalid payload after retries.");
  }
  enforceMinimums(config, proposal);
  const team = registries.teams.find((item) => item.id === proposal.teamId);
  if (team?.key !== proposal.teamKey) {
    throw new RangeError("Proposed team does not match registries");
  }
  const state = registries.states.find((item) => item.id === proposal.stateId);
  if (state?.teamId !== team.id) {
    throw new RangeError("Proposed state does not belong to team");
  }
  for (const labelId of proposal.labelIds) {
    if (!registries.labels.some((item) => item.id === labelId)) {
      throw new RangeError(`Unknown labelId in proposal: ${labelId}`);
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
    title: proposal.title,
    teamKey: team.key,
    stateName: state.name,
    labelNames,
    id: newIssueId(),
    teamId: team.id,
    stateId: state.id,
    labelIds,
    priority: proposal.priority,
    priorityName: getPriorityName(proposal.priority),
    createdAt: now,
    updatedAt: now,
  });

  const body = ensureIssueBodyTemplate({
    descriptionMarkdown: buildDescriptionMarkdown(config, proposal),
    codePointers: proposal.codePointers,
  });

  const draftDir = path.join(repoRoot, config.dataDir, "drafts", identifier);
  await ensureIssueFolder(draftDir);
  await writeIssueFile(draftDir, frontMatter, body);

  renderProposalPreview({
    identifier,
    title: proposal.title,
    teamKey: team.key,
    stateName: state.name,
    labelNames,
    priority: proposal.priority,
    relations: proposal.relations,
    draftDir,
    body,
  });

  const shouldAccept =
    options.accept ?? (await promptAccept(identifier, proposal.title));
  if (!shouldAccept) {
    console.log("Proposal discarded.");

    return;
  }

  await ensureIssueFolder(issueDir);
  await writeIssueFile(issueDir, frontMatter, body);
  await updateIdMap(repoRoot, config, identifier, frontMatter.id as string);
  await applyRelations(repoRoot, config, identifier, proposal.relations);

  console.log(`Created ${identifier}`);
  console.log(`Stored at ${path.join(issueDir, "issue.md")}`);
}

function renderProposalPreview({
  identifier,
  title,
  teamKey,
  stateName,
  labelNames,
  priority,
  relations,
  draftDir,
  body,
}: ProposalPreviewInput) {
  const labels = labelNames.length > 0 ? labelNames.join(", ") : "(none)";
  const relationsText =
    relations.length > 0
      ? relations
          .map((relation) => `${relation.type}:${relation.relatedIdentifier}`)
          .join(", ")
      : "(none)";
  console.log("");
  console.log(`Proposal ${identifier}`);
  console.log(`Title: ${title}`);
  console.log(`Team: ${teamKey}`);
  console.log(`State: ${stateName}`);
  console.log(`Priority: ${priority}`);
  console.log(`Labels: ${labels}`);
  console.log(`Relations: ${relationsText}`);
  console.log(`Draft: ${draftDir}/issue.md`);
  console.log("");
  console.log(body.trimEnd());
  console.log("");
}

function enforceMinimums(config: Config, proposal: ProposePayload) {
  const minimum = config.minimumProposal;
  if (
    minimum.minimumDescriptionCharacters &&
    proposal.descriptionMarkdown.length < minimum.minimumDescriptionCharacters
  ) {
    throw new RangeError(
      `Proposal description too short (${proposal.descriptionMarkdown.length} < ${minimum.minimumDescriptionCharacters}).`,
    );
  }
  if (
    minimum.minimumAcceptanceCriteriaCount &&
    proposal.acceptanceCriteria.length < minimum.minimumAcceptanceCriteriaCount
  ) {
    throw new RangeError(
      `Not enough acceptance criteria (${proposal.acceptanceCriteria.length} < ${minimum.minimumAcceptanceCriteriaCount}).`,
    );
  }
  if (
    minimum.minimumDefinitionOfDoneCount &&
    proposal.definitionOfDone.length < minimum.minimumDefinitionOfDoneCount
  ) {
    throw new RangeError(
      `Not enough definition of done items (${proposal.definitionOfDone.length} < ${minimum.minimumDefinitionOfDoneCount}).`,
    );
  }
  const shortAc = proposal.acceptanceCriteria.find(
    (item) => item.trim().length < 6,
  );
  if (shortAc) {
    throw new RangeError(
      "Acceptance criteria items must be at least 6 characters.",
    );
  }
  const shortDod = proposal.definitionOfDone.find(
    (item) => item.trim().length < 6,
  );
  if (shortDod) {
    throw new RangeError(
      "Definition of done items must be at least 6 characters.",
    );
  }
  const placeholderAc = proposal.acceptanceCriteria.find((item) =>
    /\[PLACEHOLDER FOR AGENTS:/i.test(item),
  );
  if (placeholderAc) {
    throw new TypeError("Acceptance criteria contains placeholder text.");
  }
  const placeholderDod = proposal.definitionOfDone.find((item) =>
    /\[PLACEHOLDER FOR AGENTS:/i.test(item),
  );
  if (placeholderDod) {
    throw new TypeError("Definition of done contains placeholder text.");
  }
}

function buildDescriptionMarkdown(config: Config, proposal: ProposePayload) {
  const template = config.proposalTemplateMarkdown;
  const base = (proposal.descriptionMarkdown || "").trim();
  if (!base) {
    return template || "";
  }
  const acceptance = proposal.acceptanceCriteria
    .map((item) => `- [ ] ${item}`)
    .join("\n");
  const definition = proposal.definitionOfDone
    .map((item) => `- [ ] ${item}`)
    .join("\n");
  let result = base;
  if (!/##\\s+Acceptance criteria/i.test(result)) {
    result = `${result.trimEnd()}\n\n## Acceptance criteria\n${acceptance}\n`;
  }
  if (!/##\\s+Definition of done/i.test(result)) {
    result = `${result.trimEnd()}\n\n## Definition of done\n${definition}\n`;
  }

  return result.trimEnd();
}

function validateProposalPayload(
  payload: unknown,
  config: Config,
): ValidationResult {
  const result = proposeSchema.safeParse(payload);
  if (!result.success) {
    return { ok: false, error: result.error.message };
  }
  const proposal = result.data;
  const enforceDetailed =
    config.proposalQualityProfile === "detailed" ||
    templateHasPlaceholders(config.proposalTemplateMarkdown);
  if (enforceDetailed) {
    if (containsPlaceholder(proposal.descriptionMarkdown)) {
      return {
        ok: false,
        error: "Description contains placeholder text. Fill the sections.",
      };
    }
    const missing = findEmptySections(proposal.descriptionMarkdown, [
      "Background",
      "Problem",
      "Scope",
      "Non-goals",
      "Plan",
      "Verification",
      "Risks / Rollback",
    ]);
    if (missing.length > 0) {
      return {
        ok: false,
        error: `Missing content for sections: ${missing.join(", ")}.`,
      };
    }
  }

  return { ok: true };
}

function findEmptySections(markdown: string, headings: string[]): string[] {
  const missing: string[] = [];
  for (const heading of headings) {
    const content = extractSection(markdown, heading);
    if (!content || content.replaceAll(/\s+/g, " ").trim().length < 10) {
      missing.push(heading);
    }
  }

  return missing;
}

function extractSection(markdown: string, heading: string): string {
  const pattern = new RegExp(
    String.raw`^##\s+${escapeRegex(heading)}\s*\n([\s\S]*?)(?=^##\s+|\n#\s+|$)`,
    "mi",
  );
  const match = new RegExp(pattern).exec(markdown);
  if (!match) {
    return "";
  }

  const [firstMatch = ""] = match;

  return firstMatch.trim();
}

function escapeRegex(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\\]\\\\]/g, String.raw`\$&`);
}

function containsPlaceholder(text: string): boolean {
  return /\[PLACEHOLDER FOR AGENTS:/i.test(text);
}

function templateHasPlaceholders(template?: string): boolean {
  if (!template) {
    return false;
  }

  return /\[PLACEHOLDER FOR AGENTS:/i.test(template);
}

async function applyRelations(
  repoRoot: string,
  config: Config,
  identifier: string,
  relations: ProposePayload["relations"],
) {
  if (relations.length === 0) {
    return;
  }
  const issueDir = path.join(repoRoot, config.issuesDir, identifier);
  const { frontMatter, body, rawYaml } = await readIssue(issueDir);
  const { relations: existing } = await readRelations(issueDir);
  let changed = false;

  for (const relation of relations) {
    const relatedDir = path.join(
      repoRoot,
      config.issuesDir,
      relation.relatedIdentifier,
    );
    if (!(await fileExists(relatedDir))) {
      console.warn(
        `Relation skipped: related issue not found (${relation.relatedIdentifier}).`,
      );
      continue;
    }
    const relatedIssue = await readIssue(relatedDir);
    const relatedIssueId = (relatedIssue.frontMatter as { id: string }).id;
    const exists = existing.some(
      (entry) =>
        entry.type === relation.type && entry.relatedIssueId === relatedIssueId,
    );
    if (!exists) {
      existing.push(
        buildRelation({
          type: relation.type,
          relatedIssueId,
        }),
      );
      changed = true;
    }
  }

  if (changed) {
    await writeRelations(issueDir, existing);
    const updated = touchUpdatedAt(frontMatter);
    await writeIssueFile(issueDir, updated, body, rawYaml);
  }
}

async function resolveInput(options: ProposeOptions): Promise<string> {
  if (options.input) {
    return options.input;
  }
  if (options.file) {
    return fs.readFile(options.file, "utf8");
  }
  if (process.stdin.isTTY) {
    return "";
  }
  const chunks: Uint8Array[] = [];
  for await (const chunk of process.stdin as AsyncIterable<Uint8Array>) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString("utf8");
}

async function promptAccept(
  identifier: string,
  title: string,
): Promise<boolean> {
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

async function updateIdMap(
  repoRoot: string,
  config: Config,
  identifier: string,
  issueId: string,
): Promise<void> {
  const idMapPath = path.join(repoRoot, config.dataDir, "issue-ids.json");
  await ensureDir(path.dirname(idMapPath));
  let current: Record<string, string> = {};
  if (await fileExists(idMapPath)) {
    const parsed = JSON.parse(await readText(idMapPath)) as Record<
      string,
      string
    >;
    current = parsed;
  }
  current[identifier] = issueId;
  await writeText(idMapPath, `${JSON.stringify(current, null, 2)}\n`);
}
