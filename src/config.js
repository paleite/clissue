import path from "path";
import { fileExists, readText, writeText } from "./utils/fs.js";

export const DEFAULT_CONFIG = {
  providerCommandTemplate: "",
  maximumProviderRetries: 2,
  confidenceThreshold: 0.75,
  dataDir: ".issue-as-code",
  registriesDir: "issues/registry",
  issuesDir: "issues",
};

export async function loadConfig(repoRoot) {
  const configPath = path.join(repoRoot, "issue-as-code.config.json");
  if (!(await fileExists(configPath))) {
    return { config: DEFAULT_CONFIG, configPath };
  }
  const raw = await readText(configPath);
  const parsed = JSON.parse(raw);
  return { config: { ...DEFAULT_CONFIG, ...parsed }, configPath };
}

export async function writeDefaultConfig(repoRoot) {
  const configPath = path.join(repoRoot, "issue-as-code.config.json");
  if (await fileExists(configPath)) {
    return configPath;
  }
  await writeText(configPath, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`);
  return configPath;
}
