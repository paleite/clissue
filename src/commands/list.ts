import path from "node:path";

import { loadConfig } from "../config.js";
import { readIssue } from "../domain/issue.js";
import { fileExists, readDirNames } from "../utils/fs.js";

export async function listCommand() {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const issuesDir = path.join(repoRoot, config.issuesDir);
  const issueFolders = (await readDirNames(issuesDir)).filter(
    (dir) => dir !== "registry",
  );
  const rows: Array<{ identifier: string; title: string }> = [];

  for (const folder of issueFolders) {
    const issueDir = path.join(issuesDir, folder);
    if (!(await fileExists(path.join(issueDir, "issue.md")))) {
      continue;
    }
    const { body, frontMatter } = await readIssue(issueDir);
    const title =
      (typeof frontMatter.title === "string" ? frontMatter.title : undefined) ??
      extractTitle(body) ??
      folder;
    rows.push({ identifier: folder, title });
  }

  rows.sort((a, b) => a.identifier.localeCompare(b.identifier));
  for (const row of rows) {
    console.log(`${row.identifier} ${row.title}`);
  }
}

function extractTitle(body: string): string | null {
  const match = body.match(/^#\s+(.+)$/m);

  return match?.[1]?.trim() ?? null;
}
