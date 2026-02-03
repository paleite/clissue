import path from "node:path";

import React from "react";
import { Box, Text, useApp, useInput } from "ink";

import { loadConfig } from "../config.js";
import { loadRegistries } from "../domain/registries.js";
import { readIssue } from "../domain/issue.js";
import { fileExists, readDirNames } from "../utils/fs.js";

type IssueRow = {
  identifier: string;
  title: string;
  stateName: string;
  priority: number;
  teamId: string;
};

type GroupedIssues = {
  title: string;
  issues: IssueRow[];
};

type AppState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      teamId: string;
      teams: Array<{ id: string; key: string; name: string }>;
      groups: GroupedIssues[];
    };

const SIDEBAR_WIDTH = 28;

export function App() {
  const { exit } = useApp();
  const [expandedTeams, setExpandedTeams] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const [state, setState] = React.useState<AppState>({ status: "loading" });

  React.useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const repoRoot = process.cwd();
        const { config } = await loadConfig(repoRoot);
        const registries = await loadRegistries(repoRoot, config);
        const teams = registries.teams;
        const teamId = teams[0]?.id ?? "";
        const groups = await loadGroupedIssues(
          repoRoot,
          config.issuesDir,
          registries.states,
          teamId,
        );
        if (!isMounted) {
          return;
        }
        setExpandedTeams(new Set(teamId ? [teamId] : []));
        setState({ status: "ready", teamId, teams, groups });
      } catch (error) {
        if (!isMounted) {
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        setState({ status: "error", message });
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  const issueItems = React.useMemo(() => {
    if (state.status !== "ready") {
      return [];
    }
    const items: Array<{ group: string; issue: IssueRow }> = [];
    for (const group of state.groups) {
      for (const issue of group.issues) {
        items.push({ group: group.title, issue });
      }
    }
    return items;
  }, [state]);

  React.useEffect(() => {
    if (selectedIndex >= issueItems.length) {
      setSelectedIndex(issueItems.length === 0 ? 0 : issueItems.length - 1);
    }
  }, [issueItems.length, selectedIndex]);

  useInput((input, key) => {
    if (input === "q") {
      exit();
      return;
    }
    if (state.status !== "ready") {
      return;
    }
    if (key.downArrow) {
      setSelectedIndex((idx) =>
        Math.min(idx + 1, Math.max(issueItems.length - 1, 0)),
      );
      return;
    }
    if (key.upArrow) {
      setSelectedIndex((idx) => Math.max(idx - 1, 0));
      return;
    }
    if (key.rightArrow) {
      setExpandedTeams((prev) => {
        const next = new Set(prev);
        next.add(state.teamId);
        return next;
      });
      return;
    }
    if (key.leftArrow) {
      setExpandedTeams((prev) => {
        const next = new Set(prev);
        next.delete(state.teamId);
        return next;
      });
    }
  });

  return (
    <Box flexDirection="row" height="100%">
      <Sidebar
        state={state}
        expandedTeams={expandedTeams}
        onToggleTeam={(teamId) => {
          setExpandedTeams((prev) => {
            const next = new Set(prev);
            if (next.has(teamId)) {
              next.delete(teamId);
            } else {
              next.add(teamId);
            }
            return next;
          });
        }}
      />
      <Box flexGrow={1} flexDirection="column" paddingLeft={2}>
        {state.status === "loading" && <Text>Loading issues…</Text>}
        {state.status === "error" && (
          <Text color="red">Error: {state.message}</Text>
        )}
        {state.status === "ready" && (
          <IssueList
            groups={state.groups}
            selectedIndex={selectedIndex}
            issueItems={issueItems}
          />
        )}
      </Box>
    </Box>
  );
}

function Sidebar({
  state,
  expandedTeams,
  onToggleTeam,
}: {
  state: AppState;
  expandedTeams: Set<string>;
  onToggleTeam: (teamId: string) => void;
}) {
  return (
    <Box
      flexDirection="column"
      width={SIDEBAR_WIDTH}
      borderStyle="round"
      borderColor="gray"
      padding={1}
    >
      <Text color="gray">Your teams</Text>
      <Box marginTop={1} flexDirection="column">
        {state.status === "ready" ? (
          state.teams.map((team) => {
            const isExpanded = expandedTeams.has(team.id);
            return (
              <Box key={team.id} flexDirection="column" marginBottom={1}>
                <Text>
                  {isExpanded ? "▾" : "▸"} {team.name}
                </Text>
                {isExpanded && (
                  <Box paddingLeft={2}>
                    <Text>Issues</Text>
                  </Box>
                )}
              </Box>
            );
          })
        ) : (
          <Text color="gray">Loading…</Text>
        )}
      </Box>
      <Box marginTop={1}>
        <Text color="gray">Press q to quit</Text>
      </Box>
    </Box>
  );
}

function IssueList({
  groups,
  selectedIndex,
  issueItems,
}: {
  groups: GroupedIssues[];
  selectedIndex: number;
  issueItems: Array<{ group: string; issue: IssueRow }>;
}) {
  let cursor = 0;
  return (
    <Box flexDirection="column">
      {groups.map((group) => {
        return (
          <Box key={group.title} flexDirection="column" marginBottom={1}>
            <Text color="cyan">{group.title}</Text>
            {group.issues.map((issue) => {
              const isSelected = cursor === selectedIndex;
              const line = `${issue.identifier}  P${issue.priority}  ${issue.title}`;
              cursor += 1;
              const highlightProps = isSelected
                ? { color: "white", backgroundColor: "blue" }
                : {};
              return (
                <Text key={issue.identifier} {...highlightProps}>
                  {line}
                </Text>
              );
            })}
          </Box>
        );
      })}
    </Box>
  );
}

async function loadGroupedIssues(
  repoRoot: string,
  issuesDirName: string,
  states: Array<{ id: string; name: string; position: number; teamId: string }>,
  teamId: string,
): Promise<GroupedIssues[]> {
  const issuesDir = path.join(repoRoot, issuesDirName);
  const issueFolders = (await readDirNames(issuesDir)).filter(
    (dir) => dir !== "registry",
  );

  const rows: IssueRow[] = [];
  for (const folder of issueFolders) {
    const issueDir = path.join(issuesDir, folder);
    if (!(await fileExists(path.join(issueDir, "issue.md")))) {
      continue;
    }
    const { frontMatter, body } = await readIssue(issueDir);
    const title =
      (typeof frontMatter.title === "string" ? frontMatter.title : undefined) ??
      extractTitle(body) ??
      folder;
    const stateName =
      typeof frontMatter.stateName === "string"
        ? frontMatter.stateName
        : "Unknown";
    const priority =
      typeof frontMatter.priority === "number"
        ? frontMatter.priority
        : Number(frontMatter.priority) || 0;
    const rowTeamId =
      typeof frontMatter.teamId === "string" ? frontMatter.teamId : "";

    if (teamId && rowTeamId !== teamId) {
      continue;
    }

    rows.push({
      identifier: folder,
      title,
      stateName,
      priority,
      teamId: rowTeamId,
    });
  }

  const statesForTeam = states
    .filter((state) => state.teamId === teamId)
    .sort((a, b) => a.position - b.position);
  const stateOrder = new Map(
    statesForTeam.map((state, index) => [state.name, index]),
  );

  const groupMap = new Map<string, IssueRow[]>();
  for (const issue of rows) {
    const list = groupMap.get(issue.stateName);
    if (list) {
      list.push(issue);
    } else {
      groupMap.set(issue.stateName, [issue]);
    }
  }

  const groups = Array.from(groupMap.entries())
    .map(([title, issues]) => ({
      title,
      issues: issues
        .slice()
        .sort(
          (a, b) =>
            a.priority - b.priority || a.identifier.localeCompare(b.identifier),
        ),
    }))
    .sort((a, b) => {
      const aOrder = stateOrder.get(a.title);
      const bOrder = stateOrder.get(b.title);
      if (aOrder !== undefined && bOrder !== undefined) {
        return aOrder - bOrder;
      }
      if (aOrder !== undefined) {
        return -1;
      }
      if (bOrder !== undefined) {
        return 1;
      }
      return a.title.localeCompare(b.title);
    });

  return groups;
}

function extractTitle(body: string): string | null {
  const match = body.match(/^#\s+(.+)$/m);
  return match?.[1]?.trim() ?? null;
}
