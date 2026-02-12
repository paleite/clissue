export const IDENTIFIER_REGEX = /^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/;

export function parseIdentifier(
  identifier: string,
): { teamKey: string; number: number } | null {
  if (!IDENTIFIER_REGEX.test(identifier)) {
    return null;
  }

  const [teamKey, numberPart] = identifier.split("-");
  if (!teamKey || !numberPart) {
    return null;
  }

  return { teamKey, number: Number(numberPart) };
}

export function formatIdentifier(teamKey: string, number: number): string {
  return `${teamKey}-${number}`;
}
