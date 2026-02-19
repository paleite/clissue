export type MouseSupportStatus = "enabled" | "disabled" | "unsupported";

export function isItermZshEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const termProgram = env.TERM_PROGRAM;
  const shell = env.SHELL ?? "";

  return termProgram === "iTerm.app" && shell.toLowerCase().includes("zsh");
}

export function resolveMouseSupportStatus(
  env: NodeJS.ProcessEnv = process.env,
): MouseSupportStatus {
  const override = env.CLISSUE_TUI_MOUSE;
  if (override === "0") {
    return "disabled";
  }

  if (override === "1") {
    return "enabled";
  }

  return isItermZshEnvironment(env) ? "enabled" : "unsupported";
}
