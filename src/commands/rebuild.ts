import { loadConfig } from "../config.js";
import { rebuildProjection } from "../domain/projection.js";

export async function rebuildCommand() {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const dbPath = await rebuildProjection(repoRoot, config);
  console.log(`Rebuilt projection at ${dbPath}`);
}
