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
import { findTeamByKey, loadRegistries } from "../domain/registries.js";
import {
  rememberLastTeamId,
  resolveTeamForReading,
} from "../domain/clissue-state.js";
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

  const hasExplicitTeamKey =
    typeof options.teamKey === "string" && options.teamKey.length > 0;
  let team: ReturnType<typeof findTeamByKey> | null = null;
  if (hasExplicitTeamKey) {
    const explicitTeamKey = options.teamKey as string;
    team = findTeamByKey(registries.teams, explicitTeamKey);
  }

  if (!team && !hasExplicitTeamKey) {
    const resolved = await resolveTeamForReading(
      repoRoot,
      config,
      registries.teams,
    );
    team =
      resolved.source === "saved" || resolved.source === "single"
        ? resolved.team
        : null;

    if (resolved.source === "single" && team) {
      await rememberLastTeamId(repoRoot, config, team.id);
    }
  }

  if (!team) {
    if (registries.teams.length === 0) {
      throw new RangeError("No teams configured.");
    }

    if (typeof options.teamKey === "string" && options.teamKey.length > 0) {
      throw new RangeError(`Unknown team key: ${options.teamKey}`);
    }

    throw new RangeError(
      "Multiple teams configured. Pass --team-key <teamKey> once to pick the team.",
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
  await rememberLastTeamId(repoRoot, config, team.id);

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
