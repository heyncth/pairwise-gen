# Implementation Plan

## Legend
- `[ ]` todo · `[x]` done + verify passed · `[~]` reframed (approach changed — note why below the task) · `[-]` skipped (note why)
- `depends on:` blocking tasks · `REQ:` requirement refs · `Acceptance:` checkable outcomes · `verify:` `auto:` / `runtime:` / `manual:`
- `[~]` and `[-]` are reported to the user, never applied silently.
- Runtime verify commands assume a fresh `npm run build`; run `npm run build` once before runtime checks.
- Built CLI entry: `node dist/cli/index.js` (bin name `pairgen` after install).

## Group A — Tracer bullet (one path end-to-end)

- [ ] **Bootstrap package and tooling** — REQ-011, REQ-010
  - steps: 1) create `package.json` (`name: pairwise-gen`, `type: module`, `engines.node >= 20`, `bin: { pairgen: "dist/cli/index.js" }`, `exports` for ESM import + CJS require + types, scripts `build` (tsup), `test` (`vitest run`), `lint` (`eslint .`), `typecheck` (`tsc --noEmit`), dependency `yaml`, devDeps typescript/tsup/vitest/eslint/typescript-eslint); 2) add `tsconfig.json` strict, `tsup.config.ts` entries `src/index.ts` + `src/cli/index.ts` dual format + dts + shebang for CLI; 3) add eslint flat config and `.gitignore` (`node_modules/`, `dist/`, `coverage/`); 4) create placeholder `src/index.ts`, `src/cli/index.ts` with shebang `#!/usr/bin/env node`, and one passing smoke test; 5) confirm `.githooks/pre-commit` runs validator + gates.
  - Acceptance: `npm install` succeeds; build, typecheck, lint, test pass on skeleton; `node dist/cli/index.js` runs without module errors; `git config core.hooksPath` is `.githooks`; `python ./scripts/validate_ids.py` passes.
  - verify: auto: `npm run build && npm run typecheck && npm run lint && npm test && python ./scripts/validate_ids.py`

- [ ] **Tracer bullet: YAML matrix → pairwise table on stdout** — REQ-001, REQ-002, REQ-006, REQ-007
  - steps: 1) define minimal types in `src/core/model.ts`; 2) load YAML in `src/cli/load.ts`; 3) implement minimal 2-parameter IPOG seed path in `src/core/generator.ts` (for 2 parameters, emit Cartesian rows in value order); 4) implement plain table formatter; 5) wire `pairgen generate <matrix>` with default format `table` to stdout; exit 2 on unreadable/invalid YAML.
  - Acceptance: a 2×2 YAML matrix produces a table with header `P1 P2` and all 4 rows; columns follow declaration order; second run gives identical output; missing file exits 2 with stderr message and empty stdout.
  - verify: runtime: `npm run build; node dist/cli/index.js generate <tmp-2x2.yaml>` prints 4 rows and exits 0; `node dist/cli/index.js generate missing.yaml` exits 2

## Group B — Core engine

- [ ] **Strict input validation and error model** — REQ-001, REQ-007
  - steps: 1) `MatrixValidationError` with `field`; 2) validate every rule in TDD § Input model (parameters/domains/duplicates/strength/unknown keys/constraint references); 3) normalize strength default and CLI override; 4) CLI catches validation errors → `pairgen: error: <message>` on stderr, exit 2, stdout empty; 5) load JSON files as well as YAML.
  - Acceptance: every invalid case in TESTING.md § Input validation fails with a message naming the field and library throws `MatrixValidationError`; valid YAML, JSON, and JS-object inputs produce equal normalized matrices; no output written on error.
  - verify: auto: `npm test -- validate`

- [ ] **Constraint engine: exclude and require** — REQ-003, REQ-001
  - steps: 1) compile validated rules in `src/core/constraints.ts`; 2) implement `isValidRow(values)` for `exclude` (AND across keys, array = OR values) and `require` (if ⇒ then); 3) implement deterministic `isExtendable(partial)` backtracking in declaration/domain order; 4) unit tests for all TESTING.md constraint cases.
  - Acceptance: all constraint evaluation and extendability tests pass; `isExtendable` returns false when no completion is valid and true with a specific first valid completion otherwise; rules with unknown references never reach evaluation (validation rejects first).
  - verify: auto: `npm test -- constraints`

