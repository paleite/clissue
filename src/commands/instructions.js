import path from "path";
import { readText, fileExists } from "../utils/fs.js";

export async function instructionsCommand(options) {
  const repoRoot = process.cwd();
  const filePath = path.join(repoRoot, "LLM-INSTRUCTIONS.md");
  if (!(await fileExists(filePath))) {
    throw new Error("LLM-INSTRUCTIONS.md not found in repo root.");
  }
  const content = await readText(filePath);
  if (options.full) {
    console.log(content.trimEnd());
    return;
  }
  const lines = content.split("\n");
  const purpose = extractSection(lines, "Purpose");
  const notes = extractSection(lines, "Important notes");
  const commands = lines.filter((line) => line.startsWith("- issue-as-code "));

  console.log("LLM Instructions (summary)");
  if (purpose.length) {
    console.log("");
    console.log("Purpose:");
    console.log(purpose.join("\n").trim());
  }
  if (notes.length) {
    console.log("");
    console.log("Important notes:");
    console.log(notes.join("\n").trim());
  }
  if (commands.length) {
    console.log("");
    console.log("Commands:");
    for (const cmd of commands) {
      console.log(cmd);
    }
  }
  console.log("");
  console.log("Run with --full to see the complete instructions.");
}

function extractSection(lines, heading) {
  const startIndex = lines.findIndex((line) => line.trim() === heading);
  if (startIndex === -1) {
    return [];
  }
  const output = [];
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith("# ") || line.startsWith("## ")) {
      break;
    }
    if (line.trim().length === 0) {
      continue;
    }
    output.push(line);
  }
  return output;
}
