import path from "node:path";

import React from "react";
import { Box, Text, useApp, useInput, useStdout } from "ink";

import { loadConfig } from "../config.js";
import { loadRegistries } from "../domain/registries.js";
import { readIssue } from "../domain/issue.js";
import { readRelations } from "../domain/relations.js";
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
      issueIdMap: Map<string, string>;
      issuesDir: string;
    };

const SIDEBAR_WIDTH = 20;
const PROPERTIES_WIDTH = 30;

export function App() {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [expandedTeams, setExpandedTeams] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const [view, setView] = React.useState<"list" | "detail">("list");
  const [detail, setDetail] = React.useState<DetailState>({
    status: "idle",
  });
  const [scrollOffset, setScrollOffset] = React.useState(0);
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
        const { groups, issueIdMap, issuesDir } = await loadGroupedIssues(
          repoRoot,
          config.issuesDir,
          registries.states,
          teamId,
        );
        if (!isMounted) {
          return;
        }
        setExpandedTeams(new Set(teamId ? [teamId] : []));
        setState({
          status: "ready",
          teamId,
          teams,
          groups,
          issueIdMap,
          issuesDir,
        });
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
    if (view === "detail") {
      if (key.escape || key.leftArrow) {
        setView("list");
        setScrollOffset(0);
        return;
      }
      if (key.downArrow) {
        setScrollOffset((offset) => offset + 1);
      } else if (key.upArrow) {
        setScrollOffset((offset) => Math.max(0, offset - 1));
      }
      return;
    }
    if (key.return) {
      const selected = issueItems[selectedIndex];
      if (selected) {
        void openDetail(selected.issue, state, setDetail, setView);
      }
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
        {state.status === "ready" && view === "list" && (
          <IssueList
            groups={state.groups}
            selectedIndex={selectedIndex}
            issueItems={issueItems}
          />
        )}
        {state.status === "ready" && view === "detail" && (
          <DetailView
            detail={detail}
            scrollOffset={scrollOffset}
            onScroll={(offset) => setScrollOffset(offset)}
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
                    <Box width={columnWidths.labels} justifyContent="flex-end">
                      <Text color="gray">
                        {labels.padStart(columnWidths.labels)}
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

type DetailState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; issue: IssueDetail };

type IssueDetail = {
  identifier: string;
  title: string;
  body: string;
  stateName: string;
  stateType: WorkflowStateIdentifier;
  priority: number;
  labels: string[];
  relations: RelationSummary[];
};

type RelationSummary = {
  type: string;
  target: {
    identifier: string;
    title: string;
    stateType: WorkflowStateIdentifier;
    stateName: string;
  };
};

async function openDetail(
  issue: IssueRow,
  state: Extract<AppState, { status: "ready" }>,
  setDetail: React.Dispatch<React.SetStateAction<DetailState>>,
  setView: React.Dispatch<React.SetStateAction<"list" | "detail">>,
) {
  setView("detail");
  setDetail({ status: "loading" });
  try {
    const issueDir = path.join(state.issuesDir, issue.identifier);
    const { body, frontMatter } = await readIssue(issueDir);
    const title =
      (typeof frontMatter.title === "string" ? frontMatter.title : undefined) ??
      issue.title;
    const stateName =
      typeof frontMatter.stateName === "string"
        ? frontMatter.stateName
        : issue.stateName;
    const stateType = issue.stateType;
    const priority =
      typeof frontMatter.priority === "number"
        ? frontMatter.priority
        : issue.priority;
    const labels = Array.isArray(frontMatter.labelNames)
      ? frontMatter.labelNames.filter(
          (label): label is string => typeof label === "string",
        )
      : issue.labelNames;
    const relations = await loadRelations(
      issueDir,
      state.issueIdMap,
      state.issuesDir,
    );
    setDetail({
      status: "ready",
      issue: {
        identifier: issue.identifier,
        title,
        body,
        stateName,
        stateType,
        priority,
        labels,
        relations,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setDetail({ status: "error", message });
  }
}

async function loadRelations(
  issueDir: string,
  issueIdMap: Map<string, string>,
  issuesDir: string,
): Promise<RelationSummary[]> {
  const { relations } = await readRelations(issueDir);
  const summaries: RelationSummary[] = [];
  for (const relation of relations) {
    const targetIdentifier = issueIdMap.get(relation.relatedIssueId);
    if (!targetIdentifier) {
      continue;
    }
    const targetDir = path.join(issuesDir, targetIdentifier);
    const { frontMatter } = await readIssue(targetDir);
    const stateName =
      typeof frontMatter.stateName === "string"
        ? frontMatter.stateName
        : "Unknown";
    const stateType = resolveWorkflowStateType(
      [],
      typeof frontMatter.stateId === "string" ? frontMatter.stateId : "",
    );
    const title =
      (typeof frontMatter.title === "string" ? frontMatter.title : undefined) ??
      targetIdentifier;
    summaries.push({
      type: relation.type,
      target: {
        identifier: targetIdentifier,
        title,
        stateName,
        stateType,
      },
    });
  }
  return summaries;
}

function DetailView({
  detail,
  scrollOffset,
  onScroll,
}: {
  detail: DetailState;
  scrollOffset: number;
  onScroll: (offset: number) => void;
}) {
  const { stdout } = useStdout();
  const height = Math.max((stdout?.rows ?? 24) - 6, 6);

  if (detail.status === "loading") {
    return <Text>Loading issue…</Text>;
  }
  if (detail.status === "error") {
    return <Text color="red">Error: {detail.message}</Text>;
  }
  if (detail.status !== "ready") {
    return null;
  }

  const lines = renderMarkdownLines(detail.issue.body);
  const maxOffset = Math.max(0, lines.length - height);
  const offset = Math.min(scrollOffset, maxOffset);
  if (offset !== scrollOffset) {
    onScroll(offset);
  }
  const visible = lines.slice(offset, offset + height);

  return (
    <Box flexDirection="row" height="100%">
      <Box flexDirection="column" flexGrow={1} paddingRight={2}>
        <Box height={1}>
          <Text bold>{detail.issue.title}</Text>
        </Box>
        <Box flexDirection="column" flexGrow={1}>
          {visible.map((line, index) => (
            <Box key={`${offset}-${index}`}>{line}</Box>
          ))}
        </Box>
      </Box>
      <Box
        flexDirection="column"
        width={PROPERTIES_WIDTH}
        borderStyle="round"
        borderColor="gray"
        padding={1}
      >
        <Text color="gray">Properties</Text>
        <Box marginTop={1} flexDirection="column">
          <Text color={getWorkflowStateColor(detail.issue.stateType)}>
            {`${getWorkflowStateGlyph(detail.issue.stateType)} ${detail.issue.stateName}`}
          </Text>
          <Text>
            {`${getPriorityGlyph(detail.issue.priority)} ${priorityLabel(detail.issue.priority)}`}
          </Text>
        </Box>
        <Box marginTop={1} flexDirection="column">
          <Text color="gray">Labels</Text>
          {detail.issue.labels.length === 0 ? (
            <Text color="gray">None</Text>
          ) : (
            detail.issue.labels.map((label) => <Text key={label}>{label}</Text>)
          )}
        </Box>
        {detail.issue.relations.length > 0 && (
          <Box marginTop={1} flexDirection="column">
            <Text color="gray">Relations</Text>
            {detail.issue.relations.map((relation, index) => (
              <Box key={`${relation.type}-${index}`} flexDirection="column">
                <Text>{relation.type}</Text>
                <Text color="gray">
                  {`${getWorkflowStateGlyph(relation.target.stateType)} ${relation.target.title}`}
                </Text>
              </Box>
            ))}
          </Box>
        )}
      </Box>
    </Box>
  );
}

async function loadGroupedIssues(
  repoRoot: string,
  issuesDirName: string,
  states: Array<{ id: string; name: string; position: number; teamId: string }>,
  teamId: string,
): Promise<{
  groups: GroupedIssues[];
  issueIdMap: Map<string, string>;
  issuesDir: string;
}> {
  const issuesDir = path.join(repoRoot, issuesDirName);
  const issueFolders = (await readDirNames(issuesDir)).filter(
    (dir) => dir !== "registry",
  );

  const rows: IssueRow[] = [];
  const issueIdMap = new Map<string, string>();
  for (const folder of issueFolders) {
    const issueDir = path.join(issuesDir, folder);
    if (!(await fileExists(path.join(issueDir, "issue.md")))) {
      continue;
    }
    const { frontMatter, body } = await readIssue(issueDir);
    if (typeof frontMatter.id === "string") {
      issueIdMap.set(frontMatter.id, folder);
    }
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

  return { groups, issueIdMap, issuesDir };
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

function renderMarkdownLines(markdown: string): React.ReactNode[] {
  const lines = markdown.split("\n");
  return lines.map((line, index) => renderMarkdownLine(line, index));
}

function renderMarkdownLine(line: string, index: number): React.ReactNode {
  if (line.startsWith("> ")) {
    return (
      <Text key={index} color="gray">
        {line}
      </Text>
    );
  }
  return <Text key={index}>{renderInlineMarkdown(line)}</Text>;
}

function renderInlineMarkdown(line: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let remaining = line;
  const patterns: Array<{
    regex: RegExp;
    render: (text: string) => React.ReactNode;
  }> = [
    { regex: /\*\*(.+?)\*\*/, render: (text) => <Text bold>{text}</Text> },
    { regex: /__(.+?)__/, render: (text) => <Text underline>{text}</Text> },
    { regex: /\*(.+?)\*/, render: (text) => <Text italic>{text}</Text> },
  ];

  while (remaining.length > 0) {
    let matched = false;
    for (const pattern of patterns) {
      const match = pattern.regex.exec(remaining);
      if (match && match.index === 0) {
        parts.push(pattern.render(match[1] ?? ""));
        remaining = remaining.slice(match[0].length);
        matched = true;
        break;
      }
    }
    if (matched) {
      continue;
    }
    parts.push(remaining[0]);
    remaining = remaining.slice(1);
  }
  return parts;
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
  done: "✓",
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

function priorityLabel(priority: number): string {
  switch (priority) {
    case 1:
      return "Urgent";
    case 2:
      return "High";
    case 3:
      return "Medium";
    case 4:
      return "Low";
    default:
      return "No priority";
  }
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
    priority: 1,
    identifier: Math.max(identifierWidth, 5),
    state: Math.max(stateWidth, 1),
    labels: Math.max(labelsWidth, 0),
    date: 6,
  };
}
