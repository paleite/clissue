import path from "node:path";
import readline from "node:readline";

import { z } from "zod";

import { loadConfig, upgradeConfig, writeDefaultConfig } from "../config.js";
import {
  ensureDefaultRegistries,
  type TeamInput,
} from "../domain/registries.js";
import { ensureDir, fileExists } from "../utils/fs.js";

type InitOptions = {
  teamName?: string;
  teamKey?: string;
  upgrade?: boolean;
};

type TeamSeed = {
  name?: string | undefined;
  key?: string | undefined;
};

const teamSchema = z.object({
  name: z.string().min(1, "Team name is required."),
  key: z
    .string()
    .min(1, "Team key is required.")
    .regex(/^[A-Z0-9]+$/, "Team key must be uppercase letters or numbers."),
});

export async function initCommand(options: InitOptions = {}) {
  const repoRoot = process.cwd();
  await writeDefaultConfig(repoRoot);
  if (options.upgrade) {
    const upgradeResult = await upgradeConfig(repoRoot);
    if (upgradeResult.updated) {
      console.log(`Upgraded config: ${upgradeResult.changes.join("; ")}`);
    } else {
      console.log("Config already up to date.");
    }
  }
  const { config } = await loadConfig(repoRoot);
  const registryDir = path.join(repoRoot, config.registriesDir);
  const teamsPath = path.join(registryDir, "teams.yml");
  let teamInput: TeamInput | null = null;
  if (!(await fileExists(teamsPath))) {
    teamInput = await resolveTeamInfo(options);
  }

  await ensureDefaultRegistries(repoRoot, config, teamInput);
  await ensureDir(path.join(repoRoot, config.dataDir));
  await ensureDir(path.join(repoRoot, config.issuesDir));
  console.log("Initialized clissue config and registries.");
}

async function resolveTeamInfo(options: InitOptions): Promise<TeamInput> {
  const nameInput =
    typeof options.teamName === "string" ? options.teamName.trim() : "";
  const keyInput =
    typeof options.teamKey === "string" ? options.teamKey.trim() : "";
  if (nameInput && keyInput) {
    return validateTeamInfo(nameInput, keyInput);
  }

  return promptTeamInfo({
    name: nameInput || undefined,
    key: keyInput || undefined,
  });
}

async function promptTeamInfo(seed: TeamSeed): Promise<TeamInput> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const ask = (question: string) =>
    new Promise((resolve) => rl.question(question, resolve));
  let name = seed.name ? String(seed.name).trim() : "";
  if (!name) {
    name = String(await ask("Team name: ")).trim();
  }

  const nameSchema = z.string().min(1, "Team name is required.");
  const parsedName = nameSchema.safeParse(name);
  if (!parsedName.success) {
    rl.close();
    throw new TypeError(parsedName.error.message);
  }

  const suggested =
    name
      .replaceAll(/[^A-Za-z]/g, "")
      .slice(0, 3)
      .toUpperCase() || "A";
  let key =
    seed.key && String(seed.key).trim()
      ? String(seed.key).trim().toUpperCase()
      : "";
  if (!key) {
    const keyPrompt = `Team key (default ${suggested}): `;
    const answer = String(await ask(keyPrompt)).trim();
    key = (answer || suggested).toUpperCase();
  }

  rl.close();

  return validateTeamInfo(name, key);
}

function validateTeamInfo(name: string, key: string): TeamInput {
  return teamSchema.parse({ name, key });
}
