export const PRIORITY_LABELS = {
  0: "No priority",
  1: "Urgent",
  2: "High",
  3: "Normal",
  4: "Low",
};

export function getPriorityName(value) {
  return PRIORITY_LABELS[value] ?? "Unknown";
}

export function listPriorities() {
  return Object.entries(PRIORITY_LABELS).map(([value, name]) => ({
    value: Number(value),
    name,
  }));
}
