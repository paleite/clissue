import React from "react";
import { render } from "ink";

import { App } from "./app.js";

export async function runTui() {
  render(<App />);
}
