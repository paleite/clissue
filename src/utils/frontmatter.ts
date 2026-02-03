import { parseYaml, stringifyYaml } from "./yaml.js";

const FRONT_MATTER_BOUNDARY = "---";

export function parseFrontMatter(markdown: string): {
  frontMatter: unknown;
  body: string;
  rawYaml: string | null;
} {
  if (!markdown.startsWith(FRONT_MATTER_BOUNDARY)) {
    return { frontMatter: null, body: markdown, rawYaml: null };
  }
  const parts = markdown.split(/^---\s*$/m);
  if (parts.length < 3) {
    throw new SyntaxError("Invalid front-matter boundaries");
  }
  const yamlBlock = (parts[1] ?? "").replace(/^\n/, "");
  if (containsYamlComment(yamlBlock)) {
    throw new SyntaxError("Front-matter contains comments");
  }
  const frontMatter = parseYaml(yamlBlock);
  const body = parts.slice(2).join("---").replace(/^\n/, "");

  return { frontMatter, body, rawYaml: yamlBlock };
}

export function serializeFrontMatter(
  frontMatter: unknown,
  body: string,
): string {
  const yamlText = stringifyYaml(frontMatter);
  const normalizedBody = body.endsWith("\n") ? body : `${body}\n`;

  return `${FRONT_MATTER_BOUNDARY}\n${yamlText}${FRONT_MATTER_BOUNDARY}\n\n${normalizedBody}`;
}

function containsYamlComment(yamlBlock: string) {
  const lines = yamlBlock.split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#")) {
      return true;
    }
    const hashIndex = line.indexOf("#");
    if (hashIndex !== -1) {
      const before = line.slice(0, hashIndex);
      if (before.trim() !== "") {
        return true;
      }
    }
  }

  return false;
}
