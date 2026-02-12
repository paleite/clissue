import path from "node:path";

import { type Config, loadConfig } from "../config.js";
import { readIssue } from "../domain/issue.js";
import { projectionPath, searchProjection } from "../domain/projection.js";
import { fileExists, readDirNames } from "../utils/fs.js";

type SearchOptions = {
  query: string;
};

type SearchResult = {
  identifier: string;
  title: string;
};

export async function searchCommand(options: SearchOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const dbPath = projectionPath(repoRoot, config);

  let results: SearchResult[] = [];
  if (await fileExists(dbPath)) {
    results = await searchProjection(repoRoot, config, options.query);
  } else {
    results = await fallbackSearch(repoRoot, config, options.query);
  }

  if (results.length === 0) {
    console.log("No results.");

    return;
  }

  for (const result of results) {
    console.log(`${result.identifier} ${result.title}`);
  }
}

async function fallbackSearch(
  repoRoot: string,
  config: Config,
  query: string,
): Promise<SearchResult[]> {
  const issuesDir = path.join(repoRoot, config.issuesDir);
  const issueFolders = (await readDirNames(issuesDir)).filter(
    (dir) => dir !== "registry",
  );
  const lowered = query.toLowerCase();
  const matches: SearchResult[] = [];
  for (const folder of issueFolders) {
    const issueDir = path.join(issuesDir, folder);
    const issuePath = path.join(issueDir, "issue.md");
    if (!(await fileExists(issuePath))) {
      continue;
    }

    const { body, frontMatter } = await readIssue(issueDir);
    const title =
      (typeof frontMatter.title === "string" ? frontMatter.title : undefined) ??
      extractTitle(body) ??
      folder;

    if (`${folder} ${title} ${body}`.toLowerCase().includes(lowered)) {
      matches.push({ identifier: folder, title });
    }
  }

  return matches;
}

function extractTitle(body: string): string | null {
  const match = new RegExp(/^#\s+(.+)$/m).exec(body);

  return match?.[1]?.trim() ?? null;
}
