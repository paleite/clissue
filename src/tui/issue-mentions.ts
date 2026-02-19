export const ISSUE_IDENTIFIER_IN_TEXT_REGEX =
  /\b([A-Z][A-Z0-9]{1,9}-[1-9][0-9]*)\b/g;

export type IssueMentionSummary = {
  identifier: string;
  title: string;
  stateType: string;
};

export type IssueMentionToken =
  | { kind: "text"; value: string }
  | { kind: "issue"; start: number; summary: IssueMentionSummary };

export function tokenizeIssueMentions<T extends IssueMentionSummary>(
  text: string,
  currentIdentifier: string,
  issueSummaries: Map<string, T>,
): Array<
  { kind: "text"; value: string } | { kind: "issue"; start: number; summary: T }
> {
  const tokens: Array<
    | { kind: "text"; value: string }
    | { kind: "issue"; start: number; summary: T }
  > = [];
  let cursor = 0;

  for (const match of text.matchAll(ISSUE_IDENTIFIER_IN_TEXT_REGEX)) {
    const fullMatch = match[0] ?? "";
    const start = match.index ?? cursor;
    const end = start + fullMatch.length;

    if (start > cursor) {
      tokens.push({ kind: "text", value: text.slice(cursor, start) });
    }

    const identifier = match[1] ?? "";
    const summary = issueSummaries.get(identifier);
    if (!summary || summary.identifier === currentIdentifier) {
      tokens.push({ kind: "text", value: fullMatch });
    } else {
      tokens.push({ kind: "issue", start, summary });
    }

    cursor = end;
  }

  if (cursor < text.length) {
    tokens.push({ kind: "text", value: text.slice(cursor) });
  }

  return mergeAdjacentTextTokens(tokens);
}

function mergeAdjacentTextTokens<T extends IssueMentionSummary>(
  tokens: Array<
    | { kind: "text"; value: string }
    | { kind: "issue"; start: number; summary: T }
  >,
): Array<
  { kind: "text"; value: string } | { kind: "issue"; start: number; summary: T }
> {
  const merged: Array<
    | { kind: "text"; value: string }
    | { kind: "issue"; start: number; summary: T }
  > = [];
  for (const token of tokens) {
    const previous = merged[merged.length - 1];
    if (token.kind === "text" && previous?.kind === "text") {
      previous.value += token.value;
      continue;
    }

    merged.push(token);
  }

  return merged;
}
