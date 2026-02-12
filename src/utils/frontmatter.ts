import YAML, { type Node } from "yaml";

import { parseYaml, stringifyYaml } from "./yaml.js";

const FRONT_MATTER_BOUNDARY = "---";

export function parseFrontMatter(markdown: string): {
  frontMatter: unknown;
  body: string;
  rawYaml: string | null;
} {
  const firstBoundary = matchBoundaryLine(markdown, 0);
  if (!firstBoundary || firstBoundary.start !== 0) {
    return { frontMatter: null, body: markdown, rawYaml: null };
  }

  const secondBoundary = findBoundaryLine(markdown, firstBoundary.end);
  if (!secondBoundary) {
    throw new SyntaxError("Invalid front-matter boundaries");
  }

  const yamlBlock = markdown.slice(firstBoundary.end, secondBoundary.start);
  const frontMatter = parseYaml(yamlBlock);
  const body = markdown.slice(secondBoundary.end).replace(/^\n/, "");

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

export function mergeFrontMatterYaml(
  existingYaml: string,
  updatedFrontMatter: Record<string, unknown>,
): string {
  const doc = YAML.parseDocument(existingYaml, {
    keepSourceTokens: true,
  }) as YAML.Document<Node>;
  const root = doc.contents;
  if (!root || !YAML.isMap(root)) {
    return stringifyYaml(updatedFrontMatter);
  }

  for (const [key, value] of Object.entries(updatedFrontMatter)) {
    root.set(key, value);
  }

  return doc.toString();
}

function findBoundaryLine(markdown: string, fromIndex: number) {
  let cursor = fromIndex;
  while (cursor < markdown.length) {
    const boundary = matchBoundaryLine(markdown, cursor);
    if (boundary) {
      return boundary;
    }

    const nextNewline = markdown.indexOf("\n", cursor);
    if (nextNewline === -1) {
      break;
    }

    cursor = nextNewline + 1;
  }

  return null;
}

function matchBoundaryLine(markdown: string, start: number) {
  if (start > 0 && markdown[start - 1] !== "\n") {
    return null;
  }

  const newlineIndex = markdown.indexOf("\n", start);
  const lineEnd = newlineIndex === -1 ? markdown.length : newlineIndex;
  const line = markdown.slice(start, lineEnd).replace(/\r$/, "");
  if (!/^---\s*$/.test(line)) {
    return null;
  }

  return {
    start,
    end: newlineIndex === -1 ? markdown.length : newlineIndex + 1,
  };
}
