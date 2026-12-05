import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { ESLint } from "eslint";

const eslint = new ESLint({ cache: false });

async function expectRules(filePath, expectedRules) {
  const config = await eslint.calculateConfigForFile(filePath);
  assert.ok(config, "No effective config for " + filePath);
  for (const [rule, severity] of Object.entries(expectedRules)) {
    assert.equal(config.rules[rule]?.[0] ?? 0, severity, filePath + ": " + rule);
  }
  assert.ok(!Object.keys(config.rules).some((rule) => rule.startsWith("import/")));

  return config;
}

const typedRules = {
  "@typescript-eslint/no-floating-promises": 2,
  "@typescript-eslint/no-unnecessary-condition": 2,
  "@typescript-eslint/return-await": 2,
  "@typescript-eslint/no-unused-vars": 0,
  "no-unused-vars": 0,
  "unused-imports/no-unused-imports": 2,
  "import-x/no-unresolved": 2,
  "simple-import-sort/imports": 1,
};
const domain = await expectRules("src/domain/issue.ts", {
  ...typedRules,
  "@typescript-eslint/no-explicit-any": 2,
  "import-x/no-default-export": 1,
});
assert.equal(domain.languageOptions.parserOptions.projectService, true);
assert.ok(domain.settings["import-x/resolver-next"]?.length);
await expectRules("src/tui/app.tsx", {
  ...typedRules,
  "react-hooks/rules-of-hooks": 2,
  "react-hooks/exhaustive-deps": 1,
  "react/prop-types": 0,
});
await expectRules("eslint.config.mjs", {
  "@typescript-eslint/no-floating-promises": 0,
  "unused-imports/no-unused-imports": 2,
});
await expectRules("tests/config.test.ts", {
  ...typedRules,
  "@typescript-eslint/no-explicit-any": 0,
});
const fixtureDirectory = await mkdtemp(join("src", "tui", "lint-policy-fixture-"));
try {
  const invalidFile = join(fixtureDirectory, "invalid.ts");
  const validFile = join(fixtureDirectory, "valid.ts");
  const invalidHookFile = join(fixtureDirectory, "invalid-hook.tsx");
  await writeFile(invalidFile, [
    'import { readFile } from "node:fs/promises";',
    'export function invalid(value: string): string {',
    '  Promise.resolve("unhandled");',
    '  if (value === undefined) {',
    '    return "";',
    '  }',
    '  return value;',
    '}',
  ].join("\n"));
  await writeFile(validFile, 'export function valid(value: string): string { return value; }\n');
  await writeFile(invalidHookFile, [
    'import { useState } from "react";',
    'export function InvalidHook({ enabled }: { enabled: boolean }) {',
    '  if (enabled) { useState(0); }',
    '  return null;',
    '}',
  ].join("\n"));
  const [invalid, valid, hook] = await eslint.lintFiles([invalidFile, validFile, invalidHookFile]);
  for (const result of [invalid, valid, hook]) {
    assert.equal(result.fatalErrorCount, 0, JSON.stringify(result.messages));
  }
  for (const rule of ["unused-imports/no-unused-imports", "@typescript-eslint/no-floating-promises", "@typescript-eslint/no-unnecessary-condition"]) {
    assert.ok(invalid.messages.some((message) => message.ruleId === rule), "Missing fixture diagnostic: " + rule);
  }
  assert.ok(hook.messages.some((message) => message.ruleId === "react-hooks/rules-of-hooks"));
  assert.equal(valid.errorCount, 0, JSON.stringify(valid.messages));
} finally {
  await rm(fixtureDirectory, { recursive: true, force: true });
}
console.log("ESLint policy verified.");
