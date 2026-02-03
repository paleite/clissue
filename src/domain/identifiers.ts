export const IDENTIFIER_REGEX = /^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/;

export function parseIdentifier(identifier: $TSFixMe) {
  if (!IDENTIFIER_REGEX.test(identifier)) {
    return null;
  }
  const [teamKey, numberPart] = identifier.split("-");
  return { teamKey, number: Number(numberPart) };
}

export function formatIdentifier(teamKey: $TSFixMe, number: $TSFixMe) {
  return `${teamKey}-${number}`;
}
