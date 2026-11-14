#!/usr/bin/env node

import { Command } from "commander";
import { z } from "zod";

import packageJson from "../package.json" with { type: "json" };
import { attachCommand } from "./commands/attach.js";
import { exportCommand } from "./commands/export.js";
import { initCommand } from "./commands/init.js";
import { labelsCommand } from "./commands/labels.js";
import { lintCommand } from "./commands/lint.js";
import { listCommand } from "./commands/list.js";
import { newCommand } from "./commands/new.js";
import { priorityCommand } from "./commands/priority.js";
import { proposeCommand } from "./commands/propose.js";
import { rebuildCommand } from "./commands/rebuild.js";
import { relationCommand } from "./commands/relation.js";
import { searchCommand } from "./commands/search.js";
import { showCommand } from "./commands/show.js";
import { skillCommand } from "./commands/skill.js";
import { stateCommand } from "./commands/state.js";

const packageJsonSchema = z.object({
  description: z.string().min(1),
  name: z.string().min(1),
  version: z.string().min(1),
});

const validatedPackageJson = packageJsonSchema.parse(packageJson);

const program = new Command();

program
  .name(validatedPackageJson.name)
  .description(validatedPackageJson.description)
  .version(validatedPackageJson.version);

program
  .command("init")
  .description("Initialize clissue repo config and registries")
  .option("--team-name <teamName>", "Team name (if teams registry is missing)")
  .option("--team-key <teamKey>", "Team key (if teams registry is missing)")
  .option(
    "--upgrade",
    "Add new config defaults and migrate old built-in prompt overrides",
  )
  .action(initCommand);

program
  .command("new")
  .description("Create a new issue without LLM assistance")
  .option("--team-key <teamKey>", "Team key (e.g. ALE)")
  .requiredOption("--title <title>", "Issue title")
  .action(newCommand);

program
  .command("propose")
  .description("Propose a new issue using an LLM provider")
  .option("--input <text>", "Input text for the proposal")
  .option("--file <path>", "Read input text from file")
  .option("--accept", "Accept and write the proposed issue")
  .action(proposeCommand);

program
  .command("lint")
  .description("Validate issue files")
  .option("--fix", "Auto-fix lint issues when possible")
  .action(lintCommand);

program
  .command("list")
  .description("List issues")
  .option("--show-triage", "Include triage issues")
  .option("--show-closed", "Include done and canceled issues")
  .action(listCommand);

program
  .command("export")
  .description("Export issues as a Linear-compatible CSV")
  .option("--output <path>", "CSV output path (default: linear-export.csv)")
  .option("--team <teamKey>", "Only export issues for this team")
  .option("--open", "Export open issues plus issues directly related to them")
  .action(exportCommand);

program
  .command("show")
  .description("Show an issue by identifier")
  .requiredOption("--identifier <identifier>", "Issue identifier (e.g. ALE-1)")
  .action(showCommand);

program
  .command("search")
  .description("Search issues")
  .requiredOption("--query <query>", "Search query")
  .action(searchCommand);

program
  .command("rebuild")
  .description("Rebuild the projection database")
  .action(rebuildCommand);

program
  .command("attach")
  .description("Attach a file or URL to an issue")
  .requiredOption("--identifier <identifier>", "Issue identifier")
  .option("--file <path>", "Path to file attachment")
  .option("--url <url>", "URL attachment")
  .action(attachCommand);

program
  .command("relation")
  .description("Add or remove relations")
  .requiredOption("--identifier <identifier>", "Issue identifier")
  .requiredOption(
    "--type <type>",
    "Relation type (blocking, blocked-by, related, duplicate-of)",
  )
  .requiredOption(
    "--related-identifier <identifier>",
    "Related issue identifier",
  )
  .option("--remove", "Remove relation instead of adding")
  .action(relationCommand);

program
  .command("state")
  .description("Update or list workflow states")
  .option("--list", "List workflow states")
  .option("--identifier <identifier>", "Issue identifier")
  .option("--state <state>", "State name or id")
  .action(stateCommand);

program
  .command("labels")
  .description("Update or list labels")
  .option("--list", "List labels")
  .option("--identifier <identifier>", "Issue identifier")
  .option("--labels <labels>", "Comma-separated label names or ids")
  .action(labelsCommand);

program
  .command("priority")
  .description("Update or list priorities")
  .option("--list", "List priorities")
  .option("--identifier <identifier>", "Issue identifier")
  .option("--priority <priority>", "Priority value 0-4")
  .action(priorityCommand);

program
  .command("skill")
  .description("Show the clissue skill")
  .action(skillCommand);

async function main() {
  const hasArgs = process.argv.slice(2).length > 0;
  if (!hasArgs && process.stdin.isTTY && process.stdout.isTTY) {
    const { runTui } = await import("./tui/run.js");
    runTui();

    return;
  }

  await program.parseAsync();
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
