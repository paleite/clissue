import {
  MouseProvider,
  useMouse,
  useMouseAction,
  useMousePosition,
} from "@zenobius/ink-mouse";
import type { PropsWithChildren } from "react";
import { useEffect } from "react";

import { type MouseSupportStatus, resolveMouseSupportStatus } from "./env.js";
export type { MouseSupportStatus } from "./env.js";

export type MouseEvent = {
  kind: "move" | "click";
  x: number;
  y: number;
  pressed?: boolean;
};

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
    <MouseProvider>
      <MouseBridge driver={driver} />
      {children}
    </MouseProvider>
  );
}

function MouseBridge({ driver }: { driver: MouseDriver }) {
  const mouse = useMouse();
  const position = useMousePosition();
  const action = useMouseAction();

  useEffect(() => {
    driver.bindControls({
      enable: mouse.enable,
      disable: mouse.disable,
    });

    return () => {
      driver.disable();
    };
  }, [driver, mouse.disable, mouse.enable]);

  useEffect(() => {
    driver.updateRuntimeStatus(mouse.status);
  }, [driver, mouse.status]);

  useEffect(() => {
    driver.emit({ kind: "move", x: position.x, y: position.y });
  }, [driver, position.x, position.y]);

  useEffect(() => {
    if (action === "press") {
      driver.emit({
        kind: "click",
        x: position.x,
        y: position.y,
        pressed: true,
      });

      return;
    }

    if (action === "release") {
      driver.emit({
        kind: "click",
        x: position.x,
        y: position.y,
        pressed: false,
      });
    }
  }, [action, driver, position.x, position.y]);

  return null;
}
