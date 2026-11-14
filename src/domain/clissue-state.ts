import path from "node:path";

import type { Config } from "../config.js";
import { ensureDir, fileExists, readText, writeText } from "../utils/fs.js";
import type { TeamRegistryEntry } from "./registries.js";

type ClissueState = {
  lastTeamId?: string;
};

export function getClissueStatePath(repoRoot: string, config: Pick<Config, "dataDir">) {
  return path.join(repoRoot, config.dataDir, "state.json");
}

export async function loadClissueState(
  repoRoot: string,
  config: Pick<Config, "dataDir">,
): Promise<ClissueState> {
  const statePath = getClissueStatePath(repoRoot, config);
  if (!(await fileExists(statePath))) {
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(await readText(statePath)) as unknown;
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }

  const lastTeamId =
    typeof (parsed as Record<string, unknown>).lastTeamId === "string"
      ? String((parsed as Record<string, unknown>).lastTeamId)
      : undefined;

  return lastTeamId ? { lastTeamId } : {};
}

export async function saveClissueState(
  repoRoot: string,
  config: Pick<Config, "dataDir">,
  state: ClissueState,
): Promise<void> {
  const statePath = getClissueStatePath(repoRoot, config);
  await ensureDir(path.dirname(statePath));
  await writeText(statePath, `${JSON.stringify(state, null, 2)}\n`);
}

export async function rememberLastTeamId(
  repoRoot: string,
  config: Pick<Config, "dataDir">,
  teamId: string,
): Promise<void> {
  await saveClissueState(repoRoot, config, { lastTeamId: teamId });
}

export type TeamSelectionSource = "saved" | "single" | "first" | "none";

export async function resolveTeamForReading(
  repoRoot: string,
  config: Pick<Config, "dataDir">,
  teams: TeamRegistryEntry[],
): Promise<{ team: TeamRegistryEntry | null; source: TeamSelectionSource }> {
  const state = await loadClissueState(repoRoot, config);
  if (state.lastTeamId) {
    const savedTeam = teams.find((team) => team.id === state.lastTeamId);
    if (savedTeam) {
      return { team: savedTeam, source: "saved" };
    }
  }

  if (teams.length === 1) {
    return { team: teams[0] ?? null, source: "single" };
  }

  return { team: teams[0] ?? null, source: teams.length > 0 ? "first" : "none" };
}
