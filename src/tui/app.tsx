import path from "node:path";

import {
  Box,
  type DOMElement,
  measureElement,
  Text,
  useApp,
  useInput,
  useWindowSize,
} from "ink";
import {
  createContext,
  memo,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { loadConfig } from "../config.js";
import {
  rememberLastTeamId,
  resolveTeamForReading,
} from "../domain/clissue-state.js";
import { type IssueFrontMatter, readIssue } from "../domain/issue.js";
import { setIssuePriority } from "../domain/mutations/set-priority.js";
import { setIssueState } from "../domain/mutations/set-state.js";
import { loadRegistries, type StateRegistryEntry } from "../domain/registries.js";
import { readRelations } from "../domain/relations.js";
import { fileExists, readDirNames } from "../utils/fs.js";
import {
  type IssueMentionSummary,
  tokenizeIssueMentions,
} from "./issue-mentions.js";
import type {
  MouseDriver,
  MouseEvent,
  MouseSupportStatus,
} from "./mouse/driver.js";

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

type ReadyState = {
  status: "ready";
  teamId: string;
  teams: Array<{ id: string; key: string; name: string }>;
  groups: GroupedIssues[];
  issueIdMap: Map<string, string>;
  issueSummaries: Map<string, IssueSummary>;
  issuesDir: string;
  states: StateRegistryEntry[];
};

type AppState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | ReadyState;

const PROPERTIES_WIDTH = 30;
const EMPTY_GROUPS: GroupedIssues[] = [];
const EMPTY_STATES: StateRegistryEntry[] = [];
const HOVER_THROTTLE_MS = 32;
const WHEEL_STEP = 3;

type ActivePicker =
  | { type: "none" }
  | { type: "state"; identifier: string }
  | { type: "priority"; identifier: string };

type Action =
  | { type: "openIssue"; identifier: string }
  | { type: "openStatePicker"; identifier: string }
  | { type: "openPriorityPicker"; identifier: string }
  | { type: "setIssueState"; identifier: string; stateInput: string }
  | { type: "setIssuePriority"; identifier: string; priority: number }
  | { type: "closePicker" };

type InteractiveTarget = {
  id: string;
  node: DOMElement;
  action: Action;
};

type RegisterInteractiveTarget = (target: InteractiveTarget) => () => void;

type HoverStore = {
  getHoveredTargetId: () => string | null;
  setHoveredTargetId: (targetId: string | null) => void;
  subscribe: (listener: () => void) => () => void;
};

function createHoverStore(): HoverStore {
  let hoveredTargetId: string | null = null;
  const listeners = new Set<() => void>();

  return {
    getHoveredTargetId: () => hoveredTargetId,
    setHoveredTargetId(targetId) {
      if (hoveredTargetId === targetId) {
        return;
      }

      hoveredTargetId = targetId;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const HoverStoreContext = createContext<HoverStore | null>(null);

function useIsHovered(targetId: string): boolean {
  const store = useContext(HoverStoreContext);
  if (!store) {
    throw new Error("Hover store is not available.");
  }

  return useSyncExternalStore(
    store.subscribe,
    () => store.getHoveredTargetId() === targetId,
    () => false,
  );
}

export function App({ mouseDriver }: { mouseDriver: MouseDriver }) {
  const { exit } = useApp();
  const [expandedTeams, setExpandedTeams] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [view, setView] = useState<"list" | "detail">("list");
  const [detail, setDetail] = useState<DetailState>({ status: "idle" });
  const [scrollOffset, setScrollOffset] = useState(0);
  const [activePicker, setActivePicker] = useState<ActivePicker>({
    type: "none",
  });
  const [hoverStore] = useState(createHoverStore);
  const [state, setState] = useState<AppState>({ status: "loading" });

  const screenHeight = useWindowSize().rows;
  const mountedRef = useRef(true);
  const interactiveTargetsRef = useRef<Map<string, InteractiveTarget>>(
    new Map(),
  );

  const registerInteractiveTarget = useCallback<RegisterInteractiveTarget>(
    (target) => {
      interactiveTargetsRef.current.set(target.id, target);

      return () => {
        interactiveTargetsRef.current.delete(target.id);
      };
    },
    [],
  );

  const groups = state.status === "ready" ? state.groups : EMPTY_GROUPS;
  const preferredTeamId = state.status === "ready" ? state.teamId : undefined;
  const statesForTeam = useMemo(
    () =>
      state.status === "ready"
        ? state.states
            .filter((stateEntry) => stateEntry.teamId === state.teamId)
            .sort((a, b) => a.position - b.position)
        : EMPTY_STATES,
    [state],
  );
  const issueItems = useMemo(() => {
    if (groups.length === 0) {
      return [];
    }

    const items: Array<{ group: string; issue: IssueRow }> = [];
    for (const group of groups) {
      for (const issue of group.issues) {
        items.push({ group: group.title, issue });
      }
    }

    return items;
  }, [groups]);

  const handleWheel = useCallback(
    (direction: "up" | "down") => {
      const delta = direction === "down" ? WHEEL_STEP : -WHEEL_STEP;
      if (view === "detail") {
        setScrollOffset((offset) => Math.max(0, offset + delta));

        return;
      }

      if (state.status !== "ready") {
        return;
      }

      setSelectedIndex((index) =>
        Math.max(
          0,
          Math.min(index + delta, Math.max(issueItems.length - 1, 0)),
        ),
      );
    },
    [issueItems.length, state.status, view],
  );

  const loadAppData = useCallback(
    async (preferredTeamIdOverride?: string): Promise<ReadyState> => {
      const repoRoot = process.cwd();
      const { config } = await loadConfig(repoRoot);
      const registries = await loadRegistries(repoRoot, config);
      const teams = registries.teams;
      const { team, source } = await resolveTeamForReading(
        repoRoot,
        config,
        teams,
      );
      if (source === "single" && team) {
        await rememberLastTeamId(repoRoot, config, team.id);
      }

      const teamId =
        (preferredTeamIdOverride &&
        teams.some((candidateTeam) => candidateTeam.id === preferredTeamIdOverride)
          ? preferredTeamIdOverride
          : team?.id) ??
        teams[0]?.id ??
        "";
      const {
        groups: groupedIssues,
        issueIdMap,
        issueSummaries,
        issuesDir,
      } = await loadGroupedIssues(
        repoRoot,
        config.issuesDir,
        registries.states,
        teamId,
      );

      return {
        status: "ready",
        teamId,
        teams,
        groups: groupedIssues,
        issueIdMap,
        issueSummaries,
        issuesDir,
        states: registries.states,
      };
    },
    [],
  );

  const reloadReadyState = useCallback(
    async (detailIdentifier?: string) => {
      const nextState = await loadAppData(preferredTeamId);
      if (!mountedRef.current) {
        return;
      }

      setExpandedTeams(new Set(nextState.teamId ? [nextState.teamId] : []));
      setState(nextState);

      if (detailIdentifier) {
        const row = findIssueRowByIdentifier(
          nextState.groups,
          detailIdentifier,
        );
        if (row) {
          await openDetail(row, nextState, setDetail, setView);
        }
      }
    },
    [loadAppData, preferredTeamId],
  );

  const dispatchAction = useCallback(
    (action: Action) => {
      if (state.status !== "ready") {
        return;
      }

      if (action.type === "openIssue") {
        const issue = findIssueRowByIdentifier(state.groups, action.identifier);
        if (issue) {
          void openDetail(issue, state, setDetail, setView);
          setActivePicker({ type: "none" });
        }

        return;
      }

      if (action.type === "openStatePicker") {
        setActivePicker({ type: "state", identifier: action.identifier });

        return;
      }

      if (action.type === "openPriorityPicker") {
        setActivePicker({ type: "priority", identifier: action.identifier });

        return;
      }

      if (action.type === "setIssueState") {
        void (async () => {
          await setIssueState({
            repoRoot: process.cwd(),
            identifier: action.identifier,
            state: action.stateInput,
          });
          if (!mountedRef.current) {
            return;
          }

          setActivePicker({ type: "none" });
          await reloadReadyState(action.identifier);
        })();

        return;
      }

      if (action.type === "setIssuePriority") {
        void (async () => {
          await setIssuePriority({
            repoRoot: process.cwd(),
            identifier: action.identifier,
            priority: action.priority,
          });
          if (!mountedRef.current) {
            return;
          }

          setActivePicker({ type: "none" });
          await reloadReadyState(action.identifier);
        })();

        return;
      }

      setActivePicker({ type: "none" });
    },
    [reloadReadyState, state],
  );

  useEffect(() => {
    mountedRef.current = true;

    void (async () => {
      try {
        const readyState = await loadAppData();

        if (!mountedRef.current) {
          return;
        }

        setExpandedTeams(new Set(readyState.teamId ? [readyState.teamId] : []));
        setState(readyState);
      } catch (error) {
        if (!mountedRef.current) {
          return;
        }

        const message = error instanceof Error ? error.message : String(error);
        setState({ status: "error", message });
      }
    })();

    return () => {
      mountedRef.current = false;
    };
  }, [loadAppData]);

  useEffect(() => {
    if (selectedIndex >= issueItems.length) {
      setSelectedIndex(issueItems.length === 0 ? 0 : issueItems.length - 1);
    }
  }, [issueItems.length, selectedIndex]);

  useEffect(() => {
    let pendingHover: MouseEvent | null = null;
    let hoverTimer: NodeJS.Timeout | undefined;

    const applyMouseEvent = (event: MouseEvent) => {
      handleMouseEvent({
        event,
        interactiveTargets: interactiveTargetsRef.current,
        onHoverChange: hoverStore.setHoveredTargetId,
        onAction: dispatchAction,
        onScroll: handleWheel,
      });
    };

    const flushHover = () => {
      hoverTimer = undefined;
      const event = pendingHover;
      pendingHover = null;
      if (event) {
        applyMouseEvent(event);
      }
    };

    const unsubscribe = mouseDriver.subscribe((event) => {
      if (event.kind === "click" || event.kind === "scroll") {
        applyMouseEvent(event);

        return;
      }

      pendingHover = event;
      hoverTimer ??= setTimeout(flushHover, HOVER_THROTTLE_MS);
    });

    return () => {
      unsubscribe();
      clearTimeout(hoverTimer);
    };
  }, [dispatchAction, handleWheel, hoverStore, mouseDriver]);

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
        if (activePicker.type !== "none") {
          setActivePicker({ type: "none" });
        } else {
          setView("list");
          setScrollOffset(0);
        }

        return;
      }

      if (activePicker.type === "none") {
        if (key.downArrow) {
          setScrollOffset((offset) => offset + 1);
        } else if (key.upArrow) {
          setScrollOffset((offset) => Math.max(0, offset - 1));
        }
      }

      return;
    }

    if (key.return) {
      const selected = issueItems[selectedIndex];

      if (selected) {
        dispatchAction({
          type: "openIssue",
          identifier: selected.issue.identifier,
        });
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

  const mouseStatusText = toMouseStatusLabel(mouseDriver.getStatus());

  return (
    <HoverStoreContext.Provider value={hoverStore}>
      <Box flexDirection="row" height={screenHeight}>
        <Sidebar
          state={state}
          expandedTeams={expandedTeams}
          mouseStatusText={mouseStatusText}
        />
        <Box
          flexGrow={1}
          flexDirection="column"
          borderStyle="round"
          borderColor="gray"
          paddingX={1}
          paddingTop={0}
        >
          {state.status === "loading" && <Text>Loading issues…</Text>}
          {state.status === "error" && (
            <Text color="red">Error: {state.message}</Text>
          )}
          {state.status === "ready" && view === "list" && (
            <IssueList
              groups={state.groups}
              selectedIndex={selectedIndex}
              viewportHeight={Math.max(screenHeight - 2, 4)}
              registerInteractiveTarget={registerInteractiveTarget}
            />
          )}
          {state.status === "ready" && view === "detail" && (
            <DetailView
              detail={detail}
              issueSummaries={state.issueSummaries}
              scrollOffset={scrollOffset}
              onScroll={setScrollOffset}
              viewportHeight={Math.max(screenHeight - 3, 4)}
              registerInteractiveTarget={registerInteractiveTarget}
              activePicker={activePicker}
              statesForTeam={statesForTeam}
            />
          )}
        </Box>
      </Box>
    </HoverStoreContext.Provider>
  );
}

const Sidebar = memo(function SidebarView({
  state,
  expandedTeams,
  mouseStatusText,
}: {
  state: AppState;
  expandedTeams: Set<string>;
  mouseStatusText: string;
}) {
  return (
    <Box flexDirection="column" flexShrink={0}>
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
      <Box marginTop={1} flexDirection="column">
        <Text color="gray">Mouse: {mouseStatusText}</Text>
        <Text color="gray">Press q to quit</Text>
      </Box>
    </Box>
  );
});

type ColumnWidths = {
  priority: number;
  identifier: number;
  state: number;
  labels: number;
  date: number;
};

type ListItem =
  | { kind: "group"; key: string; title: string }
  | { kind: "issue"; key: string; issue: IssueRow; index: number };

const IssueList = memo(function IssueListView({
  groups,
  selectedIndex,
  viewportHeight,
  registerInteractiveTarget,
}: {
  groups: GroupedIssues[];
  selectedIndex: number;
  viewportHeight: number;
  registerInteractiveTarget: RegisterInteractiveTarget;
}) {
  const columnWidths = useMemo(() => computeColumnWidths(groups), [groups]);
  const items = useMemo(() => {
    const next: ListItem[] = [];
    let index = 0;
    for (const group of groups) {
      next.push({
        kind: "group",
        key: `group:${group.title}`,
        title: group.title,
      });
      for (const issue of group.issues) {
        next.push({
          kind: "issue",
          key: issue.identifier,
          issue,
          index,
        });
        index += 1;
      }
    }

    return next;
  }, [groups]);
  const visibleItems = useMemo(
    () => selectVisibleListItems(items, selectedIndex, viewportHeight),
    [items, selectedIndex, viewportHeight],
  );

  return (
    <Box flexDirection="column">
      {visibleItems.map((item) =>
        item.kind === "group" ? (
          <Box key={item.key}>
            <Text color="gray">{item.title}</Text>
          </Box>
        ) : (
          <IssueListRow
            key={item.key}
            issue={item.issue}
            columnWidths={columnWidths}
            isSelected={item.index === selectedIndex}
            registerInteractiveTarget={registerInteractiveTarget}
          />
        ),
      )}
    </Box>
  );
});

function selectVisibleListItems(
  items: ListItem[],
  selectedIndex: number,
  viewportHeight: number,
): ListItem[] {
  const height = Math.max(viewportHeight, 1);
  if (items.length <= height) {
    return items;
  }

  const selectedItemIndex = items.findIndex(
    (item) => item.kind === "issue" && item.index === selectedIndex,
  );
  const startIndex = Math.max(
    0,
    Math.min(
      Math.max(selectedItemIndex, 0) - Math.floor(height / 2),
      items.length - height,
    ),
  );

  return items.slice(startIndex, startIndex + height);
}

const IssueListRow = memo(function IssueListRowView({
  issue,
  columnWidths,
  isSelected,
  registerInteractiveTarget,
}: {
  issue: IssueRow;
  columnWidths: ColumnWidths;
  isSelected: boolean;
  registerInteractiveTarget: RegisterInteractiveTarget;
}) {
  const rowRef = useInteractiveTarget({
    targetId: `issue-row:${issue.identifier}`,
    action: { type: "openIssue", identifier: issue.identifier },
    registerInteractiveTarget,
  });
  const isHovered = useIsHovered(`issue-row:${issue.identifier}`);

  const highlightProps = isSelected
    ? { color: "white", backgroundColor: "blue" }
    : isHovered
      ? { color: "white", backgroundColor: "gray" }
      : {};
  const stateGlyph = getWorkflowStateGlyph(issue.stateType);
  const stateColor = getWorkflowStateColor(issue.stateType);
  const labels = issue.labelNames.length > 0 ? issue.labelNames.join(", ") : "";
  const created = formatShortDate(issue.createdAt);
  const updated = formatShortDate(issue.updatedAt);

  return (
    <Box ref={rowRef} width="100%" {...highlightProps}>
      <Box flexGrow={1} paddingRight={1}>
        <Box flexDirection="row" gap={1}>
          <Box width={columnWidths.priority}>
            <Text>{issue.priorityGlyph}</Text>
          </Box>
          <Box width={columnWidths.identifier}>
            <Text>{issue.identifier.padEnd(columnWidths.identifier)}</Text>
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
          <Text color="gray">{labels.padStart(columnWidths.labels)}</Text>
        </Box>
        <Box width={columnWidths.date}>
          <Text color="gray">{created.padEnd(columnWidths.date)}</Text>
        </Box>
        <Box width={columnWidths.date}>
          <Text color="gray">{updated.padEnd(columnWidths.date)}</Text>
        </Box>
      </Box>
    </Box>
  );
});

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

type IssueSummary = IssueMentionSummary & {
  stateType: WorkflowStateIdentifier;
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
  state: ReadyState,
  setDetail: (detail: DetailState) => void,
  setView: (view: "list" | "detail") => void,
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
      state.states,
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
  states: StateRegistryEntry[],
): Promise<RelationSummary[]> {
  const { relations } = await readRelations(issueDir);
  const summaries = await Promise.all(
    relations.map(async (relation) => {
      const targetIdentifier = issueIdMap.get(relation.relatedIssueId);
      if (!targetIdentifier) {
        return null;
      }

      const targetDir = path.join(issuesDir, targetIdentifier);
      const { frontMatter } = await readIssue(targetDir);
      const stateName =
        typeof frontMatter.stateName === "string"
          ? frontMatter.stateName
          : "Unknown";
      const stateType = resolveWorkflowStateType(
        states,
        typeof frontMatter.stateId === "string" ? frontMatter.stateId : "",
      );
      const title =
        (typeof frontMatter.title === "string"
          ? frontMatter.title
          : undefined) ?? targetIdentifier;

      return {
        type: relation.type,
        target: {
          identifier: targetIdentifier,
          title,
          stateName,
          stateType,
        },
      };
    }),
  );

  return summaries.filter(
    (summary): summary is RelationSummary => summary !== null,
  );
}

const MarkdownLine = memo(function MarkdownLineView({
  line,
}: {
  line: ReactNode;
}) {
  return <Box>{line}</Box>;
});

const DetailView = memo(function DetailViewComponent({
  detail,
  issueSummaries,
  scrollOffset,
  onScroll,
  viewportHeight,
  registerInteractiveTarget,
  activePicker,
  statesForTeam,
}: {
  detail: DetailState;
  issueSummaries: Map<string, IssueSummary>;
  scrollOffset: number;
  onScroll: (offset: number) => void;
  viewportHeight: number;
  registerInteractiveTarget: RegisterInteractiveTarget;
  activePicker: ActivePicker;
  statesForTeam: StateRegistryEntry[];
}) {
  const height = Math.max(viewportHeight, 3);
  const readyIssue = detail.status === "ready" ? detail.issue : null;
  const lines = useMemo(
    () =>
      readyIssue
        ? renderMarkdownLines(
            readyIssue.body,
            readyIssue.identifier,
            issueSummaries,
          )
        : [],
    [issueSummaries, readyIssue],
  );
  const maxOffset = Math.max(0, lines.length - height);
  const offset = Math.min(scrollOffset, maxOffset);

  useEffect(() => {
    if (detail.status !== "ready") {
      return;
    }

    if (offset !== scrollOffset) {
      onScroll(offset);
    }
  }, [detail.status, offset, onScroll, scrollOffset]);

  if (detail.status === "loading") {
    return <Text>Loading issue…</Text>;
  }

  if (detail.status === "error") {
    return <Text color="red">Error: {detail.message}</Text>;
  }

  if (detail.status !== "ready") {
    return null;
  }

  const visible = lines.slice(offset, offset + height);

  return (
    <Box flexDirection="row" height="100%" alignItems="stretch">
      <Box flexDirection="column" flexGrow={1} height="100%" paddingRight={2}>
        <Box height={1}>
          <Text bold>{detail.issue.title}</Text>
        </Box>
        <Box flexDirection="column" flexGrow={1} height={height}>
          {visible.map((line, index) => (
            <MarkdownLine key={offset + index} line={line} />
          ))}
        </Box>
      </Box>
      <Box
        flexDirection="row"
        height="100%"
        width={PROPERTIES_WIDTH}
        minWidth={PROPERTIES_WIDTH}
      >
        <Box borderLeft borderStyle="single" borderColor="gray" height="100%" />
        <Box flexDirection="column" flexGrow={1} padding={1}>
          <Text color="gray">Properties</Text>
          <Box marginTop={1} flexDirection="column">
            <InteractiveTextLine
              targetId={`detail-state:${detail.issue.identifier}`}
              action={{
                type: "openStatePicker",
                identifier: detail.issue.identifier,
              }}
              registerInteractiveTarget={registerInteractiveTarget}
              color={getWorkflowStateColor(detail.issue.stateType)}
              text={`${getWorkflowStateGlyph(detail.issue.stateType)} ${detail.issue.stateName}`}
            />
            <InteractiveTextLine
              targetId={`detail-priority:${detail.issue.identifier}`}
              action={{
                type: "openPriorityPicker",
                identifier: detail.issue.identifier,
              }}
              registerInteractiveTarget={registerInteractiveTarget}
              text={`${getPriorityGlyph(detail.issue.priority)} ${priorityLabel(detail.issue.priority)}`}
            />
          </Box>

          {activePicker.type === "state" &&
            activePicker.identifier === detail.issue.identifier && (
              <Box marginTop={1} flexDirection="column">
                <Text color="gray">Select state</Text>
                {statesForTeam.map((stateOption) => (
                    <InteractiveTextLine
                      key={stateOption.id}
                      targetId={`picker-state:${detail.issue.identifier}:${stateOption.id}`}
                      action={{
                        type: "setIssueState",
                        identifier: detail.issue.identifier,
                        stateInput: stateOption.id,
                      }}
                      registerInteractiveTarget={registerInteractiveTarget}
                      color={resolveWorkflowStateColorFromType(
                        stateOption.type,
                      )}
                      text={`${resolveWorkflowStateGlyphFromType(stateOption.type)} ${stateOption.name}`}
                    />
                  ))}
              </Box>
            )}

          {activePicker.type === "priority" &&
            activePicker.identifier === detail.issue.identifier && (
              <Box marginTop={1} flexDirection="column">
                <Text color="gray">Select priority</Text>
                {[0, 1, 2, 3, 4].map((priority) => (
                  <InteractiveTextLine
                    key={priority}
                    targetId={`picker-priority:${detail.issue.identifier}:${priority}`}
                    action={{
                      type: "setIssuePriority",
                      identifier: detail.issue.identifier,
                      priority,
                    }}
                    registerInteractiveTarget={registerInteractiveTarget}
                    text={`${getPriorityGlyph(priority)} ${priorityLabel(priority)}`}
                  />
                ))}
              </Box>
            )}

          <Box marginTop={1} flexDirection="column">
            <Text color="gray">Labels</Text>
            {detail.issue.labels.length === 0 ? (
              <Text color="gray">None</Text>
            ) : (
              detail.issue.labels.map((label) => (
                <Text key={label}>{label}</Text>
              ))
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
    </Box>
  );
});

function InteractiveTextLine({
  targetId,
  action,
  registerInteractiveTarget,
  text,
  color,
}: {
  targetId: string;
  action: Action;
  registerInteractiveTarget: RegisterInteractiveTarget;
  text: string;
  color?: string;
}) {
  const ref = useInteractiveTarget({
    targetId,
    action,
    registerInteractiveTarget,
  });
  const isHovered = useIsHovered(targetId);

  return (
    <Box ref={ref}>
      <Text {...(color ? { color } : {})} inverse={isHovered}>
        {text}
      </Text>
    </Box>
  );
}

type UseInteractiveTargetInput = {
  targetId: string;
  action: Action;
  registerInteractiveTarget: RegisterInteractiveTarget;
};

function useInteractiveTarget({
  targetId,
  action,
  registerInteractiveTarget,
}: UseInteractiveTargetInput) {
  const ref = useRef<DOMElement>(null);
  const actionRef = useRef(action);
  actionRef.current = action;
  const actionSignature = describeAction(action);

  useEffect(() => {
    const node = ref.current;
    if (!node) {
      return;
    }

    return registerInteractiveTarget({
      id: targetId,
      node,
      action: actionRef.current,
    });
  }, [actionSignature, registerInteractiveTarget, targetId]);

  return ref;
}

function describeAction(action: Action): string {
  switch (action.type) {
    case "openIssue":
    case "openStatePicker":
    case "openPriorityPicker":
      return `${action.type}:${action.identifier}`;
    case "setIssueState":
      return `${action.type}:${action.identifier}:${action.stateInput}`;
    case "setIssuePriority":
      return `${action.type}:${action.identifier}:${String(action.priority)}`;
    case "closePicker":
      return action.type;
  }
}

type ElementRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

function handleMouseEvent({
  event,
  interactiveTargets,
  onHoverChange,
  onAction,
  onScroll,
}: {
  event: MouseEvent;
  interactiveTargets: Map<string, InteractiveTarget>;
  onHoverChange: (value: string | null) => void;
  onAction: (action: Action) => void;
  onScroll: (direction: "up" | "down") => void;
}) {
  if (event.kind === "scroll") {
    onScroll(event.direction);

    return;
  }

  const normalizedX = Math.max(0, event.x - 1);
  const normalizedY = Math.max(0, event.y - 1);
  const target = findInteractiveTargetAt(
    interactiveTargets,
    normalizedX,
    normalizedY,
  );

  if (event.kind === "move") {
    onHoverChange(target?.id ?? null);

    return;
  }

  if (event.pressed && target) {
    onAction(target.action);
  }
}

function findInteractiveTargetAt(
  targets: Map<string, InteractiveTarget>,
  x: number,
  y: number,
): InteractiveTarget | null {
  const candidates = Array.from(targets.values()).reverse();

  for (const target of candidates) {
    const rect = measureTargetRect(target.node);
    if (rect && pointInRect(x, y, rect)) {
      return target;
    }
  }

  return null;
}

function measureTargetRect(node: DOMElement): ElementRect | null {
  if (!node.yogaNode) {
    return null;
  }

  const metrics = measureElement(node);

  return {
    left: metrics.x,
    top: metrics.y,
    width: Math.max(1, metrics.width),
    height: Math.max(1, metrics.height),
  };
}

function pointInRect(x: number, y: number, rect: ElementRect): boolean {
  return (
    x >= rect.left &&
    x < rect.left + rect.width &&
    y >= rect.top &&
    y < rect.top + rect.height
  );
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(limit, items.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      const item = items[index];
      if (item === undefined) {
        continue;
      }

      results[index] = await mapper(item);
    }
  });

  await Promise.all(workers);

  return results;
}

async function loadGroupedIssues(
  repoRoot: string,
  issuesDirName: string,
  states: Array<{
    id: string;
    name: string;
    position: number;
    teamId: string;
    type: string;
  }>,
  teamId: string,
): Promise<{
  groups: GroupedIssues[];
  issueIdMap: Map<string, string>;
  issueSummaries: Map<string, IssueSummary>;
  issuesDir: string;
}> {
  const issuesDir = path.join(repoRoot, issuesDirName);
  const issueFolders = (await readDirNames(issuesDir)).filter(
    (dir) => dir !== "registry",
  );

  type IssueRecord = {
    folder: string;
    frontMatter: IssueFrontMatter;
    body: string;
  };
  const records = await mapWithConcurrency(
    issueFolders,
    16,
    async (folder): Promise<IssueRecord | null> => {
      const issueDir = path.join(issuesDir, folder);
      if (!(await fileExists(path.join(issueDir, "issue.md")))) {
        return null;
      }

      const { frontMatter, body } = await readIssue(issueDir);

      return { folder, frontMatter, body };
    },
  );

  const rows: IssueRow[] = [];
  const issueIdMap = new Map<string, string>();
  const issueSummaries = new Map<string, IssueSummary>();
  for (const record of records) {
    if (!record) {
      continue;
    }

    const { folder, frontMatter, body } = record;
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
    issueSummaries.set(folder, { identifier: folder, title, stateType });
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
    .filter((stateEntry) => stateEntry.teamId === teamId)
    .sort((a, b) => a.position - b.position);
  const stateOrder = new Map(
    statesForTeam.map((stateEntry, index) => [stateEntry.name, index]),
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

  return { groups, issueIdMap, issueSummaries, issuesDir };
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

function renderMarkdownLines(
  markdown: string,
  currentIdentifier: string,
  issueSummaries: Map<string, IssueSummary>,
): ReactNode[] {
  // A trailing newline would render as an extra blank row at the bottom that
  // looks like the document's last line was dropped.
  const lines = markdown.replace(/\n$/, "").split("\n");

  return lines.map((line, index) =>
    renderMarkdownLine(line, index, currentIdentifier, issueSummaries),
  );
}

function renderMarkdownLine(
  line: string,
  index: number,
  currentIdentifier: string,
  issueSummaries: Map<string, IssueSummary>,
): ReactNode {
  if (line.startsWith("> ")) {
    return (
      <Text key={index} color="gray">
        {line}
      </Text>
    );
  }

  // Ink gives an empty <Text> zero height, which would collapse paragraph spacing.
  if (line.trim().length === 0) {
    return <Text key={index}> </Text>;
  }

  return (
    <Text key={index}>
      {renderInlineMarkdown(line, currentIdentifier, issueSummaries)}
    </Text>
  );
}

function renderInlineMarkdown(
  line: string,
  currentIdentifier: string,
  issueSummaries: Map<string, IssueSummary>,
): ReactNode[] {
  const parts: ReactNode[] = [];
  let remaining = line;
  const patterns: Array<{
    regex: RegExp;
    render: (text: string, key: string) => ReactNode;
  }> = [
    {
      regex: /\*\*(.+?)\*\*/,
      render: (text, key) => (
        <Text key={key} bold>
          {renderIssueMentions(text, currentIdentifier, issueSummaries)}
        </Text>
      ),
    },
    {
      regex: /__(.+?)__/,
      render: (text, key) => (
        <Text key={key} underline>
          {renderIssueMentions(text, currentIdentifier, issueSummaries)}
        </Text>
      ),
    },
    {
      regex: /\*(.+?)\*/,
      render: (text, key) => (
        <Text key={key} italic>
          {renderIssueMentions(text, currentIdentifier, issueSummaries)}
        </Text>
      ),
    },
  ];

  while (remaining.length > 0) {
    let matched = false;
    for (const pattern of patterns) {
      const match = pattern.regex.exec(remaining);

      if (match && match.index === 0) {
        parts.push(pattern.render(match[1] ?? "", `inline-${parts.length}`));
        remaining = remaining.slice(match[0].length);
        matched = true;
        break;
      }
    }

    if (matched) {
      continue;
    }

    const nextMarkerIndex = findNextMarkdownMarkerIndex(remaining);
    const plainText =
      nextMarkerIndex === -1 ? remaining : remaining.slice(0, nextMarkerIndex);
    parts.push(
      ...renderIssueMentions(plainText, currentIdentifier, issueSummaries),
    );
    remaining = remaining.slice(plainText.length);
  }

  return parts;
}

function renderIssueMentions(
  text: string,
  currentIdentifier: string,
  issueSummaries: Map<string, IssueSummary>,
): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokens = tokenizeIssueMentions(text, currentIdentifier, issueSummaries);
  for (const token of tokens) {
    if (token.kind === "text") {
      parts.push(token.value);
      continue;
    }

    const summary = token.summary;
    parts.push(
      <Text
        key={`${summary.identifier}-${token.start}`}
        backgroundColor="gray"
        bold
      >
        <Text color={getWorkflowStateColor(summary.stateType)}>
          {getWorkflowStateGlyph(summary.stateType)}
        </Text>
        <Text> </Text>
        <Text color="black">{summary.identifier}</Text>
        <Text> </Text>
        <Text color="white">{summary.title}</Text>
      </Text>,
    );
  }

  return parts;
}

function findNextMarkdownMarkerIndex(text: string): number {
  const markerIndices = [
    text.indexOf("**"),
    text.indexOf("__"),
    text.indexOf("*"),
  ].filter((index) => index >= 0);

  if (markerIndices.length === 0) {
    return -1;
  }

  return Math.min(...markerIndices);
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

function resolveWorkflowStateGlyphFromType(type: string): string {
  switch (type) {
    case "backlog":
      return getWorkflowStateGlyph("backlog");
    case "unstarted":
      return getWorkflowStateGlyph("todo");
    case "started":
      return getWorkflowStateGlyph("in-progress");
    case "completed":
      return getWorkflowStateGlyph("done");
    case "canceled":
      return getWorkflowStateGlyph("canceled");
    case "duplicate":
      return getWorkflowStateGlyph("duplicate");
    default:
      return getWorkflowStateGlyph("unknown");
  }
}

function resolveWorkflowStateColorFromType(type: string): string {
  switch (type) {
    case "backlog":
      return getWorkflowStateColor("backlog");
    case "unstarted":
      return getWorkflowStateColor("todo");
    case "started":
      return getWorkflowStateColor("in-progress");
    case "completed":
      return getWorkflowStateColor("done");
    case "canceled":
      return getWorkflowStateColor("canceled");
    case "duplicate":
      return getWorkflowStateColor("duplicate");
    default:
      return getWorkflowStateColor("unknown");
  }
}

function getWorkflowStateGlyph(state: WorkflowStateIdentifier): string {
  return workflowStateToGlyphMap[state];
}

function getWorkflowStateColor(state: WorkflowStateIdentifier): string {
  return workflowStateToColorMap[state];
}

function computeColumnWidths(groups: GroupedIssues[]): ColumnWidths {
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

function findIssueRowByIdentifier(
  groups: GroupedIssues[],
  identifier: string,
): IssueRow | null {
  for (const group of groups) {
    const match = group.issues.find((issue) => issue.identifier === identifier);
    if (match) {
      return match;
    }
  }

  return null;
}

function toMouseStatusLabel(status: MouseSupportStatus): "on" | "off" {
  return status === "enabled" ? "on" : "off";
}
