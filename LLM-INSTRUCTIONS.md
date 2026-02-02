# Issue-as-Code LLM Instructions

Purpose: Provide a concise command reference and operational guidance for LLM agents working in this repo.

Important notes

- Issues are files and are meant to be kept in version control. Add `issues/**` to commits, but do not commit `.issue-as-code/drafts/**`.
- Proposal creation can take up to 3 minutes depending on model latency and repo size.

Commands

- issue-as-code init
  - Initializes `issue-as-code.config.json` and registries.
  - Prompts for team name and team key if no team registry exists.

- issue-as-code new --team-key <TEAM> --title "..."
  - Creates a new issue without LLM assistance.

- issue-as-code propose --input "..." [--accept]
  - Runs the LLM proposal flow and writes a draft in `.issue-as-code/drafts/<IDENTIFIER>/issue.md`.
  - If `--accept` is provided (or accepted interactively), the issue is written to `issues/<IDENTIFIER>/issue.md`.
  - After acceptance, the CLI prints the stored file path.

- issue-as-code lint [--fix]
  - Validates issue files.
  - `--fix` auto-fixes mirrors and removes empty `relations.yml` / `attachments.yml`.

- issue-as-code list
  - Lists issues (identifier + title).

- issue-as-code show --identifier <IDENTIFIER>
  - Prints the issue markdown.

- issue-as-code search --query "..."
  - Searches using the projection DB when available.

- issue-as-code rebuild
  - Rebuilds the projection database.

- issue-as-code attach --identifier <IDENTIFIER> --file <PATH>
- issue-as-code attach --identifier <IDENTIFIER> --url <URL>
  - Adds file or URL attachments to an issue.

- issue-as-code relation --identifier <IDENTIFIER> --related-identifier <IDENTIFIER> --type <TYPE>
  - Adds relations (type: blocking, blocked-by, related, duplicate-of).
  - Use --remove to delete a relation.

- issue-as-code state --list
- issue-as-code state --identifier <IDENTIFIER> --state <STATE_OR_ID>
  - Lists or updates workflow state.

- issue-as-code labels --list
- issue-as-code labels --identifier <IDENTIFIER> --labels "name1,name2"
  - Lists or updates labels.

- issue-as-code priority --list
- issue-as-code priority --identifier <IDENTIFIER> --priority <0-4>
  - Lists or updates priority.
