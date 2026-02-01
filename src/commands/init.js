import path from "path";
import { writeDefaultConfig, loadConfig } from "../config.js";
import { ensureDefaultRegistries } from "../domain/registries.js";
import { ensureDir } from "../utils/fs.js";

export async function initCommand() {
  const repoRoot = process.cwd();
  await writeDefaultConfig(repoRoot);
  const { config } = await loadConfig(repoRoot);
  await ensureDefaultRegistries(repoRoot, config);
  await ensureDir(path.join(repoRoot, config.dataDir));
  await ensureDir(path.join(repoRoot, config.issuesDir));
  console.log("Initialized issue-as-code config and registries.");
}
