import { loadConfig } from "../config.js";
import { lintRepo } from "../domain/lint.js";

export async function lintCommand(options: $TSFixMe) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const diagnostics = await lintRepo(repoRoot, config, {
    fix: Boolean(options.fix),
  });

  if (diagnostics.length === 0) {
    console.log("No issues found.");
    return;
  }

  for (const diag of diagnostics) {
    console.log(
      `${diag.level.toUpperCase()}: ${diag.filePath} (${diag.field}) ${diag.message}`,
    );
  }

  process.exitCode = 1;
}
