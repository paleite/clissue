#!/usr/bin/env node
import { Command } from "commander";
import { initCommand } from "./commands/init.js";
import { newCommand } from "./commands/new.js";
import { proposeCommand } from "./commands/propose.js";
import { lintCommand } from "./commands/lint.js";
import { listCommand } from "./commands/list.js";
import { showCommand } from "./commands/show.js";
import { searchCommand } from "./commands/search.js";
import { attachCommand } from "./commands/attach.js";
import { relationCommand } from "./commands/relation.js";
import { rebuildCommand } from "./commands/rebuild.js";

const program = new Command();

program
  .name("issue-as-code")
  .description("Local-first issue tracking as files")
  .version("0.1.0");

program
  .command("init")
  .description("Initialize issue-as-code repo config and registries")
  .action(initCommand);

program
  .command("new")
  .description("Create a new issue without LLM assistance")
  .requiredOption("--team-key <teamKey>", "Team key (e.g. ALE)")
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

program.command("list").description("List issues").action(listCommand);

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

program.parse();
