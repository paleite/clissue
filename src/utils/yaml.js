import YAML from "yaml";

export function parseYaml(text) {
  return YAML.parse(text);
}

export function stringifyYaml(value) {
  const doc = new YAML.Document(value);
  doc.indent = 2;
  doc.lineWidth = 0;
  doc.keepSourceTokens = false;
  return doc.toString();
}
