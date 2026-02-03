import { describe, expect, it } from "vitest";

import {
  formatIdentifier,
  IDENTIFIER_REGEX,
  parseIdentifier,
} from "../src/domain/identifiers.js";

describe("identifiers", () => {
  it("parses valid identifiers", () => {
    expect(parseIdentifier("ALE-12")).toEqual({ teamKey: "ALE", number: 12 });
  });

  it("rejects invalid identifiers", () => {
    expect(parseIdentifier("ale-1")).toBeNull();
    expect(IDENTIFIER_REGEX.test("A-0")).toBe(false);
  });

  it("formats identifiers", () => {
    expect(formatIdentifier("ALE", 3)).toBe("ALE-3");
  });
});
