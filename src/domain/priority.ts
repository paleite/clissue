export const PRIORITY_LABELS = {
  0: "No priority",
  1: "Urgent",
  2: "High",
  3: "Normal",
  4: "Low",
};

export function getPriorityName(value: $TSFixMe) {
  // @ts-expect-error TS(7053) FIXME: Element implicitly has an 'any' type because expre... Remove this comment to see the full error message
  return PRIORITY_LABELS[value] ?? "Unknown";
}

export function listPriorities() {
  return Object.entries(PRIORITY_LABELS).map(([value, name]) => ({
    value: Number(value),
    name,
  }));
}
