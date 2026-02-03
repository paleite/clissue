import path from "path";
// @ts-expect-error TS(7016) FIXME: Could not find a declaration file for module 'sql.... Remove this comment to see the full error message
import initSqlJs from "sql.js";
import {
  readDirNames,
  fileExists,
  ensureDir,
  readText,
  writeText,
} from "../utils/fs.js";
import { readIssue } from "./issue.js";
import { loadRegistries } from "./registries.js";
import { readAttachments } from "./attachments.js";
import { readRelations } from "./relations.js";

let sqlPromise: $TSFixMe = null;

async function getSql() {
  if (!sqlPromise) {
    sqlPromise = initSqlJs();
  }
  return sqlPromise;
}

export function projectionPath(repoRoot: $TSFixMe, config: $TSFixMe) {
  return path.join(repoRoot, config.dataDir, "issue-as-code.sqlite");
}

export async function rebuildProjection(repoRoot: $TSFixMe, config: $TSFixMe) {
  const dbPath = projectionPath(repoRoot, config);
  await ensureDir(path.dirname(dbPath));
  const SQL = await getSql();
  const db = new SQL.Database();

  db.exec(`
    DROP TABLE IF EXISTS issue_relations;
    DROP TABLE IF EXISTS attachments;
    DROP TABLE IF EXISTS issue_labels;
    DROP TABLE IF EXISTS labels;
    DROP TABLE IF EXISTS workflow_states;
    DROP TABLE IF EXISTS teams;
    DROP TABLE IF EXISTS issues;
    DROP TABLE IF EXISTS issues_fts;

    CREATE TABLE teams (
      id TEXT PRIMARY KEY,
      key TEXT NOT NULL,
      name TEXT NOT NULL
    );

    CREATE TABLE workflow_states (
      id TEXT PRIMARY KEY,
      teamId TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      position INTEGER NOT NULL
    );

    CREATE TABLE labels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      teamId TEXT NULL
    );

    CREATE TABLE issues (
      id TEXT PRIMARY KEY,
      identifier TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      teamId TEXT NOT NULL,
      stateId TEXT NOT NULL,
      priority INTEGER NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE issue_labels (
      issueId TEXT NOT NULL,
      labelId TEXT NOT NULL,
      PRIMARY KEY (issueId, labelId)
    );

    CREATE TABLE attachments (
      id TEXT PRIMARY KEY,
      issueId TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NULL,
      url TEXT NULL,
      filePath TEXT NULL,
      createdAt TEXT NULL,
      updatedAt TEXT NULL,
      metadataJson TEXT NULL,
      sourceJson TEXT NULL
    );

    CREATE TABLE issue_relations (
      id TEXT PRIMARY KEY,
      issueId TEXT NOT NULL,
      relatedIssueId TEXT NOT NULL,
      type TEXT NOT NULL
    );

  `);

  const hasFts = tryCreateFts(db);
  const { teams, states, labels } = await loadRegistries(repoRoot, config);
  const insertTeam = db.prepare(
    "INSERT INTO teams (id, key, name) VALUES (?, ?, ?)",
  );
  const insertState = db.prepare(
    "INSERT INTO workflow_states (id, teamId, name, type, position) VALUES (?, ?, ?, ?, ?)",
  );
  const insertLabel = db.prepare(
    "INSERT INTO labels (id, name, teamId) VALUES (?, ?, ?)",
  );
  const insertIssue = db.prepare(
    "INSERT INTO issues (id, identifier, title, description, teamId, stateId, priority, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const insertIssueLabel = db.prepare(
    "INSERT INTO issue_labels (issueId, labelId) VALUES (?, ?)",
  );
  const insertAttachment = db.prepare(
    "INSERT INTO attachments (id, issueId, type, title, url, filePath, createdAt, updatedAt, metadataJson, sourceJson) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const insertRelation = db.prepare(
    "INSERT INTO issue_relations (id, issueId, relatedIssueId, type) VALUES (?, ?, ?, ?)",
  );
  const insertFts = hasFts
    ? db.prepare(
        "INSERT INTO issues_fts(rowid, identifier, title, description) VALUES (?, ?, ?, ?)",
      )
    : null;

  for (const team of teams) {
    insertTeam.run([team.id, team.key, team.name]);
  }
  for (const state of states) {
    insertState.run([
      state.id,
      state.teamId,
      state.name,
      state.type,
      state.position ?? 0,
    ]);
  }
  for (const label of labels) {
    insertLabel.run([label.id, label.name, label.teamId ?? null]);
  }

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
    const description = body ?? "";
    insertIssue.run([
      frontMatter.id,
      frontMatter.identifier,
      title,
      description,
      frontMatter.teamId,
      frontMatter.stateId,
      frontMatter.priority,
      frontMatter.createdAt,
      frontMatter.updatedAt,
    ]);

    if (insertFts) {
      const rowid = db.exec("SELECT last_insert_rowid() AS id")[0].values[0][0];
      insertFts.run([rowid, frontMatter.identifier, title, description]);
    }

    const labelIds = frontMatter.labelIds ?? [];
    for (const labelId of labelIds) {
      insertIssueLabel.run([frontMatter.id, labelId]);
    }

    const { attachments } = await readAttachments(issueDir);
    for (const attachment of attachments) {
      const createdAt = attachment.createdAt || attachment.createdAtIso || null;
      insertAttachment.run([
        attachment.id,
        frontMatter.id,
        attachment.type,
        attachment.title ?? attachment.fileName ?? attachment.url ?? null,
        attachment.url ?? null,
        attachment.filePath ?? null,
        createdAt,
        createdAt,
        attachment.metadata ? JSON.stringify(attachment.metadata) : null,
        attachment.source ? JSON.stringify(attachment.source) : null,
      ]);
    }

    const { relations } = await readRelations(issueDir);
    for (const relation of relations) {
      insertRelation.run([
        relation.relationId,
        frontMatter.id,
        relation.relatedIssueId,
        relation.type,
      ]);
    }
  }

  const data = db.export();
  // @ts-expect-error TS(2345) FIXME: Argument of type 'null' is not assignable to param... Remove this comment to see the full error message
  await writeText(dbPath, Buffer.from(data), null);
  db.close();
  return dbPath;
}

