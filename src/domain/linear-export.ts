/**
 * Linear's CSV importer (packages/import/src/importers/linearCsv) accepts the
 * same column set as Linear's own "Export CSV" feature. Only a subset of the
 * columns is mapped, but exporting the full header keeps the file importable
 * by both the CLI and the in-product importer.
 */
export const LINEAR_CSV_COLUMNS = [
  "Id",
  "Team",
  "Title",
  "Description",
  "Status",
  "Estimate",
  "Priority",
  "Project",
  "Creator",
  "Assignee",
  "Labels",
  "Cycle Number",
  "Cycle Name",
  "Cycle Start",
  "Cycle End",
  "Created",
  "Updated",
  "Started",
  "Completed",
  "Canceled",
  "Archived",
] as const;

export type LinearCsvColumn = (typeof LINEAR_CSV_COLUMNS)[number];

export type LinearCsvRow = Record<LinearCsvColumn, string>;

const LINEAR_PRIORITY_NAMES: Record<number, string> = {
  0: "No priority",
  1: "Urgent",
  2: "High",
  3: "Medium",
  4: "Low",
};

/**
 * clissue labels priority 3 as "Normal"; Linear calls it "Medium" and maps
 * unknown priority strings to "No priority", so translate by numeric value.
 */
export function toLinearPriority(priority: number): string {
  return LINEAR_PRIORITY_NAMES[priority] ?? "No priority";
}

/**
 * Linear prefixes text fields that start with a spreadsheet formula character
 * with a single quote and strips it again on import. Mirror that behavior so
 * exported files cannot execute formulas when opened in a spreadsheet.
 */
export function guardSpreadsheetFormula(value: string): string {
  return /^[+\-=@∑√∏<>＜＞≤≥＝≠±÷×]/.test(value) ? `'${value}` : value;
}

export function serializeLinearCsv(rows: readonly LinearCsvRow[]): string {
  const lines = [LINEAR_CSV_COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(
      LINEAR_CSV_COLUMNS.map((column) => escapeCsvField(row[column])).join(","),
    );
  }

  return `${lines.join("\r\n")}\r\n`;
}

function escapeCsvField(value: string): string {
  if (!/[",\r\n]/.test(value)) {
    return value;
  }

  return `"${value.replaceAll('"', '""')}"`;
}
