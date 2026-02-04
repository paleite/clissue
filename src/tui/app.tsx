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
  stateType: WorkflowStateIdentifier;
  priority: number;
  priorityGlyph: string;
  teamId: string;
  labelNames: string[];
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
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

const SIDEBAR_WIDTH = 20;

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
      borderBottom={false}
      borderRight={true}
      borderTop={false}
      borderLeft={false}
      borderColor="gray"
      // padding={0}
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
  const columnWidths = React.useMemo(
    () => computeColumnWidths(groups),
    [groups],
  );
  let cursor = 0;
  return (
    <Box flexDirection="column">
      {groups.map((group) => {
        return (
          <Box key={group.title} flexDirection="column" marginBottom={1}>
            <Text color="gray">{group.title}</Text>
            {group.issues.map((issue) => {
              const isSelected = cursor === selectedIndex;
              cursor += 1;
              const highlightProps = isSelected
                ? { color: "white", backgroundColor: "blue" }
                : {};
              const stateGlyph = getWorkflowStateGlyph(issue.stateType);
              const stateColor = getWorkflowStateColor(issue.stateType);
              const labels =
                issue.labelNames.length > 0 ? issue.labelNames.join(", ") : "";
              const created = formatShortDate(issue.createdAt);
              const updated = formatShortDate(issue.updatedAt);

              return (
                <Box key={issue.identifier} width="100%" {...highlightProps}>
                  <Box flexGrow={1} paddingRight={1}>
                    <Box flexDirection="row" gap={1}>
                      <Box width={columnWidths.priority}>
                        <Text>{issue.priorityGlyph}</Text>
                      </Box>
                      <Box width={columnWidths.identifier}>
                        <Text>
                          {issue.identifier.padEnd(columnWidths.identifier)}
                        </Text>
                      </Box>
                      <Box width={columnWidths.state}>
                        <Text color={stateColor}>
                          {stateGlyph.padEnd(columnWidths.state)}
                        </Text>
                      </Box>
                      <Box flexGrow={1}>
                        <Text>{issue.title}</Text>
                      </Box>
                    </Box>
                  </Box>
                  <Box flexDirection="row" justifyContent="flex-end" gap={1}>
                    <Box width={columnWidths.labels}>
                      <Text color="gray">
                        {labels.padEnd(columnWidths.labels)}
                      </Text>
                    </Box>
                    <Box width={columnWidths.date}>
                      <Text color="gray">
                        {created.padEnd(columnWidths.date)}
                      </Text>
                    </Box>
                    <Box width={columnWidths.date}>
                      <Text color="gray">
                        {updated.padEnd(columnWidths.date)}
                      </Text>
                    </Box>
                  </Box>
                </Box>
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
    const stateType = resolveWorkflowStateType(
      states,
      typeof frontMatter.stateId === "string" ? frontMatter.stateId : "",
    );
    const priority =
      typeof frontMatter.priority === "number"
        ? frontMatter.priority
        : Number(frontMatter.priority) || 0;
    const rowTeamId =
      typeof frontMatter.teamId === "string" ? frontMatter.teamId : "";
    const labelNames = Array.isArray(frontMatter.labelNames)
      ? frontMatter.labelNames.filter(
          (name): name is string => typeof name === "string",
        )
      : [];
    const createdAt =
      typeof frontMatter.createdAt === "string"
        ? frontMatter.createdAt
        : undefined;
    const updatedAt =
      typeof frontMatter.updatedAt === "string"
        ? frontMatter.updatedAt
        : undefined;

    if (teamId && rowTeamId !== teamId) {
      continue;
    }

    rows.push({
      identifier: folder,
      title,
      stateName,
      stateType,
      priority,
      priorityGlyph: getPriorityGlyph(priority),
      teamId: rowTeamId,
      labelNames,
      createdAt,
      updatedAt,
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

function formatShortDate(value?: string): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

type WorkflowStateIdentifier =
  | "backlog"
  | "todo"
  | "in-progress"
  | "done"
  | "canceled"
  | "duplicate"
  | "unknown";

const workflowStateToGlyphMap: Record<WorkflowStateIdentifier, string> = {
  backlog: "◌",
  todo: "○",
  "in-progress": "◐",
  done: "✔",
  canceled: "Ⓧ",
  duplicate: "⧉",
  unknown: "◌",
};

const priorityToGlyphMap: Record<number, string> = {
  0: "⋯",
  1: "!",
  2: "▇",
  3: "▅",
  4: "▂",
};

function getPriorityGlyph(priority: number): string {
  return priorityToGlyphMap[priority] ?? "⋯";
}

const workflowStateToColorMap: Record<WorkflowStateIdentifier, string> = {
  backlog: "gray",
  todo: "white",
  "in-progress": "yellow",
  done: "blue",
  canceled: "gray",
  duplicate: "gray",
  unknown: "gray",
};

function resolveWorkflowStateType(
  states: Array<{ id: string; type?: string; name: string }>,
  stateId: string,
): WorkflowStateIdentifier {
  const match = states.find((state) => state.id === stateId);
  switch (match?.type) {
    case "backlog":
      return "backlog";
    case "unstarted":
      return "todo";
    case "started":
      return "in-progress";
    case "completed":
      return "done";
    case "canceled":
      return "canceled";
    case "duplicate":
      return "duplicate";
    default:
      return "unknown";
  }
}

function getWorkflowStateGlyph(state: WorkflowStateIdentifier): string {
  return workflowStateToGlyphMap[state] ?? workflowStateToGlyphMap.unknown;
}

function getWorkflowStateColor(state: WorkflowStateIdentifier): string {
  return workflowStateToColorMap[state] ?? workflowStateToColorMap.unknown;
}

function computeColumnWidths(groups: GroupedIssues[]) {
  let identifierWidth = 0;
  let stateWidth = 0;
  let labelsWidth = 0;

  for (const group of groups) {
    for (const issue of group.issues) {
      identifierWidth = Math.max(identifierWidth, issue.identifier.length);
      stateWidth = Math.max(
        stateWidth,
        getWorkflowStateGlyph(issue.stateType).length,
      );
      if (issue.labelNames.length > 0) {
        labelsWidth = Math.max(labelsWidth, issue.labelNames.join(", ").length);
      }
    }
  }

  return {
    priority: 3,
    identifier: Math.max(identifierWidth, 5),
    state: Math.max(stateWidth, 1),
    labels: Math.max(labelsWidth, 0),
    date: 6,
  };
}
