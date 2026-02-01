import { describe, expect, it } from "vitest";
import fs from "fs/promises";
import path from "path";
import { ensureIssueBodyTemplate } from "../src/domain/issue.js";

const fixturePath = path.join("tests", "fixtures", "issue-template.md");

describe("issue template", () => {
  it("matches golden file", async () => {
    const expected = await fs.readFile(fixturePath, "utf8");
    const body = ensureIssueBodyTemplate({ title: "Sample Title" });
    expect(body.trimEnd()).toBe(expected.trimEnd());
  });
});
