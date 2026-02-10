import path from "node:path";

import { fileExists, readText, writeText } from "./utils/fs.js";

export const DEFAULT_CONFIG = {
  providerCommandTemplate: String.raw`codex exec --color never --output-schema {{schemaFilePath}} --output-last-message {{outputFilePath}} "You are a code-aware issue refinement engine. You must output valid JSON only.\nRead the content of the file at: {{inputFilePath}}\nRead the JSON schema at: {{schemaFilePath}}\nReturn ONLY a single JSON object matching the schema below. No markdown. No commentary.\n\nRules:\n- Do not include extra keys.\n- If uncertain, use reasonable defaults.\n- Use empty strings/arrays when unknown.\n- If priority is not clearly inferable from the input, set it to 0 (No priority).\n- If a relationship is clearly implied (blocking, blocked-by, related, duplicate-of), include it in the relations array with the related issue identifier.\n\n{{repairInstruction}}"`,
  maximumProviderRetries: 2,
  confidenceThreshold: 0.75,
  dataDir: ".issue-as-code",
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

export type Config = typeof DEFAULT_CONFIG;

export async function loadConfig(
  repoRoot: string,
): Promise<{ config: Config; configPath: string }> {
  const configPath = path.join(repoRoot, "issue-as-code.config.json");
  if (!(await fileExists(configPath))) {
    return { config: DEFAULT_CONFIG, configPath };
  }
  const raw = await readText(configPath);
  const parsed = JSON.parse(raw) as Partial<Config> & {
    minimumProposal?: Partial<Config["minimumProposal"]>;
  };
  const minimumProposal = parsed.minimumProposal ?? {};

  return {
    config: {
      ...DEFAULT_CONFIG,
      ...parsed,
      minimumProposal: {
        ...DEFAULT_CONFIG.minimumProposal,
        ...minimumProposal,
      },
    },
    configPath,
  };
}

export async function writeDefaultConfig(repoRoot: string): Promise<void> {
  const configPath = path.join(repoRoot, "issue-as-code.config.json");
  if (await fileExists(configPath)) {
    return;
  }
  await writeText(configPath, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`);
}
