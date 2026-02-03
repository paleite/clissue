import { describe, expect, it } from "vitest";

import { createIssueFrontMatter } from "../src/domain/issue.js";
import { serializeFrontMatter } from "../src/utils/frontmatter.js";

const baseFrontMatter = {
  identifier: "ALE-1",
  title: "Sample Title",
  teamKey: "ALE",
  stateName: "Todo",
  labelNames: ["bug"],
  id: "issue-1",
  teamId: "team-1",
  stateId: "state-1",
  labelIds: ["label-1"],
  priority: 0,
  priorityName: "No priority",
  createdAt: "2026-02-01T00:00:00.000Z",
  updatedAt: "2026-02-01T00:00:00.000Z",
};

describe("front-matter formatting", () => {
  it("is deterministic", () => {
    const frontMatter = createIssueFrontMatter(baseFrontMatter);
    const first = serializeFrontMatter(frontMatter, "## Problem\n");
    const second = serializeFrontMatter(frontMatter, "## Problem\n");
    expect(first).toBe(second);
  });
});
