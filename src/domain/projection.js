import path from "path";
import Database from "better-sqlite3";
import { readDirNames, fileExists, ensureDir } from "../utils/fs.js";
import { readIssue } from "./issue.js";

export function projectionPath(repoRoot, config) {
  return path.join(repoRoot, config.dataDir, "issue-as-code.sqlite");
}

export async function rebuildProjection(repoRoot, config) {
  const dbPath = projectionPath(repoRoot, config);
  await ensureDir(path.dirname(dbPath));
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.exec(`
    DROP TABLE IF EXISTS issues;
    DROP TABLE IF EXISTS issues_fts;
    CREATE TABLE issues (
      id TEXT PRIMARY KEY,
      identifier TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      teamId TEXT NOT NULL,
      stateId TEXT NOT NULL,
      priority INTEGER NOT NULL
    );
    CREATE VIRTUAL TABLE issues_fts USING fts5(identifier, title, body, content='issues', content_rowid='rowid');
  `);

  const insertIssue = db.prepare(
    "INSERT INTO issues (id, identifier, title, body, teamId, stateId, priority) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insertFts = db.prepare(
    "INSERT INTO issues_fts(rowid, identifier, title, body) VALUES (?, ?, ?, ?)",
  );

  const issuesDir = path.join(repoRoot, config.issuesDir);
  const issueFolders = (await readDirNames(issuesDir)).filter(
    (dir) => dir !== "registry",
  );
  for (const folder of issueFolders) {
    const issueDir = path.join(issuesDir, folder);
    if (!(await fileExists(path.join(issueDir, "issue.md")))) {
      continue;
    }
    const { frontMatter, body } = await readIssue(issueDir);
    const title =
      frontMatter.title ?? extractTitle(body) ?? frontMatter.identifier;
    const info = insertIssue.run(
      frontMatter.id,
      frontMatter.identifier,
      title,
      body,
      frontMatter.teamId,
      frontMatter.stateId,
      frontMatter.priority,
    );
    insertFts.run(info.lastInsertRowid, frontMatter.identifier, title, body);
  }
  db.close();
  return dbPath;
}

export function searchProjection(repoRoot, config, query) {
  const dbPath = projectionPath(repoRoot, config);
  const db = new Database(dbPath, { readonly: true });
  const stmt = db.prepare(`
    SELECT issues.identifier, issues.title
    FROM issues_fts
    JOIN issues ON issues_fts.rowid = issues.rowid
    WHERE issues_fts MATCH ?
    ORDER BY bm25(issues_fts)
    LIMIT 50
  `);
  const results = stmt.all(query);
  db.close();
  return results;
}

function extractTitle(body) {
  const match = body.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : null;
}
