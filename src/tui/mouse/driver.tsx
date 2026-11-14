import { useStdin, useStdout } from "ink";
import type { PropsWithChildren } from "react";
import { useEffect } from "react";

import { type MouseSupportStatus, resolveMouseSupportStatus } from "./env.js";
import { createXtermMouseSession } from "./xterm.js";
export type { MouseSupportStatus } from "./env.js";

export type MouseEvent =
  | { kind: "move"; x: number; y: number }
  | { kind: "click"; x: number; y: number; pressed: boolean }
  | { kind: "scroll"; x: number; y: number; direction: "up" | "down" };

type MouseHandler = (event: MouseEvent) => void;

type MouseControls = {
  enable: () => void;
  disable: () => void;
};

export type MouseDriver = {
  isSupportedEnvironment: () => boolean;
  isEnabled: () => boolean;
  enable: () => void;
  disable: () => void;
  subscribe: (handler: MouseHandler) => () => void;
  getStatus: () => MouseSupportStatus;
  shouldMountProvider: () => boolean;
  bindControls: (controls: MouseControls) => void;
  updateRuntimeStatus: (status: "enabled" | "disabled") => void;
  emit: (event: MouseEvent) => void;
};

export function createMouseDriver(
  env: NodeJS.ProcessEnv = process.env,
): MouseDriver {
  let status = resolveMouseSupportStatus(env);
  const listeners = new Set<MouseHandler>();
  let controls: MouseControls | null = null;

  const shouldMountProvider = status === "enabled";

  return {
    isSupportedEnvironment() {
      return status !== "unsupported";
    },
    isEnabled() {
      return status === "enabled";
    },
    getStatus() {
      return status;
    },
    shouldMountProvider() {
      return shouldMountProvider;
    },
    enable() {
      if (status === "unsupported") {
        return;
      }

      status = "enabled";
      controls?.enable();
    },
    disable() {
      if (status === "unsupported") {
        return;
      }

      controls?.disable();
      status = "disabled";
    },
    subscribe(handler: MouseHandler) {
      listeners.add(handler);

      return () => {
        listeners.delete(handler);
      };
    },
    bindControls(nextControls: MouseControls) {
      controls = nextControls;
      if (status === "enabled") {
        controls.enable();
      }
    },
    updateRuntimeStatus(runtimeStatus: "enabled" | "disabled") {
      if (status === "unsupported") {
        return;
      }

      status = runtimeStatus;
    },
    emit(event: MouseEvent) {
      for (const listener of listeners) {
        listener(event);
      }
    },
  };
}

export function MouseDriverProvider({
  children,
  driver,
}: PropsWithChildren<{ driver: MouseDriver }>) {
  if (!driver.shouldMountProvider()) {
    return children;
  }

  return (
    <>
      <MouseBridge driver={driver} />
      {children}
    </>
  );
}

function MouseBridge({ driver }: { driver: MouseDriver }) {
  const { stdin } = useStdin();
  const { stdout } = useStdout();

  useEffect(() => {
    const session = createXtermMouseSession({
      stdin,
      stdout,
      emit: driver.emit,
    });

    driver.bindControls({
      enable: session.enable,
      disable: session.disable,
    });

    driver.updateRuntimeStatus("enabled");

    return () => {
      session.disable();
      driver.updateRuntimeStatus("disabled");
    };
  }, [driver, stdin, stdout]);

  return null;
}
