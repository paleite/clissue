import crypto from "node:crypto";
import path from "node:path";

import type { Config } from "../config.js";
import { ensureDir, fileExists, readText, writeText } from "../utils/fs.js";
import { parseYaml, stringifyYaml } from "../utils/yaml.js";

export type TeamInput = {
  name: string;
  key: string;
};

export type TeamRegistryEntry = {
  id: string;
  key: string;
  name: string;
};

export type StateRegistryEntry = {
  id: string;
  teamId: string;
  name: string;
  type: string;
  position: number;
};

export type LabelRegistryEntry = {
  id: string;
  name: string;
  teamId?: string;
};

export type Registries = {
  registryDir: string;
  teamsPath: string;
  statesPath: string;
  labelsPath: string;
  teams: TeamRegistryEntry[];
  states: StateRegistryEntry[];
  labels: LabelRegistryEntry[];
};

export function getSingleTeam(teams: TeamRegistryEntry[]): TeamRegistryEntry | null {
  return teams.length === 1 ? teams[0] ?? null : null;
}

export function findTeamByKey(
  teams: TeamRegistryEntry[],
  teamKey: string,
): TeamRegistryEntry | null {
  return (
    teams.find((team) => team.key === teamKey) ??
    null
  );
}

export async function loadRegistries(
  repoRoot: string,
  config: Pick<Config, "registriesDir">,
): Promise<Registries> {
  const registryDir = path.join(repoRoot, config.registriesDir);
  const teamsPath = path.join(registryDir, "teams.yml");
  const statesPath = path.join(registryDir, "workflow-states.yml");
  const labelsPath = path.join(registryDir, "issue-labels.yml");

  const [teamsRaw, statesRaw, labelsRaw] = await Promise.all([
    readIfExists(teamsPath),
    readIfExists(statesPath),
    readIfExists(labelsPath),
  ]);

  const teamsParsed = teamsRaw
    ? (parseYaml<{ teams?: TeamRegistryEntry[] }>(teamsRaw) ?? {})
    : null;
  const statesParsed = statesRaw
    ? (parseYaml<{ states?: StateRegistryEntry[] }>(statesRaw) ?? {})
    : null;
  const labelsParsed = labelsRaw
    ? (parseYaml<{ labels?: LabelRegistryEntry[] }>(labelsRaw) ?? {})
    : null;

  const teams = teamsParsed?.teams ?? [];
  const states = statesParsed?.states ?? [];
  const labels = labelsParsed?.labels ?? [];

  return {
    registryDir,
    teamsPath,
    statesPath,
    labelsPath,
    teams,
    states,
    labels,
  };
}

async function readIfExists(filePath: string): Promise<string | null> {
  if (!(await fileExists(filePath))) {
    return null;
  }

  return readText(filePath);
}

export async function ensureDefaultRegistries(
  repoRoot: string,
  config: Config,
  teamInput: TeamInput | null = null,
) {
  const registryDir = path.join(repoRoot, config.registriesDir);
  await ensureDir(registryDir);

  const teamsPath = path.join(registryDir, "teams.yml");
  const statesPath = path.join(registryDir, "workflow-states.yml");
  const labelsPath = path.join(registryDir, "issue-labels.yml");

  if (!(await fileExists(teamsPath))) {
    if (!teamInput || !teamInput.name || !teamInput.key) {
      throw new TypeError(
        "Team name and key required to initialize teams registry.",
      );
    }

    const teamsDoc = stringifyYaml({
      teams: [
        {
          id: cryptoRandomId(),
          key: teamInput.key,
          name: teamInput.name,
        },
      ],
    });
    await writeText(teamsPath, teamsDoc);
  }

  if (!(await fileExists(statesPath))) {
    const teamId = await readPrimaryTeamId(teamsPath);
    const statesDoc = stringifyYaml({
      states: [
        {
          id: cryptoRandomId(),
          teamId,
          name: "Backlog",
          type: "backlog",
          position: 1,
        },
        {
          id: cryptoRandomId(),
          teamId,
          name: "Todo",
          type: "unstarted",
          position: 2,
        },
        {
          id: cryptoRandomId(),
          teamId,
          name: "In Progress",
          type: "started",
          position: 3,
        },
        {
          id: cryptoRandomId(),
          teamId,
          name: "Done",
          type: "completed",
          position: 4,
        },
        {
          id: cryptoRandomId(),
          teamId,
          name: "Canceled",
          type: "canceled",
          position: 5,
        },
        {
          id: cryptoRandomId(),
          teamId,
          name: "Duplicate",
          type: "canceled",
          position: 6,
        },
      ],
    });
    await writeText(statesPath, statesDoc);
  }

  if (!(await fileExists(labelsPath))) {
    const labelsDoc = stringifyYaml({
      labels: [
        {
          id: cryptoRandomId(),
          name: "bug",
        },
        {
          id: cryptoRandomId(),
          name: "ui",
        },
      ],
    });
    await writeText(labelsPath, labelsDoc);
  }
}

async function readPrimaryTeamId(teamsPath: string): Promise<string> {
  const raw = await readText(teamsPath);
  const data = parseYaml<{ teams?: TeamRegistryEntry[] }>(raw) ?? {};

  return data.teams?.[0]?.id ?? cryptoRandomId();
}

function cryptoRandomId() {
  return crypto.randomUUID();
}
