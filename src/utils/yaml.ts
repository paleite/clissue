import YAML from "yaml";

export function parseYaml<T = unknown>(text: string): T | null {
  return YAML.parse(text) as T | null;
}

export function stringifyYaml(value: unknown): string {
  const doc = new YAML.Document(value) as YAML.Document & {
    indent: number;
    lineWidth: number;
    keepSourceTokens: boolean;
  };
  doc.indent = 2;
  doc.lineWidth = 0;
  doc.keepSourceTokens = false;

  return doc.toString();
}
