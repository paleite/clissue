import { describe, expect, it } from "vitest";

import {
  guardSpreadsheetFormula,
  LINEAR_CSV_COLUMNS,
  type LinearCsvRow,
  serializeLinearCsv,
  toLinearPriority,
} from "../src/domain/linear-export.js";

function buildRow(overrides: Partial<LinearCsvRow> = {}): LinearCsvRow {
  const row = Object.fromEntries(
    LINEAR_CSV_COLUMNS.map((column) => [column, ""]),
  ) as LinearCsvRow;

  return { ...row, ...overrides };
}

describe("linear export", () => {
  it("maps clissue priorities to Linear priority names", () => {
    expect(toLinearPriority(0)).toBe("No priority");
    expect(toLinearPriority(1)).toBe("Urgent");
    expect(toLinearPriority(2)).toBe("High");
    expect(toLinearPriority(3)).toBe("Medium");
    expect(toLinearPriority(4)).toBe("Low");
    expect(toLinearPriority(42)).toBe("No priority");
  });

  it("guards spreadsheet formulas the same way Linear does", () => {
    expect(guardSpreadsheetFormula("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(guardSpreadsheetFormula("- item")).toBe("'- item");
    expect(guardSpreadsheetFormula("## Problem")).toBe("## Problem");
    expect(guardSpreadsheetFormula("'=already quoted")).toBe(
      "'=already quoted",
    );
  });

  it("writes the Linear column header and RFC 4180 escaping", () => {
    const csv = serializeLinearCsv([
      buildRow({
        Title: 'Fix "quoted", comma',
        Description: "line one\nline two",
        Labels: "bug, ui",
        Priority: "Medium",
      }),
    ]);
    const [header] = csv.split("\r\n");

    expect(header).toBe(LINEAR_CSV_COLUMNS.join(","));
    expect(csv).toContain('"Fix ""quoted"", comma"');
    expect(csv).toContain('"line one\nline two"');
    expect(csv).toContain('"bug, ui"');
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});
