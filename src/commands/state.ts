import { z } from "zod";

import { loadConfig } from "../config.js";
import { setIssueState } from "../domain/mutations/set-state.js";
import { loadRegistries } from "../domain/registries.js";

type StateOptions = {
  list?: boolean;
  identifier?: string;
  state?: string;
};

const stateInputSchema = z.object({
  identifier: z
    .string()
    .min(1, "Provide --identifier and --state, or use --list."),
  state: z.string().min(1, "Provide --identifier and --state, or use --list."),
});

export async function stateCommand(options: StateOptions) {
  const repoRoot = process.cwd();
  const { config } = await loadConfig(repoRoot);
  const registries = await loadRegistries(repoRoot, config);

  if (options.list) {
    listStates(registries.states);

    return;
  }

  const { identifier, state: stateInput } = stateInputSchema.parse(options);
  const result = await setIssueState({
    repoRoot,
    identifier,
    state: stateInput,
  });

  console.log(`Updated state for ${identifier} to ${result.state.name}`);
}

function listStates(
  states: Array<{ id: string; name: string; position: number; type: string }>,
) {
  const sorted = [...states].sort((a, b) => a.position - b.position);
  for (const state of sorted) {
    console.log(`${state.name} (${state.type}) [${state.id}]`);
  }
}
