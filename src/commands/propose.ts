import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { z } from "zod";
import { loadConfig, type Config } from "../config.js";
import { loadRegistries } from "../domain/registries.js";
import { runProviderWithRepair } from "../utils/provider.js";
import {
  createIssueFrontMatter,
  ensureIssueBodyTemplate,
  ensureIssueFolder,
  type IssueFrontMatter,
  newIssueId,
  nextIssueNumber,
  writeIssueFile,
} from "../domain/issue.js";
import { formatIdentifier } from "../domain/identifiers.js";
import { getPriorityName } from "../domain/priority.js";
import {
  nowIso,
  ensureDir,
  writeText,
  fileExists,
  readText,
} from "../utils/fs.js";

const proposeSchema = z.object({
  title: z.string().min(10),
  descriptionMarkdown: z.string().default(""),
  teamId: z.string().min(1),
  teamKey: z.string().min(1),
  stateId: z.string().min(1),
  labelIds: z.array(z.string()),
  priority: z.number().int().min(0).max(4),
  acceptanceCriteria: z.array(z.string().min(6)).default([]),
  definitionOfDone: z.array(z.string().min(6)).default([]),
  codePointers: z
    .array(
      z.object({
        path: z.string().min(1),
        lineStart: z
          .union([z.number().int().positive(), z.null()])
          .optional()
          .default(null),
        lineEnd: z
          .union([z.number().int().positive(), z.null()])
          .optional()
          .default(null),
        note: z.string().min(1).nullable().optional().default(null),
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
};

type ValidationResult = { ok: true } | { ok: false; error: string };

function buildProposalSchemaJson(config: Config) {
  const minimum = config.minimumProposal || {};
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
  if (!inputText || inputText.trim().length === 0) {
    throw new Error("Input text required for propose");
  }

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
    throw new Error("Provider returned invalid payload after retries.");
  }
  enforceMinimums(config, proposal);
  const team = registries.teams.find((item) => item.id === proposal.teamId);
  if (!team || team.key !== proposal.teamKey) {
    throw new Error("Proposed team does not match registries");
  }
  const state = registries.states.find((item) => item.id === proposal.stateId);
  if (!state || state.teamId !== team.id) {
    throw new Error("Proposed state does not belong to team");
  }
  for (const labelId of proposal.labelIds) {
    if (!registries.labels.some((item) => item.id === labelId)) {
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
  await updateIdMap(
    repoRoot,
    config,
    identifier,
    (frontMatter as IssueFrontMatter).id as string,
  );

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
  draftDir,
  body,
}: ProposalPreviewInput) {
  const labels = labelNames.length > 0 ? labelNames.join(", ") : "(none)";
  console.log("");
  console.log(`Proposal ${identifier}`);
  console.log(`Title: ${title}`);
  console.log(`Team: ${teamKey}`);
  console.log(`State: ${stateName}`);
  console.log(`Priority: ${priority}`);
  console.log(`Labels: ${labels}`);
  console.log(`Draft: ${draftDir}/issue.md`);
  console.log("");
  console.log(body.trimEnd());
  console.log("");
}

function enforceMinimums(config: Config, proposal: ProposePayload) {
  const minimum = config.minimumProposal || {};
  if (
    minimum.minimumDescriptionCharacters &&
    proposal.descriptionMarkdown.length < minimum.minimumDescriptionCharacters
  ) {
    throw new Error(
      `Proposal description too short (${proposal.descriptionMarkdown.length} < ${minimum.minimumDescriptionCharacters}).`,
    );
  }
  if (
    minimum.minimumAcceptanceCriteriaCount &&
    proposal.acceptanceCriteria.length < minimum.minimumAcceptanceCriteriaCount
  ) {
    throw new Error(
      `Not enough acceptance criteria (${proposal.acceptanceCriteria.length} < ${minimum.minimumAcceptanceCriteriaCount}).`,
    );
  }
  if (
    minimum.minimumDefinitionOfDoneCount &&
    proposal.definitionOfDone.length < minimum.minimumDefinitionOfDoneCount
  ) {
    throw new Error(
      `Not enough definition of done items (${proposal.definitionOfDone.length} < ${minimum.minimumDefinitionOfDoneCount}).`,
    );
  }
  const shortAc = proposal.acceptanceCriteria.find(
    (item) => item.trim().length < 6,
  );
  if (shortAc) {
    throw new Error("Acceptance criteria items must be at least 6 characters.");
  }
  const shortDod = proposal.definitionOfDone.find(
    (item) => item.trim().length < 6,
  );
  if (shortDod) {
    throw new Error("Definition of done items must be at least 6 characters.");
  }
  const placeholderAc = proposal.acceptanceCriteria.find((item) =>
    /\[PLACEHOLDER FOR AGENTS:/i.test(item),
  );
  if (placeholderAc) {
    throw new Error("Acceptance criteria contains placeholder text.");
  }
  const placeholderDod = proposal.definitionOfDone.find((item) =>
    /\[PLACEHOLDER FOR AGENTS:/i.test(item),
  );
  if (placeholderDod) {
    throw new Error("Definition of done contains placeholder text.");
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

function mergeSections(base: string, override: string): string {
  const sectionRegex = /^##\\s+(.+)$/gm;
  const sections = new Map<string, string>();
  let match;
  let currentTitle: string | null = null;
  let lastIndex = 0;

  while ((match = sectionRegex.exec(override)) !== null) {
    if (currentTitle) {
      sections.set(currentTitle, override.slice(lastIndex, match.index).trim());
    }
    const title = match[1];
    if (!title) {
      continue;
    }
    currentTitle = title.trim();
    lastIndex = match.index + match[0].length;
  }
  if (currentTitle) {
    sections.set(currentTitle, override.slice(lastIndex).trim());
  }

  let result = base;
  for (const [title, content] of sections.entries()) {
    if (!content || content.length === 0) {
      continue;
    }
    result = replaceSectionBlock(result, title, content);
  }
  return result;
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
    if (!content || content.replace(/\s+/g, " ").trim().length < 10) {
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
  const match = markdown.match(pattern);
  if (!match) {
    return "";
  }
  return match?.[1]?.trim() ?? "";
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&");
}

function replaceSectionBlock(
  markdown: string,
  heading: string,
  content: string,
): string {
  const pattern = new RegExp(
    `^##\\s+${escapeRegex(heading)}\\s*\\n[\\s\\S]*?(?=^##\\s+|\\n#\\s+|$)`,
    "mi",
  );
  if (!pattern.test(markdown)) {
    return markdown;
  }
  return markdown.replace(pattern, `## ${heading}\\n\\n${content}\\n`);
}

function containsPlaceholder(text: string): boolean {
  return /\[PLACEHOLDER FOR AGENTS:/i.test(text);
}

function templateHasPlaceholders(template?: string | null): boolean {
  if (!template) {
    return false;
  }
  return /\[PLACEHOLDER FOR AGENTS:/i.test(template);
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
  for await (const chunk of process.stdin) {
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
    current = JSON.parse(await readText(idMapPath));
  }
  current[identifier] = issueId;
  await writeText(idMapPath, `${JSON.stringify(current, null, 2)}\n`);
}
