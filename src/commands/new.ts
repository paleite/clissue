import path from "node:path";

import { type Config, loadConfig } from "../config.js";
import { formatIdentifier } from "../domain/identifiers.js";
import {
  createIssueFrontMatter,
  ensureIssueBodyTemplate,
  ensureIssueFolder,
  newIssueId,
  nextIssueNumber,
  writeIssueFile,
} from "../domain/issue.js";
import { getPriorityName } from "../domain/priority.js";
import {
  findTeamByKey,
  getSingleTeam,
  loadRegistries,
} from "../domain/registries.js";
import {
  ensureDir,
  fileExists,
  nowIso,
  readText,
  writeText,
} from "../utils/fs.js";

type NewOptions = {
  teamKey?: string;
  title: string;
};

export async function newCommand(options: NewOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  const team =
    typeof options.teamKey === "string" && options.teamKey.length > 0
      ? findTeamByKey(registries.teams, options.teamKey)
      : getSingleTeam(registries.teams);

  if (!team) {
    if (registries.teams.length === 0) {
      throw new RangeError("No teams configured.");
    }

    if (typeof options.teamKey === "string" && options.teamKey.length > 0) {
      throw new RangeError(`Unknown team key: ${options.teamKey}`);
    }

    throw new RangeError(
      "Multiple teams configured. Pass --team-key <teamKey>.",
    );
  }

  const state = registries.states
    .filter((item) => item.teamId === team.id)
    .sort((a, b) => a.position - b.position)[0];
  if (!state) {
    throw new RangeError(`No workflow state found for team ${team.key}`);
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
  await updateIdMap(
    repoRoot,
    config,
    identifier,
    (frontMatter as { id: string }).id,
  );

  console.log(`Created ${identifier}`);
}

async function updateIdMap(
  repoRoot: string,
  config: Config,
  identifier: string,
  issueId: string,
) {
  const idMapPath = path.join(repoRoot, config.dataDir, "issue-ids.json");
  await ensureDir(path.dirname(idMapPath));
  let current: Record<string, string> = {};

  if (await fileExists(idMapPath)) {
    const parsed = JSON.parse(await readText(idMapPath)) as Record<
      string,
      string
    >;
    current = parsed;
  }

  current[identifier] = issueId;
  await writeText(idMapPath, `${JSON.stringify(current, null, 2)}\n`);
}
