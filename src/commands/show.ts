import path from "path";
import { loadConfig } from "../config.js";
import { readText } from "../utils/fs.js";

export async function showCommand(options: $TSFixMe) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const issuePath = path.join(
    repoRoot,
    config.issuesDir,
    options.identifier,
    "issue.md",
  );
  const content = await readText(issuePath);
  console.log(content.trimEnd());
}
