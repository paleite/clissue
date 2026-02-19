import { describe, expect, it } from "vitest";

import {
  isItermZshEnvironment,
  resolveMouseSupportStatus,
} from "../src/tui/mouse/env.js";

describe("mouse env gating", () => {
  it("enables by default for iTerm2 + zsh", () => {
    const env = {
      TERM_PROGRAM: "iTerm.app",
      SHELL: "/bin/zsh",
    };

    expect(isItermZshEnvironment(env)).toBe(true);
    expect(resolveMouseSupportStatus(env)).toBe("enabled");
  });

  it("defaults to unsupported for non-iTerm environments", () => {
    const env = {
      TERM_PROGRAM: "Apple_Terminal",
      SHELL: "/bin/zsh",
    };

    expect(resolveMouseSupportStatus(env)).toBe("unsupported");
  });

  it("respects force enable and force disable overrides", () => {
    const forceOn = {
      TERM_PROGRAM: "Apple_Terminal",
      SHELL: "/bin/bash",
      CLISSUE_TUI_MOUSE: "1",
    };
    const forceOff = {
      TERM_PROGRAM: "iTerm.app",
      SHELL: "/bin/zsh",
      CLISSUE_TUI_MOUSE: "0",
    };

    expect(resolveMouseSupportStatus(forceOn)).toBe("enabled");
    expect(resolveMouseSupportStatus(forceOff)).toBe("disabled");
  });
});
