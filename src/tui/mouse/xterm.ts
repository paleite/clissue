import type { MouseEvent } from "./driver.js";

const ENABLE_MOUSE =
  "\x1B[?1000h" + "\x1B[?1003h" + "\x1B[?1015h" + "\x1B[?1006h";
const DISABLE_MOUSE =
  "\x1B[?1003l" + "\x1B[?1006l" + "\x1B[?1015l" + "\x1B[?1000l";

// ESC is required to match xterm SGR mouse sequences.
// eslint-disable-next-line no-control-regex
const sgrMousePattern = /\x1B\[<(\d+);(\d+);(\d+)([Mm])/g;

type XtermMouseSessionOptions = {
  stdin: NodeJS.ReadableStream;
  stdout: NodeJS.WritableStream;
  emit: (event: MouseEvent) => void;
};

export type XtermMouseSession = {
  enable: () => void;
  disable: () => void;
};

export function createXtermMouseSession({
  emit,
  stdin,
  stdout,
}: XtermMouseSessionOptions): XtermMouseSession {
  let enabled = false;

  const handleData = (data: Buffer | string) => {
    for (const event of parseXtermMouseEvents(String(data))) {
      emit(event);
    }
  };

  return {
    enable() {
      if (enabled) {
        return;
      }

      enabled = true;
      stdout.write(ENABLE_MOUSE);
      stdin.on("data", handleData);
    },
    disable() {
      if (!enabled) {
        return;
      }

      enabled = false;
      stdin.off("data", handleData);
      stdout.write(DISABLE_MOUSE);
    },
  };
}

export function parseXtermMouseEvents(input: string): MouseEvent[] {
  const events: MouseEvent[] = [];

  for (const match of input.matchAll(sgrMousePattern)) {
    const buttonCode = Number(match[1]);
    const x = Number(match[2]);
    const y = Number(match[3]);
    const finalByte = match[4];

    // Wheel events use buttons 64-67; the low two bits select the direction.
    if ((buttonCode & 64) === 64) {
      const wheel = buttonCode & 3;
      if (wheel === 0 || wheel === 1) {
        events.push({
          kind: "scroll",
          x,
          y,
          direction: wheel === 0 ? "up" : "down",
        });
      }

      continue;
    }

    // The 32 bit marks pointer motion rather than a button press.
    if ((buttonCode & 32) === 32) {
      events.push({ kind: "move", x, y });

      continue;
    }

    events.push({ kind: "move", x, y });

    if ((buttonCode & 3) === 0) {
      events.push({
        kind: "click",
        x,
        y,
        pressed: finalByte === "M",
      });
    }
  }

  return events;
}
