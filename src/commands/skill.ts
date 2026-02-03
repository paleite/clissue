const INSTRUCTIONS_TEXT = `---
name: issue-as-code
description: Issue-as-Code CLI reference and operational guidance. Use when working with issue files, proposing issues via LLM, or operating the issue-as-code CLI in this repo.
---

# Issue-as-Code

## Required workflow
1. Clarify the goal (new issue, proposal, update, search, lint) and required identifiers (team key, issue ID).
2. Read first when needed (\`list\`, \`show\`, \`search\`), then create/update, then validate (\`lint\`).
3. Summarize changes and note next steps.

## Important notes
- Keep issues in version control. Add \`issues/**\` to commits, but do not commit \`.issue-as-code/drafts/**\`.
- Expect proposal creation to take up to 3 minutes depending on model latency and repo size.

## Commands
- issue-as-code init [--team-name <NAME>] [--team-key <KEY>]
  - Initialize \`issue-as-code.config.json\` and registries.
  - Prompt for team name and team key if no team registry exists and flags are not provided.

- issue-as-code new --team-key <TEAM> --title "..."
  - Create a new issue without LLM assistance.

- issue-as-code propose --input "..." [--accept]
  - Run the LLM proposal flow and write a draft in \`.issue-as-code/drafts/<IDENTIFIER>/issue.md\`.
  - If \`--accept\` is provided (or accepted interactively), write the issue to \`issues/<IDENTIFIER>/issue.md\`.
  - After acceptance, print the stored file path.

- issue-as-code lint [--fix]
  - Validate issue files.
  - With \`--fix\`, auto-fix mirrors and remove empty \`relations.yml\` / \`attachments.yml\`.

- issue-as-code list
  - List issues (identifier + title).

- issue-as-code show --identifier <IDENTIFIER>
  - Print the issue markdown.

- issue-as-code search --query "..."
  - Search using the projection DB when available.

- issue-as-code rebuild
  - Rebuild the projection database.

- issue-as-code attach --identifier <IDENTIFIER> --file <PATH>
- issue-as-code attach --identifier <IDENTIFIER> --url <URL>
  - Add file or URL attachments to an issue.

- issue-as-code relation --identifier <IDENTIFIER> --related-identifier <IDENTIFIER> --type <TYPE>
  - Add relations (type: blocking, blocked-by, related, duplicate-of).
  - Use --remove to delete a relation.

- issue-as-code state --list
- issue-as-code state --identifier <IDENTIFIER> --state <STATE_OR_ID>
  - List or update workflow state.

- issue-as-code labels --list
- issue-as-code labels --identifier <IDENTIFIER> --labels "name1,name2"
  - List or update labels.

- issue-as-code priority --list
- issue-as-code priority --identifier <IDENTIFIER> --priority <0-4>
  - List or update priority.
`;

export async function skillCommand() {
  console.log(INSTRUCTIONS_TEXT.trimEnd());
}