export async function searchProjection(
  repoRoot: $TSFixMe,
  config: $TSFixMe,
  query: $TSFixMe,
) {
  const dbPath = projectionPath(repoRoot, config);
  if (!(await fileExists(dbPath))) {
    return [];
  }
  const SQL = await getSql();
  // @ts-expect-error TS(2345) FIXME: Argument of type 'null' is not assignable to param... Remove this comment to see the full error message
  const file = await readText(dbPath, null);
  const data = Buffer.from(file);
  const db = new SQL.Database(new Uint8Array(data));
  const hasFts = hasFtsTable(db);
  const stmt = hasFts
    ? db.prepare(`
        SELECT issues.identifier, issues.title
        FROM issues_fts
        JOIN issues ON issues_fts.rowid = issues.rowid
        WHERE issues_fts MATCH ?
        ORDER BY bm25(issues_fts)
        LIMIT 50
      `)
    : db.prepare(`
        SELECT identifier, title
        FROM issues
        WHERE identifier LIKE ? OR title LIKE ? OR description LIKE ?
        LIMIT 50
      `);
  if (hasFts) {
    stmt.bind([query]);
  } else {
    const like = `%${query}%`;
    stmt.bind([like, like, like]);
  }
  const results = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    results.push({ identifier: row.identifier, title: row.title });
  }
  stmt.free();
  db.close();
  return results;
}

function extractTitle(body: $TSFixMe) {
  const match = body.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : null;
}

function tryCreateFts(db: $TSFixMe) {
  try {
    db.exec(
      "CREATE VIRTUAL TABLE issues_fts USING fts5(identifier, title, description, content='issues', content_rowid='rowid');",
    );
    return true;
  } catch {
    return false;
  }
}

function hasFtsTable(db: $TSFixMe) {
  const res = db.exec(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='issues_fts';",
  );
  return res.length > 0 && res[0].values.length > 0;
}
