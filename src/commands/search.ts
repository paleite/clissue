import path from "path";
import { loadConfig } from "../config.js";
import { fileExists, readDirNames } from "../utils/fs.js";
import { searchProjection, projectionPath } from "../domain/projection.js";
import { readIssue } from "../domain/issue.js";

export async function searchCommand(options: $TSFixMe) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const dbPath = projectionPath(repoRoot, config);

  let results = [];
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
  repoRoot: $TSFixMe,
  config: $TSFixMe,
  query: $TSFixMe,
) {
  const issuesDir = path.join(repoRoot, config.issuesDir);
  const issueFolders = (await readDirNames(issuesDir)).filter(
    (dir) => dir !== "registry",
  );
  const lowered = query.toLowerCase();
  const matches = [];
  for (const folder of issueFolders) {
    const issueDir = path.join(issuesDir, folder);
    const issuePath = path.join(issueDir, "issue.md");
    if (!(await fileExists(issuePath))) {
      continue;
    }
    const { body, frontMatter } = await readIssue(issueDir);
    const title = frontMatter?.title ?? extractTitle(body) ?? folder;
    if (`${folder} ${title} ${body}`.toLowerCase().includes(lowered)) {
      matches.push({ identifier: folder, title });
    }
  }
  return matches;
}

function extractTitle(body: $TSFixMe) {
  const match = body.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : null;
}
