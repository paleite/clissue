import { describe, expect, it } from "vitest";

import { createIssueFrontMatter } from "../src/domain/issue.js";
import {
  mergeFrontMatterYaml,
  parseFrontMatter,
  serializeFrontMatter,
} from "../src/utils/frontmatter.js";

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

  it("keeps comments, key ordering, and unknown keys when updating", () => {
    const original = `# file comment
identifier: ALE-1
# user note
customMeta: keep-me
priority: 0
`;
    const updated = mergeFrontMatterYaml(original, {
      identifier: "ALE-1",
      customMeta: "keep-me",
      priority: 2,
      priorityName: "High",
    });

    expect(updated).toContain("# file comment");
    expect(updated).toContain("# user note");
    expect(updated).toContain("customMeta: keep-me");
    expect(updated.indexOf("customMeta")).toBeLessThan(
      updated.indexOf("priority: 2"),
    );
  });

  it("parses front-matter with comments", () => {
    const markdown = `---
# human comment
identifier: ALE-1
---

## Problem
`;
    const parsed = parseFrontMatter(markdown);

    expect(parsed.frontMatter).toEqual({ identifier: "ALE-1" });
    expect(parsed.rawYaml).toContain("# human comment");
  });
});
