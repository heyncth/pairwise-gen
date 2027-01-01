# Testing Plan

## Strategy
- **Unit tests (Vitest):** constraint engine, validation, IPOG generator, independent verifier, stats math, formatters — all pure modules, no I/O.
- **CLI integration tests (Vitest + `child_process`):** run built `dist/cli/index.js` (built once in `beforeAll` or via npm script) against temp fixture files; assert stdout, stderr, exit codes, output files.
- **Property/regression tests:** fixed fixtures for 3×3×3×2 (no constraints and with constraints) and a 10×6 performance matrix; brute-force oracle in tests independently enumerates tuples/valid rows to cross-check generator + verifier.
- **Hard gate:** `.githooks/pre-commit` runs `python ./scripts/validate_ids.py`, then `npm test`, `npm run lint`, `npm run typecheck` when `package.json` exists.

## Critical coverage

### Constraint engine — exclude + require
**Linked:** REQ-001, REQ-003
**Cases:**
- `exclude` single key/value: row matches iff value equals; other values unaffected.
- `exclude` value array: row matches iff row value is any listed value.
- `exclude` multiple keys: AND across keys (partial match is not excluded).
- Multiple `exclude` rules: any rule matching invalidates row.
- `require` implication: `if` matched + `then` matched → valid; `if` matched + `then` not matched → invalid; `if` not matched → valid regardless of `then`.
- `require` with array in `if` or `then`; multi-key `if`/`then` (AND semantics).
- Extendability: partial tuple with no legal completion returns not extendable; with one legal completion returns extendable; multiple legal completions deterministically return the first.
- Validation failures: unknown param/value in `exclude`/`require`, empty rule object, unknown rule key, non-string value, empty value array.
**Layer:** unit
**Command:** `npm test -- constraints`

### Input validation
**Linked:** REQ-001
**Cases:**
- Reject: fewer than `strength` parameters, `strength > parameterCount`, `strength` < 2 or non-integer, empty `parameters`, empty domain, duplicate values in a domain, non-string/empty value, empty parameter name, unknown top-level key, malformed constraint keys.
- Accept: omitted `strength` (defaults 2), omitted `name` (default `"matrix"`), omitted `constraints`, JSON/YAML/JS-object input equivalence.
- Error carries field name and message; CLI maps it to exit 2 with `pairgen: error:` on stderr and empty stdout.
**Layer:** unit + CLI integration
**Command:** `npm test -- validate`

### IPOG generator + verifier correctness
**Linked:** REQ-002, REQ-003, REQ-004
**Cases:**
- 3×3×3×2 unconstrained: 100% pairwise coverage, `verified: true`, `generatedCases <= 12`, reduction percent formula matches.
- 3×3×3×2 with `exclude: {OS: Linux, Browser: Safari}` and `{OS: Windows, Browser: Safari}`: no emitted row violates constraints; all remaining valid pairs covered; `excludedTuples` matches brute-force count; `verified: true`.
- `require: {if: {Plan: Free}, then: {Currency: USD}}`: no Free/non-USD row; all valid pairs covered.
- 3-way (`strength: 3`) on a 4×3×3×2 matrix: every valid 3-tuple covered; verifier confirms independently.
- Constraint pattern eliminating every full row: empty cases, `totalValidTuples: 0`, `excludedTuples` equals all enumerated tuples, `verified: true`, `coveragePercent: 100`.
- Generator property check against brute-force oracle: every emitted row is complete, in-domain, constraint-valid, and the coverage set equals the oracle's valid tuple set.
- Independence check: verifier on a hand-built truncated suite reports exact uncovered tuples; verifier does not accept a generator-supplied count (interface takes cases only).
- Output column order equals declaration order even though generation sorts by domain size.
**Layer:** unit
**Command:** `npm test -- generator verifier`

### Formatters
**Linked:** REQ-006
**Cases:**
- CSV: header order = declaration order; RFC 4180 quoting for comma, quote, newline values; `--include-id` adds `id` first column `1..n`; no BOM; `\n` endings.
- Markdown: GFM header/separator/rows; `|` escaped; summary line present with correct counts; `--include-id` column present.
- JSON: fixed key order, 2-space indent, cases include `id` and `values`; `--no-cert` removes `certificate` only; parses as valid JSON.
- Table: deterministic padded columns, header + separator, all rows.
- Same result formatted twice yields identical strings.
**Layer:** unit
**Command:** `npm test -- formatters`

### CLI exit codes and flags
**Linked:** REQ-007, REQ-008, REQ-009
**Cases:**
- `generate` default format table, stdout only, exit 0.
- `-f csv -o <tmp>` writes file; stdout empty; exit 0.
- `-t 3` overrides YAML strength; invalid `--strength 1` or `abc` exits 2.
- `--format bogus`, unknown flag, missing matrix path, unreadable file, invalid YAML syntax → exit 2 + stderr message; no file created.
- `verify` with complete CSV and JSON suites → exit 0; truncated suite → exit 1 with every uncovered tuple listed; constraint-violating row or unknown value → exit 1 with row index; malformed cases file/missing `--cases` → exit 2.
- `stats` prints required stats lines, exit 0; invalid input exit 2.
- Acceptance criteria from PRD §7 exercised end-to-end (including byte-identical repeated runs).
**Layer:** CLI integration
**Command:** `npm test -- cli`

### Determinism and performance
**Linked:** REQ-010
**Cases:**
- `pairgen generate` executed twice on the same YAML produces byte-identical stdout (JSON, CSV, Markdown, table).
- No network modules imported by built CLI/lib (test asserts package dependencies only `yaml`; no http/https usage in source).
- 10 parameters × 6 values, `t = 2`: generation + verification measured under 100 ms (warm-up run first; measured in-process with `performance.now()`). [ASSUMPTION: threshold applies to in-process generate+verify, excluding process startup]
- ESM and CJS built entry points both export `generatePairwise`/`verifyCoverage` and load without error.
**Layer:** unit + build smoke
**Command:** `npm test -- determinism`

## Out of scope for tests
- Real browser UI (none exists), arbitrary nested boolean constraint trees, randomized restarts, snippet formatters — deferred to v1.1.
- Third-party test-runner integration (Playwright/Vitest/Jest actual execution) — library only returns data; integration is consumer-side.
- Publishing/packaging to npm registry.
