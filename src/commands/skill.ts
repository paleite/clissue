const INSTRUCTIONS_TEXT = `---
name: clissue
description: clissue CLI reference and operational guidance. Use when working with issue files, proposing issues via LLM, or operating the clissue CLI in this repo.
---

# clissue

## Required workflow
1. Clarify the goal (new issue, proposal, update, search, lint) and required identifiers (team key, issue ID).
2. Read first when needed (\`list\`, \`show\`, \`search\`), then create/update, then validate (\`lint\`).
3. Summarize changes and note next steps.

## Important notes
- Keep issues in version control. Add \`issues/**\` to commits, but do not commit \`.clissue/drafts/**\`.
- Expect proposal creation to take up to 3 minutes depending on model latency and repo size.

## Commands
- clissue init [--team-name <NAME>] [--team-key <KEY>]
  - Initialize \`clissue.config.json\` and registries.
  - Prompt for team name and team key if no team registry exists and flags are not provided.

- clissue new --team-key <TEAM> --title "..."
  - Create a new issue without LLM assistance.

- clissue propose --input "..." [--accept]
  - Run the LLM proposal flow and write a draft in \`.clissue/drafts/<IDENTIFIER>/issue.md\`.
  - If \`--accept\` is provided (or accepted interactively), write the issue to \`issues/<IDENTIFIER>/issue.md\`.
  - After acceptance, print the stored file path.

- clissue lint [--fix]
  - Validate issue files.
  - With \`--fix\`, auto-fix mirrors and remove empty \`relations.yml\` / \`attachments.yml\`.

- clissue list
  - List issues (identifier + title).

- clissue show --identifier <IDENTIFIER>
  - Print the issue markdown.

- clissue search --query "..."
  - Search using the projection DB when available.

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
`;

export function skillCommand() {
  console.log(INSTRUCTIONS_TEXT.trimEnd());
}
