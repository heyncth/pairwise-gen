# Tech Stack

## Overview
`pairgen` is a pure TypeScript library + CLI published as npm package `pairwise-gen` with binary `pairgen`. It runs on Node.js ≥ 20, ships dual ESM + CommonJS builds with type declarations, and has no server, database, or network I/O. A single runtime dependency (`yaml`) parses YAML input; JSON and JS-object inputs use built-ins. All logic is synchronous and deterministic.

```text
YAML/JSON file ──yaml/JSON.parse──┐
JS object ────────────────────────┼─► validate ─► IPOG generator ─► verifier ─► formatters ─► stdout/file
CLI flags (node:util parseArgs) ──┘                  ▲                              (library exports too)
```

## Choices

| Area | Choice | Rationale | Rejected alternatives |
|------|--------|-----------|-----------------------|
| Language / runtime | TypeScript 5.x, strict mode; Node.js ≥ 20 | Confirmed by user. Direct import into Vitest/Jest/Playwright; no native bindings. | Rust core + CLI/WASM (single binary, slower iteration for JS test integration) |
| Package / binary | npm package `pairwise-gen`, bin `pairgen` | Confirmed choice after registry check: `pairgen` is taken on npm by an unrelated NGS simulator. | `pairgen` (taken), scoped `@scope/pairgen` (needs scope), `pairgen-cli` |
| Framework | None | CLI + library only; no web or server framework needed. | Nest/Express (unneeded), oclif/commander |
| Database | None | Stateless input/output; no persistence in scope. | — |
| Auth | None | Local offline tool; no accounts or network. | — |
| Hosting | npm registry (publishing deferred) | Distribution target for `npx` and installs; no remote exists yet. | GitHub Packages, standalone binaries |
| Build | tsup (dual ESM+CJS + `.d.ts`) | Confirmed tooling. One config, `src/index.ts` + `src/cli/index.ts` entries. | tsc dual build (more config), esbuild scripts, Rollup |
| Test runner | Vitest | Confirmed tooling. Fast TS tests, CLI integration via child_process. | Jest + ts-jest, node:test |
| Runtime dependency | `yaml` only | Confirmed. Required for YAML input; JSON/JS-object inputs use built-ins. | js-yaml, no YAML support, hand-written parser |
| CLI arg parsing | Node built-in `util.parseArgs` | Zero extra dependency; covers flags/aliases needed here. | commander, yargs |
| Lint | ESLint 10 flat config + typescript-eslint | Needed for the confirmed pre-commit `lint` gate. [ASSUMPTION: linter choice not explicitly locked; easy to swap] | oxlint, no lint step (rejected: pre-commit expects lint) |
| Validation gate | git hook `.githooks/pre-commit` (`core.hooksPath .githooks`) | Confirmed: hook only until a remote exists. Runs `validate_ids.py` + tests/lint/typecheck when `package.json` exists. | GitHub Actions workflow (deferred until remote), husky (extra dep) |

## Decision references
- Stack and tooling: DECISIONS_LOG D-001, D-006.
- Package name: D-005.
- Constraint grammar and valid-tuple semantics: D-002, D-003.
- Formats and deferred v1.1 scope: D-004, D-007.

## Version constraints
- Node.js `>=20` (`engines` field); ESM + CJS dual output via tsup.
- TypeScript `strict: true`; no `any` in public API.
- `yaml` is the only dependency in `dependencies`; everything else is `devDependencies`.