- [ ] **General constraint-aware IPOG generator** — REQ-002, REQ-003
  - steps: 1) process parameters stable-sorted by domain size descending (tie declaration order); 2) seed first `t` processing-order parameters, filter to extendable rows; 3) horizontal growth choosing max newly covered valid tuples per parameter with declaration-order tie-break; 4) vertical growth over uncovered valid tuples in deterministic enumeration order, filling remaining cells greedily; 5) emit rows in declaration column order; 6) unit tests with brute-force oracle and acceptance fixtures (3×3×3×2 unconstrained ≤ 12 cases; constrained excludes; require; all-rows-excluded edge).
  - Acceptance: 3×3×3×2 unconstrained reaches 100% pairwise coverage, verified true, ≤ 12 cases; constrained fixtures emit zero violating rows and cover all valid pairs; oracle property test passes; all-rows-excluded yields empty cases with `totalValidTuples: 0`; every emitted row is complete and in-domain.
  - verify: auto: `npm test -- generator`

- [ ] **Strength ≥ 3, determinism, performance** — REQ-002, REQ-010
  - steps: 1) confirm generator works for arbitrary `t ≥ 2` (3-way fixture); 2) write repeated-run byte-identical tests across all formats; 3) add 10×6 benchmark test (<100 ms for generate+verify, warm-up first); 4) add no-network/dependency check.
  - Acceptance: 3-way fixture covers every valid 3-tuple (verified by independent brute-force enumeration); repeated runs byte-identical; 10×6 `t=2` generate+verify under 100 ms in-process; runtime dependency list is only `yaml`; source imports no http/https/net modules.
  - verify: auto: `npm test -- determinism`

## Group C — Verifier and library API

- [ ] **Independent verifier, stats, and certificate** — REQ-004
  - steps: 1) implement tuple enumeration in `src/core/verifier.ts` (declaration-order parameter subsets, domain-order values); 2) classify valid vs excluded via extendability; 3) map valid rows/cases to covered tuples; build `uncoveredTuples` and `invalidCases`; 4) implement stats math per TDD (rounding to 2 decimals, zero-valid-tuples edge); 5) wire generation result to call verifier.
  - Acceptance: verifier on truncated suites reports the exact uncovered tuples; invalid rows (missing param, unknown value, constraint violation) appear in `invalidCases` and cover nothing; `excludedTuples` matches brute-force; stats formulas match TESTING.md; `verified` true iff both lists empty; certificate in generation is `verified: true` for all valid fixtures.
  - verify: auto: `npm test -- verifier`

- [ ] **Public library API and dual ESM+CJS build** — REQ-005, REQ-011
  - steps: 1) export `generatePairwise`, `verifyCoverage`, types, `MatrixValidationError` from `src/index.ts`; 2) accept `Array<{id?, values}>` and plain parameter-map cases in `verifyCoverage`; 3) ensure no mutation of inputs; 4) build smoke tests importing `dist/index.js` via ESM `import` and CJS `require`; verify `.d.ts` emitted.
  - Acceptance: ESM and CJS smoke tests call both functions successfully; TypeScript consumer typecheck passes using emitted declarations; `verifyCoverage` returns certificate for incomplete and complete suites; invalid `MatrixInput` throws `MatrixValidationError`.
  - verify: auto: `npm test -- api`

## Group D — Formatters and CLI commands

- [ ] **CSV and Markdown formatters** — REQ-006, REQ-007
  - steps: 1) implement `src/core/formatters/csv.ts` (RFC 4180 quoting, optional leading `id` column, declaration column order, `\n` endings); 2) implement `src/core/formatters/markdown.ts` (GFM table, escaping, optional `id`, summary line with covered/total/percent/cases/Cartesian/reduction/excluded); 3) unit tests for escaping, ids, determinism.
  - Acceptance: CSV output with comma/quote/newline values parses back to the original values per RFC 4180; `--include-id` adds `id` 1..n first column; Markdown escapes `|` and ends with the compact summary line; header order = declaration order.
  - verify: auto: `npm test -- formatters`

