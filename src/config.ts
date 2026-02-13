import path from "node:path";

import { fileExists, readText, writeText } from "./utils/fs.js";

export const BUILTIN_PROVIDER_COMMAND_TEMPLATE = String.raw`codex exec --color never --output-schema {{schemaFilePath}} --output-last-message {{outputFilePath}} "You are a code-aware issue refinement engine. You must output valid JSON only.\nRead the content of the file at: {{inputFilePath}}\nRead the JSON schema at: {{schemaFilePath}}\nReturn ONLY a single JSON object matching the schema below. No markdown. No commentary.\n\nRules:\n- Do not include extra keys.\n- If uncertain, use reasonable defaults.\n- Use empty strings/arrays when unknown.\n- If priority is not clearly inferable from the input, set it to 0 (No priority).\n- If a relationship is clearly implied (blocking, blocked-by, related, duplicate-of), include it in the relations array with the related issue identifier.\n\n{{repairInstruction}}"`;

export const DEFAULT_CONFIG_FILE = {
  maximumProviderRetries: 2,
  confidenceThreshold: 0.75,
  dataDir: ".clissue",
  registriesDir: "issues/registry",
  issuesDir: "issues",
  proposalQualityProfile: "detailed",
  proposalTemplateMarkdown:
    "## Background\n\n[PLACEHOLDER FOR AGENTS: ADD BACKGROUND INFORMATION HERE]\n\n## Problem\n\n[PLACEHOLDER FOR AGENTS: STATE THE PROBLEM CLEARLY]\n\n## Scope\n\n[PLACEHOLDER FOR AGENTS: DEFINE IN-SCOPE CHANGES]\n\n## Non-goals\n\n[PLACEHOLDER FOR AGENTS: LIST OUT-OF-SCOPE ITEMS]\n\n## Plan\n\n[PLACEHOLDER FOR AGENTS: OUTLINE THE IMPLEMENTATION STEPS]\n\n## Acceptance criteria\n- [ ] [PLACEHOLDER FOR AGENTS: ADD PASS/FAIL CONDITIONS]\n\n## Definition of done\n- [ ] [PLACEHOLDER FOR AGENTS: ADD QUALITY CHECKLIST ITEMS]\n\n## Verification\n\n[PLACEHOLDER FOR AGENTS: DESCRIBE HOW TO VERIFY]\n\n## Risks / Rollback\n\n[PLACEHOLDER FOR AGENTS: NOTE RISKS AND ROLLBACK PLAN]\n\n## Code pointers\n",
  minimumProposal: {
    minimumDescriptionCharacters: 600,
    minimumAcceptanceCriteriaCount: 3,
    minimumDefinitionOfDoneCount: 3,
  },
};

export const DEFAULT_CONFIG = {
  ...DEFAULT_CONFIG_FILE,
  providerCommandTemplate: BUILTIN_PROVIDER_COMMAND_TEMPLATE,
};

export type Config = typeof DEFAULT_CONFIG;

type PartialConfig = Partial<Config> & {
  minimumProposal?: Partial<Config["minimumProposal"]>;
};

type UpgradeResult = {
  updated: boolean;
  changes: string[];
};

export async function loadConfig(
  repoRoot: string,
): Promise<{ config: Config; configPath: string }> {
  const configPath = path.join(repoRoot, "clissue.config.json");
  if (!(await fileExists(configPath))) {
    return { config: DEFAULT_CONFIG, configPath };
  }

  const parsed = await readConfigFile(configPath);
  const minimumProposal = parsed.minimumProposal ?? {};
  const providerTemplate = resolveProviderCommandTemplate(parsed);

  return {
    config: {
      ...DEFAULT_CONFIG_FILE,
      ...parsed,
      providerCommandTemplate: providerTemplate,
      minimumProposal: {
        ...DEFAULT_CONFIG.minimumProposal,
        ...minimumProposal,
      },
    },
    configPath,
  };
}

export async function writeDefaultConfig(repoRoot: string): Promise<void> {
  const configPath = path.join(repoRoot, "clissue.config.json");
  if (await fileExists(configPath)) {
    return;
  }

  await writeText(
    configPath,
    `${JSON.stringify(DEFAULT_CONFIG_FILE, null, 2)}\n`,
  );
}

export async function upgradeConfig(repoRoot: string): Promise<UpgradeResult> {
  const configPath = path.join(repoRoot, "clissue.config.json");
  if (!(await fileExists(configPath))) {
    return { updated: false, changes: [] };
  }

  const parsed = await readConfigFile(configPath);
  const next: Record<string, unknown> = {
    ...parsed,
  };
  const changes: string[] = [];

  for (const [key, value] of Object.entries(DEFAULT_CONFIG_FILE)) {
    if (!(key in next)) {
      next[key] = value;
      changes.push(`added ${key}`);
    }
  }

  const minimumProposalDefaults = DEFAULT_CONFIG_FILE.minimumProposal;
  const rawMinimum = next.minimumProposal;
  const nextMinimum =
    rawMinimum && typeof rawMinimum === "object" && !Array.isArray(rawMinimum)
      ? { ...(rawMinimum as Record<string, unknown>) }
      : {};
  let minimumChanged = false;
  for (const [key, value] of Object.entries(minimumProposalDefaults)) {
    if (!(key in nextMinimum)) {
      nextMinimum[key] = value;
      minimumChanged = true;
    }
  }
  if (minimumChanged) {
    next.minimumProposal = nextMinimum;
    changes.push("filled missing minimumProposal defaults");
  }

  const providerTemplate = next.providerCommandTemplate;
  if (typeof providerTemplate === "string") {
    if (providerTemplate === BUILTIN_PROVIDER_COMMAND_TEMPLATE) {
      delete next.providerCommandTemplate;
      changes.push("removed providerCommandTemplate to use built-in default");
    }
  }

  if (changes.length === 0) {
    return { updated: false, changes };
  }

  await writeText(configPath, `${JSON.stringify(next, null, 2)}\n`);

  return { updated: true, changes };
}

async function readConfigFile(configPath: string): Promise<PartialConfig> {
  const raw = await readText(configPath);

  return JSON.parse(raw) as PartialConfig;
}

function resolveProviderCommandTemplate(parsed: PartialConfig): string {
  if (!Object.hasOwn(parsed, "providerCommandTemplate")) {
    return BUILTIN_PROVIDER_COMMAND_TEMPLATE;
  }

  const template = parsed.providerCommandTemplate;
  if (typeof template !== "string") {
    throw new TypeError("providerCommandTemplate must be a string when set.");
  }

  if (template.trim().length === 0) {
    throw new TypeError(
      "providerCommandTemplate must be non-empty when set. Remove the key to use the built-in default.",
    );
  }

  return template;
}
