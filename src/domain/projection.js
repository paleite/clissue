import path from "path";
import Database from "better-sqlite3";
import { readDirNames, fileExists, ensureDir } from "../utils/fs.js";
import { readIssue } from "./issue.js";
import { loadRegistries } from "./registries.js";
import { readAttachments } from "./attachments.js";
import { readRelations } from "./relations.js";

export function projectionPath(repoRoot, config) {
  return path.join(repoRoot, config.dataDir, "issue-as-code.sqlite");
}

export async function rebuildProjection(repoRoot, config) {
  const dbPath = projectionPath(repoRoot, config);
  await ensureDir(path.dirname(dbPath));
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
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
      position INTEGER NOT NULL,
      FOREIGN KEY (teamId) REFERENCES teams(id) ON DELETE CASCADE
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
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (teamId) REFERENCES teams(id) ON DELETE CASCADE,
      FOREIGN KEY (stateId) REFERENCES workflow_states(id) ON DELETE CASCADE
    );

    CREATE TABLE issue_labels (
      issueId TEXT NOT NULL,
      labelId TEXT NOT NULL,
      PRIMARY KEY (issueId, labelId),
      FOREIGN KEY (issueId) REFERENCES issues(id) ON DELETE CASCADE,
      FOREIGN KEY (labelId) REFERENCES labels(id) ON DELETE CASCADE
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
      sourceJson TEXT NULL,
      FOREIGN KEY (issueId) REFERENCES issues(id) ON DELETE CASCADE
    );

    CREATE TABLE issue_relations (
      id TEXT PRIMARY KEY,
      issueId TEXT NOT NULL,
      relatedIssueId TEXT NOT NULL,
      type TEXT NOT NULL,
      FOREIGN KEY (issueId) REFERENCES issues(id) ON DELETE CASCADE
    );

    CREATE VIRTUAL TABLE issues_fts USING fts5(identifier, title, description, content='issues', content_rowid='rowid');
  `);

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
  const insertFts = db.prepare(
    "INSERT INTO issues_fts(rowid, identifier, title, description) VALUES (?, ?, ?, ?)",
  );

  for (const team of teams) {
    insertTeam.run(team.id, team.key, team.name);
  }
  for (const state of states) {
    insertState.run(
      state.id,
      state.teamId,
      state.name,
      state.type,
      state.position ?? 0,
    );
  }
  for (const label of labels) {
    insertLabel.run(label.id, label.name, label.teamId ?? null);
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
    const info = insertIssue.run(
      frontMatter.id,
      frontMatter.identifier,
      title,
      description,
      frontMatter.teamId,
      frontMatter.stateId,
      frontMatter.priority,
      frontMatter.createdAt,
      frontMatter.updatedAt,
    );
    insertFts.run(
      info.lastInsertRowid,
      frontMatter.identifier,
      title,
      description,
    );

    const labelIds = frontMatter.labelIds ?? [];
    for (const labelId of labelIds) {
      insertIssueLabel.run(frontMatter.id, labelId);
    }

    const { attachments } = await readAttachments(issueDir);
    for (const attachment of attachments) {
      const createdAt = attachment.createdAt || attachment.createdAtIso || null;
      insertAttachment.run(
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
      );
    }

    const { relations } = await readRelations(issueDir);
    for (const relation of relations) {
      insertRelation.run(
        relation.relationId,
        frontMatter.id,
        relation.relatedIssueId,
        relation.type,
      );
    }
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