- [ ] **JSON formatter, `--out`, and `--no-cert`** — REQ-006, REQ-007
  - steps: 1) implement `src/core/formatters/json.ts` with fixed key order, 2-space indent, trailing newline, `cases` entries `{id, values}`; 2) omit `certificate` key when `--no-cert`; 3) implement `--out|-o` atomic file write and stdout default; 4) table formatter polish if still placeholder from tracer; 5) tests for file output and I/O errors.
  - Acceptance: JSON parses and matches GenerationResult shape; `--no-cert` removes only `certificate`; `-o file` writes file with empty stdout; unwritable path exits 2 with stderr message and no partial file; table output deterministic.
  - verify: auto: `npm test -- cli-json`

- [ ] **CLI verify command** — REQ-008
  - steps: 1) parse `--cases` CSV (header must include every parameter, extra columns ignored, RFC 4180 parsing) and JSON shapes from TDD § Verify; 2) validate rows → `invalidCases`; 3) run verifier over valid rows; 4) print plain-text report with counts, uncovered tuple list, invalid row list; 5) exit 0/1/2 rules; malformed cases file exit 2.
  - Acceptance: complete CSV and JSON suites exit 0; truncated suite exits 1 and lists every uncovered tuple; constraint-violating row or unknown value exits 1 with 0-based row index and reason; malformed JSON/CSV, missing `--cases`, missing file exit 2 with stderr; empty valid-header CSV exits 1.
  - verify: runtime: with built CLI, `node dist/cli/index.js verify <fixture.yaml> --cases <full.csv>` exits 0; same with `<truncated.csv>` exits 1 and prints uncovered pairs; `--cases <bad.json>` exits 2

- [ ] **CLI stats command** — REQ-009
  - steps: 1) implement `pairgen stats <matrix> [--strength n]`; 2) run validate + generate + verify internally; 3) print Cartesian size, generated cases, reduction percent, total valid tuples, excluded tuples, coverage percent; exit 2 on invalid input.
  - Acceptance: stats output contains all six values matching JSON stats for the same input; `--strength` respected; invalid input exits 2; no cases printed.
  - verify: runtime: `node dist/cli/index.js stats <fixture.yaml>` exits 0 and prints the six stat lines matching the JSON stats output

- [ ] **CLI flag surface and error handling hardening** — REQ-007, REQ-001
  - steps: 1) ensure flags/aliases per TDD `--format|-f`, `--strength|-t`, `--out|-o`, `--include-id`, `--no-cert`; 2) `--strength` validation (positive integer ≥2, ≤ params); 3) unknown flag, missing argument, unknown command, missing matrix path → usage/validation error exit 2; 4) `--include-id` applies to csv/markdown only; `--no-cert` to json only; top-level error catch per TDD error strategy.
  - Acceptance: flag/alias matrix works for each format; invalid flag values exit 2 with descriptive stderr and empty stdout; no stack trace unless `DEBUG` set; `pairgen` with no args and `pairgen --help` both print usage; help exits 0. [ASSUMPTION: `--help` prints usage and exits 0]
  - verify: auto: `npm test -- cli-flags`

## Group E — Acceptance regression

- [ ] **Acceptance regression suite and final gate** — REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007, REQ-008, REQ-009, REQ-010, REQ-011
  - steps: 1) add end-to-end tests for all PRD §7 acceptance criteria (≤ 12 cases 100% coverage; constraint acceptance; truncated CSV verify exit 1 plus uncovered list; twice-run byte-identical output; invalid constraint exit 2; empty lists / strength > params exit 2); 2) add fixtures under `tests/fixtures/`; 3) run full gate.
  - Acceptance: all acceptance tests pass; `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`, and `python ./scripts/validate_ids.py` are clean.
  - verify: auto: `npm run build && npm run typecheck && npm run lint && npm test && python ./scripts/validate_ids.py`

## Rules for the coding agent
1. Never mark [x] without a passing verify.
2. `[~]` (reframed) and `[-]` (skipped) need a written reason and a user report — never applied silently.
3. A task change that alters behavior → update affected docs first (see AGENTS.md living-docs law).
4. Runtime verify uses `node dist/cli/index.js` after `npm run build`; rebuild before runtime checks.
