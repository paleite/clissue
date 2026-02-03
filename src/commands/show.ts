import path from "node:path";

import { loadConfig } from "../config.js";
import { readText } from "../utils/fs.js";

type ShowOptions = {
  identifier: string;
};

export async function showCommand(options: ShowOptions) {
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
