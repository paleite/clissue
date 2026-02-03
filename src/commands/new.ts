import path from "path";
import { loadConfig } from "../config.js";
import { loadRegistries } from "../domain/registries.js";
import {
  createIssueFrontMatter,
  ensureIssueBodyTemplate,
  ensureIssueFolder,
  newIssueId,
  nextIssueNumber,
  writeIssueFile,
} from "../domain/issue.js";
import { formatIdentifier } from "../domain/identifiers.js";
import { getPriorityName } from "../domain/priority.js";
import {
  nowIso,
  writeText,
  fileExists,
  ensureDir,
  readText,
} from "../utils/fs.js";

export async function newCommand(options: $TSFixMe) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  const team = registries.teams.find(
    (item: $TSFixMe) => item.key === options.teamKey,
  );
  if (!team) {
    throw new Error(`Unknown team key: ${options.teamKey}`);
  }

  const state = registries.states
    .filter((item: $TSFixMe) => item.teamId === team.id)
    .sort(
      (a: $TSFixMe, b: $TSFixMe) => (a.position ?? 0) - (b.position ?? 0),
    )[0];
  if (!state) {
    throw new Error(`No workflow state found for team ${team.key}`);
  }

  const issuesDir = path.join(repoRoot, config.issuesDir);
  const nextNumber = await nextIssueNumber(issuesDir, team.key);
  const identifier = formatIdentifier(team.key, nextNumber);
  const issueDir = path.join(issuesDir, identifier);
  if (await fileExists(issueDir)) {
    throw new Error(`Issue folder already exists: ${identifier}`);
  }

  const now = nowIso();
  const frontMatter = createIssueFrontMatter({
    identifier,
    title: options.title,
    teamKey: team.key,
    stateName: state.name,
    labelNames: [],
    id: newIssueId(),
    teamId: team.id,
    stateId: state.id,
    labelIds: [],
    priority: 0,
    priorityName: getPriorityName(0),
    createdAt: now,
    updatedAt: now,
  });

  const body = ensureIssueBodyTemplate({});
  await ensureIssueFolder(issueDir);
  await writeIssueFile(issueDir, frontMatter, body);
  await updateIdMap(repoRoot, config, identifier, (frontMatter as $TSFixMe).id);

  console.log(`Created ${identifier}`);
}

async function updateIdMap(
  repoRoot: $TSFixMe,
  config: $TSFixMe,
  identifier: $TSFixMe,
  issueId: $TSFixMe,
) {
  const idMapPath = path.join(repoRoot, config.dataDir, "issue-ids.json");
  await ensureDir(path.dirname(idMapPath));
  let current = {};
  if (await fileExists(idMapPath)) {
    current = JSON.parse(await readText(idMapPath));
  }
  // @ts-expect-error TS(7053) FIXME: Element implicitly has an 'any' type because expre... Remove this comment to see the full error message
  current[identifier] = issueId;
  await writeText(idMapPath, `${JSON.stringify(current, null, 2)}\n`);
}
