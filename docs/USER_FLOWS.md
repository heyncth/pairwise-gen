# User Flows

## FLOW-001 — Generate pairwise suite
**Trigger:** User runs `pairgen generate matrix.yaml [flags]`.
**Scope:** main generate flow

**Steps:**
1. CLI reads the file argument; missing file or unreadable path exits 2 with stderr message.
2. Input loader parses YAML/JSON into a `MatrixInput` and validates schema and constraints; violation exits 2.
3. `--strength` flag, if present, overrides input strength; validation reruns.
4. Generator runs deterministic IPOG and returns cases in declaration column order.
5. Independent verifier enumerates valid `t`-tuples and attaches stats + certificate.
6. Selected formatter renders output; stdout or `--out` file is written with `\n` line endings.
7. Exit 0.

**Error / edge paths:**
- Invalid schema/constraint/strength → stderr `pairgen: error: ...`, exit 2, stdout empty.
- Unwritable `--out` path → I/O error stderr, exit 2, no partial file.
- Constraints eliminate all full rows → empty case list, `totalValidTuples: 0`, exit 0.

**States:** none (single-shot command).

## FLOW-002 — Generate with constraints
**Trigger:** User runs `pairgen generate matrix.yaml` on a matrix containing `exclude`/`require` rules.
**Scope:** constraint-aware generation

**Steps:**
1. Validation checks every referenced parameter and value exists; unknown reference exits 2.
2. Constraint engine compiles rules into row-validity and partial-assignment extendability checks.
3. IPOG only selects partial rows that can extend to a valid full row and counts coverage only over valid `t`-tuples.
4. Verifier counts valid extendable tuples as covered and non-extendable tuples as `excludedTuples`.
5. Output never contains a constraint-violating row; stats show reduced tuple totals.

**Error / edge paths:**
- A rule references unknown parameter/value → exit 2 naming the field.
- An empty constraint rule (`{}` for exclude/if/then) → exit 2.

**States:** none.

## FLOW-003 — Verify existing suite (CI gate)
**Trigger:** User runs `pairgen verify matrix.yaml --cases cases.csv` (or `.json`).
**Scope:** verification flow

**Steps:**
1. Matrix loads and validates as in FLOW-001 (exit 2 on failure).
2. Cases file is parsed by extension: CSV with header matching parameter names, or JSON (`GenerationResult`, array of `{id?, values}` or array of plain parameter maps). Malformed structure exits 2.
3. Each row is checked: all parameters present, every value in domain, all constraints satisfied. Invalid rows are collected, not counted toward coverage.
4. Independent verifier enumerates all valid `t`-tuples and computes which appear in valid rows.
5. Report prints coverage counts, uncovered tuple list, invalid row list.
6. Exit 0 if uncovered list is empty and invalid list is empty; else exit 1.

**Error / edge paths:**
- Missing `--cases` flag or unreadable cases file → exit 2.
- Empty cases file with valid header → exit 1 with all valid tuples uncovered.
- Duplicate valid rows are harmless and counted once for coverage.

**States:** none.

## FLOW-004 — Print reduction stats
**Trigger:** User runs `pairgen stats matrix.yaml [--strength n]`.
**Scope:** stats-only flow

**Steps:**
1. Matrix loads, validates, and applies strength override.
2. Generation + verification run internally (not printed).
3. Output prints Cartesian product, generated case count, reduction percent, total valid tuples, excluded tuples, coverage percent.
4. Exit 0; validation/I-O errors exit 2.

**Error / edge paths:** invalid input → exit 2. Output format flags are not accepted by `stats`.

**States:** none.

## FLOW-005 — Invalid input error path
**Trigger:** User supplies malformed YAML/JSON, schema violation, unknown constraint reference, bad strength, bad flags, or bad I/O path.
**Scope:** shared error handling for generate/verify/stats

**Steps:**
1. Loader/validator/argument parser detects the failure.
2. CLI writes one descriptive message to stderr prefixed `pairgen: error: `.
3. Stdout stays empty; no output file is created.
4. Process exits 2.

**Error / edge paths:** unexpected internal exception → same stderr pattern, exit 2 (no stack trace unless `DEBUG` env var is set). [ASSUMPTION: debug stack traces behind `DEBUG` env flag]

**States:** none.

## FLOW-006 — Library usage in a test runner
**Trigger:** Developer imports `pairwise-gen` from a Vitest/Jest/Playwright test file.
**Scope:** library API flow

**Steps:**
1. `generatePairwise(input)` validates the JS object; invalid input throws `MatrixValidationError`.
2. Returns `{name, strength, stats, cases, certificate}` synchronously and deterministically.
3. `verifyCoverage(input, cases)` returns `{verified, uncoveredTuples, invalidCases}` without mutating input.
4. Caller maps `cases[].values` into `test.each` / parameterized tests.

**Error / edge paths:** invalid input throws typed validation error with message naming the offending field.

**States:** none.
