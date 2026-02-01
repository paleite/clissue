import path from "path";
import readline from "readline";
import { z } from "zod";
import { writeDefaultConfig, loadConfig } from "../config.js";
import { ensureDefaultRegistries } from "../domain/registries.js";
import { ensureDir, fileExists } from "../utils/fs.js";

export async function initCommand() {
  const repoRoot = process.cwd();
  await writeDefaultConfig(repoRoot);
  const { config } = await loadConfig(repoRoot);
  const registryDir = path.join(repoRoot, config.registriesDir);
  const teamsPath = path.join(registryDir, "teams.yml");
  let teamInput = null;
  if (!(await fileExists(teamsPath))) {
    teamInput = await promptTeamInfo();
  }
  await ensureDefaultRegistries(repoRoot, config, teamInput);
  await ensureDir(path.join(repoRoot, config.dataDir));
  await ensureDir(path.join(repoRoot, config.issuesDir));
  console.log("Initialized issue-as-code config and registries.");
}

async function promptTeamInfo() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const ask = (question) =>
    new Promise((resolve) => rl.question(question, resolve));
  const name = String(await ask("Team name: ")).trim();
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
  const keyInput = String(
    await ask(`Team key (default ${suggested}): `),
  ).trim();
  const key = (keyInput || suggested).toUpperCase();
  const keySchema = z
    .string()
    .min(1, "Team key is required.")
    .regex(/^[A-Z0-9]+$/, "Team key must be uppercase letters or numbers.");
  const parsedKey = keySchema.safeParse(key);
  rl.close();
  if (!parsedKey.success) {
    throw new Error(parsedKey.error.message);
  }
  return { name, key };
}
