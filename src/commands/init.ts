import path from "path";
import readline from "readline";
import { z } from "zod";
import { writeDefaultConfig, loadConfig } from "../config.js";
import { ensureDefaultRegistries } from "../domain/registries.js";
import { ensureDir, fileExists } from "../utils/fs.js";

export async function initCommand(options = {}) {
  const repoRoot = process.cwd();
  await writeDefaultConfig(repoRoot);
  const { config } = await loadConfig(repoRoot);
  const registryDir = path.join(repoRoot, config.registriesDir);
  const teamsPath = path.join(registryDir, "teams.yml");
  let teamInput = null;
  if (!(await fileExists(teamsPath))) {
    teamInput = await resolveTeamInfo(options);
  }
  // @ts-expect-error TS(2345) FIXME: Argument of type '{ name: any; key: any; } | null'... Remove this comment to see the full error message
  await ensureDefaultRegistries(repoRoot, config, teamInput);
  await ensureDir(path.join(repoRoot, config.dataDir));
  await ensureDir(path.join(repoRoot, config.issuesDir));
  console.log("Initialized issue-as-code config and registries.");
}

async function resolveTeamInfo(options: $TSFixMe) {
  const nameInput =
    typeof options.teamName === "string" ? options.teamName.trim() : "";
  const keyInput =
    typeof options.teamKey === "string" ? options.teamKey.trim() : "";
  if (nameInput && keyInput) {
    return validateTeamInfo(nameInput, keyInput);
  }
  return promptTeamInfo({
    name: nameInput || null,
    key: keyInput || null,
  });
}

async function promptTeamInfo(seed: $TSFixMe) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const ask = (question: $TSFixMe) =>
    new Promise((resolve) => rl.question(question, resolve));
  let name = seed?.name ? String(seed.name).trim() : "";
  if (!name) {
    name = String(await ask("Team name: ")).trim();
  }
  const nameSchema = z.string().min(1, "Team name is required.");
  const parsedName = nameSchema.safeParse(name);
  if (!parsedName.success) {
    rl.close();
    throw new Error(parsedName.error.message);
  }
  const suggested =
    name
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 3)
      .toUpperCase() || "A";
  let key =
    seed?.key && String(seed.key).trim()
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

function validateTeamInfo(name: $TSFixMe, key: $TSFixMe) {
  const nameSchema = z.string().min(1, "Team name is required.");
  const keySchema = z
    .string()
    .min(1, "Team key is required.")
    .regex(/^[A-Z0-9]+$/, "Team key must be uppercase letters or numbers.");
  const parsedName = nameSchema.safeParse(name);
  if (!parsedName.success) {
    throw new Error(parsedName.error.message);
  }
  const parsedKey = keySchema.safeParse(key);
  if (!parsedKey.success) {
    throw new Error(parsedKey.error.message);
  }
  return { name, key };
}
