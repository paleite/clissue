import { describe, expect, it } from "vitest";

import { tokenizeIssueMentions } from "../src/tui/issue-mentions.js";

type Summary = { identifier: string; title: string; stateType: string };

function toSummaryMap(summaries: Summary[]): Map<string, Summary> {
  return new Map(summaries.map((summary) => [summary.identifier, summary]));
}

describe("tokenizeIssueMentions", () => {
  it("tokenizes known non-current identifiers as issue tokens", () => {
    const summaries = toSummaryMap([
      { identifier: "ALE-2", title: "Second issue", stateType: "done" },
    ]);

    const tokens = tokenizeIssueMentions(
      "Depends on ALE-2 now.",
      "ALE-1",
      summaries,
    );

    expect(tokens).toEqual([
      { kind: "text", value: "Depends on " },
      {
        kind: "issue",
        start: 11,
        summary: {
          identifier: "ALE-2",
          title: "Second issue",
          stateType: "done",
        },
      },
      { kind: "text", value: " now." },
    ]);
  });

  it("keeps unknown identifiers as plain text", () => {
    const tokens = tokenizeIssueMentions(
      "Mentions ALE-404 here.",
      "ALE-1",
      new Map(),
    );

    expect(tokens).toEqual([{ kind: "text", value: "Mentions ALE-404 here." }]);
  });

  it("keeps the current issue identifier as plain text", () => {
    const summaries = toSummaryMap([
      { identifier: "ALE-1", title: "Current issue", stateType: "todo" },
    ]);

    const tokens = tokenizeIssueMentions(
      "Tracking ALE-1 only.",
      "ALE-1",
      summaries,
    );

    expect(tokens).toEqual([{ kind: "text", value: "Tracking ALE-1 only." }]);
  });

  it("tokenizes multiple mentions while preserving surrounding punctuation", () => {
    const summaries = toSummaryMap([
      { identifier: "ALE-2", title: "Second", stateType: "done" },
      { identifier: "ALE-3", title: "Third", stateType: "todo" },
    ]);

    const tokens = tokenizeIssueMentions(
      "See (ALE-2), ALE-3.",
      "ALE-1",
      summaries,
    );

    expect(tokens).toEqual([
      { kind: "text", value: "See (" },
      {
        kind: "issue",
        start: 5,
        summary: { identifier: "ALE-2", title: "Second", stateType: "done" },
      },
      { kind: "text", value: "), " },
      {
        kind: "issue",
        start: 13,
        summary: { identifier: "ALE-3", title: "Third", stateType: "todo" },
      },
      { kind: "text", value: "." },
    ]);
  });
});
