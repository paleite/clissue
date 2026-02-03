import fs from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { ensureIssueBodyTemplate } from "../src/domain/issue.js";

const fixturePath = path.join("tests", "fixtures", "issue-template.md");

describe("issue template", () => {
  it("matches golden file", async () => {
    const expected = await fs.readFile(fixturePath, "utf8");
    const body = ensureIssueBodyTemplate({});
    expect(body.trimEnd()).toBe(expected.trimEnd());
  });
});
