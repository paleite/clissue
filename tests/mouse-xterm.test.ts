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

  it("parses SGR wheel events and ignores horizontal scrolling", () => {
    expect(
      parseXtermMouseEvents(
        "\x1B[<64;5;6M\x1B[<65;5;6M\x1B[<66;5;6M\x1B[<67;5;6M",
      ),
    ).toEqual([
      { kind: "scroll", x: 5, y: 6, direction: "up" },
      { kind: "scroll", x: 5, y: 6, direction: "down" },
    ]);
  });
});
