import YAML from "yaml";

export function parseYaml(text: $TSFixMe) {
  return YAML.parse(text);
}

export function stringifyYaml(value: $TSFixMe) {
  const doc = new YAML.Document(value);
  (doc as $TSFixMe).indent = 2;
  (doc as $TSFixMe).lineWidth = 0;
  (doc as $TSFixMe).keepSourceTokens = false;
  return doc.toString();
}
