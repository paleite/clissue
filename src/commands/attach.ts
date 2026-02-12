import path from "node:path";

import { loadConfig } from "../config.js";
import {
  addFileAttachment,
  addUrlAttachment,
  readAttachments,
  writeAttachments,
} from "../domain/attachments.js";
import { readIssue, touchUpdatedAt, writeIssueFile } from "../domain/issue.js";
import { nowIso } from "../utils/fs.js";

type AttachOptions = {
  identifier: string;
  file?: string;
  url?: string;
};

export async function attachCommand(options: AttachOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const issueDir = path.join(repoRoot, config.issuesDir, options.identifier);

  const { frontMatter, body, rawYaml } = await readIssue(issueDir);
  const { attachments } = await readAttachments(issueDir);
  const createdAtIso = nowIso();

  if (options.file) {
    const attachment = await addFileAttachment(
      issueDir,
      options.file,
      null,
      createdAtIso,
    );
    attachments.push(attachment);
  } else if (options.url) {
    attachments.push(addUrlAttachment(options.url, createdAtIso));
  } else {
    throw new TypeError("Provide --file or --url");
  }

  await writeAttachments(issueDir, attachments);
  const updated = touchUpdatedAt(frontMatter);
  await writeIssueFile(issueDir, updated, body, rawYaml);
  console.log(`Attachment added to ${options.identifier}`);
}
