import { describe, expect, it } from "vitest";

import { parseXtermMouseEvents } from "../src/tui/mouse/xterm.js";

describe("xterm mouse parsing", () => {
  it("parses SGR move events", () => {
    expect(parseXtermMouseEvents("\x1B[<35;12;4M")).toEqual([
      { kind: "move", x: 12, y: 4 },
    ]);
  });

  it("parses SGR click press and release events", () => {
    expect(parseXtermMouseEvents("\x1B[<0;7;3M\x1B[<0;7;3m")).toEqual([
      { kind: "move", x: 7, y: 3 },
      { kind: "click", x: 7, y: 3, pressed: true },
      { kind: "move", x: 7, y: 3 },
      { kind: "click", x: 7, y: 3, pressed: false },
    ]);
  });
});
