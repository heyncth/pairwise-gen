# PRD — pairgen (Pairwise Test Case Generator)

## Problem
QA teams and developers test multi-parameter configurations (OS × Browser × Plan × Currency) by hand-picking combinations or running the full Cartesian product. Hand-picked sets miss interactions, and Cartesian sets explode. Existing tools rarely prove coverage or export cleanly into test runners. `pairgen` produces a minimal deterministic suite with a machine-verifiable coverage certificate and direct CSV/JSON/Markdown/table export.

## Goals
- Generate a minimal deterministic suite with 100% coverage of all valid `t`-tuples (default `t = 2`).
- Support `exclude` and `require` (if/then) constraints without breaking coverage of remaining valid pairs.
- Prove coverage through an independent verifier that emits a coverage certificate and reduction stats.
- Export the suite as table, Markdown, CSV, or JSON, and verify an existing suite from the CLI as a CI gate.
- Run offline with zero network calls and a single runtime dependency (`yaml`).

## Non-Goals
- Executing generated test cases against a target application.
- Server-side persistence, accounts, or integrations with Jira/TestRail.
- Arbitrary nested boolean constraint scripting (AND/OR/NOT expression trees) in v1.0.
- A web UI, randomized/multi-seed optimization, or test-runner snippet formatters in v1.0.

## Users & Context
- **QA engineers / test leads:** need compact cross-device/browser matrices exported as CSV or Markdown for manual and automated QA passes.
- **SDETs / developers:** need deterministic output for Playwright, Vitest, Jest, or pytest parameterization, run from CLI or imported as a library.
- **API / config matrix testers:** need to cover feature-flag, query-parameter, or build-matrix combinations with constraint support.
- Users work offline in a terminal or CI job. All users are technical; CLI and TypeScript library are the only interfaces.

## Requirements

| ID | Requirement | Priority (P0/P1/P2) | Risk (high/med/low) |
|----|-------------|----------------------|----------------------|
| REQ-001 | Accept a matrix input (YAML file, JSON file, or JS object) with `name`, optional `strength` (default 2), `parameters`, and optional `constraints`. Validate the schema strictly: reject empty parameter/value lists, duplicate values, non-string/empty values, unknown parameters or values in constraints, strength < 2 or greater than the parameter count, and unknown keys. Every validation failure yields a descriptive error and CLI exit code 2. | P0 | high |
| REQ-002 | Generate a minimal deterministic suite with IPOG: sort parameters by domain size (tie-break input order), seed from the first `t` parameters, apply horizontal then vertical growth to cover every valid `t`-tuple. Output column order follows input declaration order. Repeated runs on equal input produce byte-identical output. | P0 | high |
| REQ-003 | Evaluate constraints: `exclude` matches when every key's parameter value matches (array value = any of the listed values); `require` is an implication `if` ⇒ `then`. Constraint-violating rows are never generated. A `t`-tuple is valid iff it extends to at least one constraint-valid full row. | P0 | high |
| REQ-004 | Provide an independent verifier (never trusting generator counters) that enumerates valid `t`-tuples and computes the coverage certificate `{verified, uncoveredTuples, invalidCases}` and stats `{cartesianProduct, generatedCases, reductionPercent, totalValidTuples, coveredTuples, coveragePercent, excludedTuples}`. `verified` is true only when no valid tuple is uncovered and no case is invalid. `excludedTuples` counts `t`-tuples that extend to no valid full row. | P0 | high |
| REQ-005 | Expose library API `generatePairwise(input: MatrixInput): GenerationResult` and `verifyCoverage(input: MatrixInput, cases): CoverageCertificate`, plus exported TypeScript types. | P0 | med |
| REQ-006 | Provide deterministic formatters: plain `table`, GitHub-Flavored `markdown` (table + compact coverage summary line), `csv` (RFC 4180 header = parameter names, optional first `id` column with `--include-id`), and `json` (`GenerationResult`, certificate omitted with `--no-cert`). | P0 | med |
| REQ-007 | CLI `pairgen generate <matrix> [--format table\|markdown\|csv\|json] [-f] [--strength <n>] [-t] [--out <path>] [-o] [--include-id] [--no-cert]`. Defaults: format `table`, strength from input (default 2), output stdout. Exit 0 on success, 2 on invalid schema/usage/I-O error with a message on stderr. | P0 | med |
| REQ-008 | CLI `pairgen verify <matrix> --cases <file.csv\|file.json>` checks an existing suite: exit 0 when 100% valid `t`-tuple coverage and no invalid rows; exit 1 with the exact uncovered tuples and invalid rows listed when coverage is missing or rows violate constraints/domains; exit 2 on invalid matrix, malformed cases file, or I/O error. | P0 | med |
| REQ-009 | CLI `pairgen stats <matrix>` prints reduction statistics (Cartesian size, generated case count, reduction percent, total valid tuples, excluded tuples, coverage percent) without emitting cases. Exit 0 on success, 2 on invalid input. | P1 | low |
| REQ-010 | Non-functional guarantees: no unseeded randomness; offline with no telemetry; typical matrix up to 10 parameters × 6 values at `t = 2` generates and verifies in under 100 ms on standard hardware. | P0 | med |
| REQ-011 | Package `pairwise-gen` builds dual ESM+CJS with type declarations, exposes the `pairgen` binary, uses strict TypeScript, and passes test/lint/typecheck gates. | P1 | low |
| REQ-012 | Deferred to v1.1: test-runner snippet formatters (Vitest/Jest `test.each`, Playwright, pytest), nested AND/OR/NOT constraint trees, seeded randomized restarts, client-side web UI. [deferred: v1.1 — not needed for the core library + CLI release] | P2 | low |

## Core Flows
- **Generate:** user writes a YAML/JSON matrix, runs `pairgen generate`. Input is parsed and validated, constraints compiled, IPOG generates cases, the independent verifier certifies coverage, and the selected formatter writes stdout or `--out` file. Any schema violation stops before generation with exit 2.
- **Generate with constraints:** rows matching any `exclude` rule or violating a `require` implication are never emitted; only tuples extendable to a valid row count toward coverage; stats report excluded tuples.
- **Verify existing suite (CI gate):** `pairgen verify matrix.yaml --cases cases.csv` reads the cases, checks row validity, computes uncovered valid tuples, prints the report, and exits 0/1/2.
- **Library use:** a test file imports `generatePairwise` to build cases at test-collection time and `verifyCoverage` to assert certification.

## Constraints
- TypeScript / Node.js ≥ 20, npm, strict TypeScript, tsup dual ESM+CJS build, Vitest tests, `yaml` as the only runtime dependency.
- No database, no HTTP API, no authentication.
- Deterministic byte-identical output; offline only.

## Out of Scope
- Test execution, persistence, accounts, third-party test-management integrations.
- Arbitrary boolean constraint trees, randomized restarts, snippet formatters, web UI (all deferred to v1.1).
- Publishing to npm is not part of this foundation (name `pairwise-gen` reserved by choice, binary `pairgen`).
