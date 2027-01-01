# AGENTS.md — Working Agreement for Coding Agents

## Repo map
| Path | Role |
|---|---|
| `src/` | TypeScript source: `core/` engine + formatters, `cli/` entry, `index.ts` public API |
| `tests/` | Vitest unit, CLI integration, and acceptance tests; fixtures under `tests/fixtures/` |
| `docs/` | Living specs — read before changing behavior |
| `scripts/validate_ids.py` | Cross-document ID validator (hard gate) |
| `.githooks/pre-commit` | Local hard gate: validator + tests/lint/typecheck when `package.json` exists |

## Commands
- install: `npm install`
- build: `npm run build`
- test: `npm test`
- lint: `npm run lint`
- typecheck: `npm run typecheck`
- validate docs: `python ./scripts/validate_ids.py`

Stack: Node.js ≥ 20, TypeScript 5.x (strict), tsup (dual ESM+CJS + d.ts), Vitest, `yaml` (sole runtime dependency), ESLint + typescript-eslint. npm package `pairwise-gen`, binary `pairgen`.

## Read order
On session start: `docs/PRD.md` → `docs/TDD.md` → `docs/IMPLEMENTATION_PLAN.md`; other `docs/` files only when the task touches them (`docs/TESTING.md` for tests, `docs/DECISIONS_LOG.md` for locked rules). Never implement from memory of a doc — re-read the relevant section.

Before a task: restate what it must do + name its `verify:` command. Either unclear → ask, don't guess.

## Conventions
- Follow the structure and types in `src/core/model.ts`; public API types are exported from `src/index.ts`.
- Pure core modules (`src/core/**`) contain no Node I/O, no randomness, no `Date`; CLI layer (`src/cli/**`) owns argument parsing, file I/O, exit codes.
- Deterministic iteration only: arrays or `Map` insertion order; no `Object.keys` over dynamic data, no `localeCompare`, no `Math.random`.
- Errors: `MatrixValidationError` (with `field`) from validation; CLI converts errors to `pairgen: error: <message>` on stderr + exit 2, stdout empty.
- Tests: one behavior per test file matching TESTING.md sections; CLI integration tests run `node dist/cli/index.js`.
- Anti-patterns: never log or write output before validation passes; never hardcode output column order differently from input declaration order; never use regex matching for constraint values (equality only).

## Boundaries
- **Do without asking:** fixes inside an approved task, tests for existing behavior, behavior-preserving refactors (verify must stay green).
- **Ask first:** changes to the generator algorithm or verifier semantics, constraint grammar changes, public API contract changes, CLI flags/exit codes, new runtime dependencies, schema/format changes.

## Hard gate
- `python ./scripts/validate_ids.py` — docs integrity (runs every commit via `.githooks/pre-commit`).
- When `package.json` exists: `npm test`, `npm run lint`, `npm run typecheck` also run in the pre-commit hook.
- Enable hook in a fresh clone: `git config core.hooksPath .githooks`.
- No GitHub Actions workflow until a remote exists (decision D-007).
- A rule that keeps breaking here belongs in a test or hook, not in more text in this file.

## Living-docs law
If code changes behavior, data shape, API contract, or stack: identify affected `docs/` files → report and get user approval BEFORE editing → re-run `python ./scripts/validate_ids.py`. Change requests: `python ./scripts/validate_ids.py --impact <id>` lists affected docs.

## Task progress
- `[x]` in `docs/IMPLEMENTATION_PLAN.md` only after the task's `verify:` passes — never on a red build.
- `[~]` (reframed) and `[-]` (skipped) need a written reason and a user report.

## When stuck (debug & search)
1. Reproduce the error; read the full error + stack trace.
2. Check `docs/` for the intended behavior (TDD.md first for algorithm/CLI contracts).
3. Fix from first principles; run the failing verify.
4. Still stuck → search: official docs (Node, TypeScript, Vitest, tsup) → GitHub issues → Stack Overflow.
5. Still stuck → stop and report: exact error, what you tried, what you found.
Never guess a fix and commit it without a passing verify.
