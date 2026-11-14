import { render } from "ink";

import { App } from "./app.js";
import { createMouseDriver, MouseDriverProvider } from "./mouse/driver.js";

export function runTui() {
  const mouseDriver = createMouseDriver();

  try {
    render(
      <MouseDriverProvider driver={mouseDriver}>
        <App mouseDriver={mouseDriver} />
      </MouseDriverProvider>,
      { incrementalRendering: true },
    );
  } catch (error) {
    if (mouseDriver.getStatus() !== "enabled") {
      throw error;
    }

    const fallbackDriver = createMouseDriver({
      ...process.env,
      CLISSUE_TUI_MOUSE: "0",
    });
    render(<App mouseDriver={fallbackDriver} />, { incrementalRendering: true });
  }
}
