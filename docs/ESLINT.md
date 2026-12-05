# ESLint policy

Aligned with ESLINT_AGENT_CANONICAL_SPEC.md and ESLINT_MASTER_PREFERENCE_SPEC.md.
The policy targets correctness and refactor safety. Formatting is separate from lint.

## Commands

- `pnpm lint:eslint`: effective policy fixtures, then repository lint without source mutation.
- `pnpm lint:policy`: verify resolved rules and execute positive and negative fixtures.
- `pnpm typecheck`: independent compiler gate.
- `pnpm format`: separate Prettier execution.

Warnings are contextual; do not globally promote them without four weeks of low
churn, green typed lint and no recurring false positives. Errors block PR CI.
Installation must use the committed frozen lockfile.

## Preset registry

| Preset | Effect | Use when | Do not use when |
| --- | --- | --- | --- |
| TypeScript recommendedTypeChecked | Typed async and unsafe-operation checks | Authored TS with projectService | JS outside the TS graph |
| import-x flat/typescript | TS import semantics | TS resolution | JS-only zones |
| React flat/jsx-runtime | Automatic JSX transform | Modern React TSX | Classic runtime or non-React code |
| Vitest recommended | Test correctness | Vitest tests | Production code |

## Condition contracts

Owner: repository maintainers. Revalidate at PR review and by 2027-01-05 or
when the trigger changes. Review dates are not permission to suppress diagnostics.

| Scope | Category | Reason / revalidation trigger |
| --- | --- | --- |
| All authored TS | tooling | projectService with root tsconfig; revisit on project changes |
| JS and MJS tooling | tooling + zone | outside typed graph; syntax lint, Node globals; revisit if included |
| src/tui/** | runtime + risk | React correctness; TS owns props; Rules of Hooks error, exhaustive-deps warn until maturity criteria met |
| src/** | zone | named exports for internal modules; revalidate host-owned entrypoints |
| NodeNext TS modules | runtime | explicit relative .js extensions are required by Node ESM; never autofix them away |
| Tests / tooling | zone | intentional invalid test fixtures and pragmatic tooling interop; other typed checks stay active |

## Compound contracts

- React + TSX: turn off prop-types because TS owns prop contracts; restore in JS React zones.
- unused-imports + TS: disable duplicate core/TS unused rules; restore the TS rule if plugin removed.
- Typed TS + untyped JS tooling: scope typed presets to the TS graph; revisit if JS enters that graph.
- NodeNext + import-x: preserve explicit relative extensions and validate resolver behavior after module-resolution changes.
- Prettier config is the final compatibility layer; never run Prettier inside ESLint.

Conditional plugins: no TanStack Query, Testing Library, Jest DOM, Playwright,
react-refresh (Next or terminal runtime), or diff-only lint unless actual usage
justifies adoption. Vitest recommended is scoped to tests.

New exceptions require reason, scope, owner and review date or tracking issue.
