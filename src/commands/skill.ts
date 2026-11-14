const INSTRUCTIONS_TEXT = `---
name: clissue
description: clissue CLI reference and operational guidance. Use when working with issue files, proposing issues via LLM, or operating the clissue CLI in this repo.
---

# clissue

## Required workflow
1. Clarify the goal (new issue, LLM-assisted proposal, update, search, lint) and required identifiers (team key, issue ID).
2. Read first when needed (\`list\`, \`show\`, \`search\`).
3. Choose creation path intentionally:
   - Use \`clissue new\` for manual/non-LLM issue creation.
   - Use \`clissue propose\` only when LLM-assisted drafting/refinement is explicitly wanted.
   - Neither command is "better"; they are different mechanisms.
4. If scope is too large for one focused implementation/review cycle, split into sub-issues:
   - Create a parent tracker issue for coordination.
   - Create child execution issues.
   - Link parent/children with relations.
5. Set/update metadata deliberately:
   - State (\`clissue state\`)
   - Labels (\`clissue labels\`)
   - Priority (\`clissue priority\`)
   - Relations (\`clissue relation\`)
6. Validate with \`clissue lint\` (or \`clissue lint --fix\` then \`clissue lint\`).
7. Summarize completed work and include lint outcome.

## Important notes
- Keep issues in version control. Add \`issues/**\` to commits, but do not commit \`.clissue/drafts/**\`.
- Expect proposal creation to take up to 3 minutes depending on model latency and repo size.
- Estimates are out of scope unless estimate fields/commands are added to clissue.
- Default to \`clissue new\` unless the user explicitly asks for LLM-assisted issue drafting.

## Commands
- clissue init [--team-name <NAME>] [--team-key <KEY>]
  - Initialize \`clissue.config.json\` and registries.
  - Prompt for team name and team key if no team registry exists and flags are not provided.

- clissue new --team-key <TEAM> --title "..."
  - Create a new issue without LLM assistance.
  - Use when input is already clear and should be preserved manually.

- clissue propose --input "..." [--accept]
  - Run the LLM proposal flow and write a draft in \`.clissue/drafts/<IDENTIFIER>/issue.md\`.
  - If \`--accept\` is provided (or accepted interactively), write the issue to \`issues/<IDENTIFIER>/issue.md\`.
  - After acceptance, print the stored file path.
  - Use only when LLM-assisted drafting/refinement is explicitly wanted.

- clissue lint [--fix]
  - Validate issue files.
  - With \`--fix\`, auto-fix mirrors and remove empty \`relations.yml\` / \`attachments.yml\`.

- clissue list
  - List issues (identifier + title).

- clissue show --identifier <IDENTIFIER>
  - Print the issue markdown.

- clissue search --query "..."
  - Search using the projection DB when available.

- clissue export [--output <PATH>] [--team <TEAM>]
  - Export issues as a CSV that Linear's importer accepts.
  - Pass \`--team\` when exporting one of several teams.

- clissue rebuild
  - Rebuild the projection database.

- clissue attach --identifier <IDENTIFIER> --file <PATH>
- clissue attach --identifier <IDENTIFIER> --url <URL>
  - Add file or URL attachments to an issue.

- clissue relation --identifier <IDENTIFIER> --related-identifier <IDENTIFIER> --type <TYPE>
  - Add relations (type: blocking, blocked-by, related, duplicate-of).
  - Use --remove to delete a relation.

- clissue state --list
- clissue state --identifier <IDENTIFIER> --state <STATE_OR_ID>
  - List or update workflow state.

- clissue labels --list
- clissue labels --identifier <IDENTIFIER> --labels "name1,name2"
  - List or update labels.

- clissue priority --list
- clissue priority --identifier <IDENTIFIER> --priority <0-4>
  - List or update priority.

## Relation semantics
- \`blocked-by\`: issue cannot proceed until dependency completes.
- \`blocking\`: this issue prevents another issue from proceeding.
- \`related\`: contextual linkage without execution dependency.
- \`duplicate-of\`: duplicate tracking.

## State usage guidance
- \`Backlog\` / \`Triage\`: not ready to execute.
- \`Todo\`: actionable and ready.
- \`In Progress\`: active implementation.
- \`Done\`: completed and verified.
- \`Canceled\` / \`Duplicate\`: explicitly closed with reason/context.

## Mandatory authoring policy for agents
- Evaluate issue size at creation time. If too large, split into a parent tracker issue and child execution issues.
- Evaluate dependencies at creation time; avoid leaving known dependencies unlinked.
- Add \`blocked-by\` for prerequisites, \`blocking\` for downstream gated work, and \`related\` for non-blocking linkage.
- Ensure labels reflect area/type/risk and priority is intentionally set (do not keep \`0\` unless urgency is truly unknown).
- Keep frontmatter mirrors/canonical fields consistent by using CLI update commands, then run lint.

## Completion report requirements
For each created/updated issue, report:
- identifier
- chosen command path (\`new\` or \`propose\`)
- state
- labels
- priority
- added relations
- lint result
`;

export function skillCommand() {
  console.log(INSTRUCTIONS_TEXT.trimEnd());
}
