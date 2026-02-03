export const PRIORITY_LABELS = {
  0: "No priority",
  1: "Urgent",
  2: "High",
  3: "Normal",
  4: "Low",
} as const satisfies Record<number, string>;

export function getPriorityName(value: number): string {
  return Object.hasOwn(PRIORITY_LABELS, value)
    ? PRIORITY_LABELS[value as keyof typeof PRIORITY_LABELS]
    : "Unknown";
}

export function listPriorities() {
  return Object.entries(PRIORITY_LABELS).map(([value, name]) => ({
    value: Number(value),
    name,
  }));
}
