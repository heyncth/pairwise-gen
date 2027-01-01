# User Stories

## Story index

| ID | Title | Maps to |
|----|-------|---------|
| US-001 | Generate minimal pairwise suite from YAML | REQ-001, REQ-002, REQ-007 |
| US-002 | Export suite in reusable formats | REQ-006, REQ-007 |
| US-003 | Enforce exclusion and implication constraints | REQ-001, REQ-003 |
| US-004 | Trust coverage certificate and stats | REQ-004, REQ-006 |
| US-005 | Verify a truncated suite in CI | REQ-008 |
| US-006 | Use pairgen as a library in a test runner | REQ-005 |
| US-007 | Inspect reduction stats without cases | REQ-009 |
| US-008 | Get clear errors for invalid input | REQ-001, REQ-007 |
| US-009 | Generate 3-way combinatorial coverage | REQ-002, REQ-007 |
| US-010 | Get deterministic, offline, fast output | REQ-010, REQ-011 |

## Stories

### US-001 — Generate minimal pairwise suite from YAML
**Maps to:** REQ-001, REQ-002, REQ-007
**As a** QA engineer **I want** to run `pairgen generate matrix.yaml` and receive a compact pairwise suite **so that** I can review a coverage-reduced matrix immediately.

**Acceptance criteria:**
- [ ] Given a valid YAML matrix of 3×3×3×2 values with no constraints, when I run `pairgen generate matrix.yaml`, then exit code is 0 and stdout contains a table with all unique pairs of any two parameters covered.
- [ ] Given the same matrix, when generation completes, then the case count is at most 12 (PRD acceptance target) and the coverage certificate reports `verified: true`.
- [ ] Given columns declared in order `OS, Browser, Plan, Currency`, when output is produced, then columns appear in that declaration order.

### US-002 — Export suite in reusable formats
**Maps to:** REQ-006, REQ-007
**As an** SDET **I want** `--format csv|markdown|json|table` and `--out` **so that** I can paste Markdown into a PR or load cases in a script.

**Acceptance criteria:**
- [ ] Given `--format csv --out cases.csv`, when the command succeeds, then the file has a header of parameter names and one row per case.
- [ ] Given `--include-id --format csv`, when output is produced, then the first column is a sequential `id` starting at 1.
- [ ] Given `--format markdown`, when output is produced, then output is a GFM table followed by a one-line coverage summary.
- [ ] Given `--format json --no-cert`, when output is produced, then JSON omits the certificate section.
- [ ] CSV fields containing commas, quotes, or newlines are quoted per RFC 4180 and Markdown `|` is escaped.

### US-003 — Enforce exclusion and implication constraints
**Maps to:** REQ-001, REQ-003
**As a** config matrix tester **I want** to exclude impossible combinations and express `if/then` requirements **so that** generated cases are legal.

**Acceptance criteria:**
- [ ] Given `exclude: { OS: Linux, Browser: Safari }`, when generation runs, then no row contains both values.
- [ ] Given `exclude: { Browser: [IE, Safari] }`, when generation runs, then no row contains Browser IE or Safari for that rule's other key (rule matches when value is in the list).
- [ ] Given `require: { if: { Plan: Free }, then: { Currency: USD } }`, when generation runs, then every row with `Plan=Free` has `Currency=USD`.
- [ ] Given constraints that make some tuples non-extendable, when verified, then `verified: true`, `totalValidTuples` excludes non-extendable tuples, and `excludedTuples` equals their count.

### US-004 — Trust coverage certificate and stats
**Maps to:** REQ-004, REQ-006
**As a** reviewer **I want** an independent certificate and reduction stats **so that** I can confirm the suite really covers all valid pairs.

**Acceptance criteria:**
- [ ] Given JSON output, when generation succeeds, then `stats` includes `cartesianProduct`, `generatedCases`, `reductionPercent`, `totalValidTuples`, `coveredTuples`, `coveragePercent`, `excludedTuples`.
- [ ] Given generation succeeds, then `certificate.verified` is true only when `uncoveredTuples` is empty and `invalidCases` is empty.
- [ ] `cartesianProduct` equals the product of all domain sizes; `reductionPercent = round((1 - generatedCases / cartesianProduct) * 100, 2)`.

### US-005 — Verify a truncated suite in CI
**Maps to:** REQ-008
**As a** CI maintainer **I want** `pairgen verify matrix.yaml --cases suite.csv` to fail when coverage is incomplete **so that** truncated suites cannot pass CI.

**Acceptance criteria:**
- [ ] Given a full valid suite, when verified, then exit code is 0 and the report shows 100% coverage.
- [ ] Given a suite with rows removed so a valid pair is missing, when verified, then exit code is 1 and every uncovered tuple is listed with its parameter names and values.
- [ ] Given a suite containing a constraint-violating row or an unknown value, when verified, then exit code is 1 and the invalid row index and reason are listed.
- [ ] Given JSON cases or CSV cases, both formats are accepted; malformed files exit 2.

### US-006 — Use pairgen as a library in a test runner
**Maps to:** REQ-005
**As a** developer **I want** to import `generatePairwise` and `verifyCoverage` **so that** I can build test cases inside Vitest/Jest/Playwright.

**Acceptance criteria:**
- [ ] Given `import { generatePairwise } from "pairwise-gen"`, when called with a JS object matrix, then it returns cases, stats, and certificate.
- [ ] Given `verifyCoverage(input, cases)`, when cases are incomplete, then the returned certificate has `verified: false` and lists uncovered tuples.
- [ ] Built package can be imported from both ESM and CJS consumers and ships `.d.ts` types.

### US-007 — Inspect reduction stats without cases
**Maps to:** REQ-009
**As a** user **I want** `pairgen stats matrix.yaml` **so that** I can see Cartesian size versus generated suite size before exporting cases.

**Acceptance criteria:**
- [ ] Given a valid matrix, when running `pairgen stats`, then exit code is 0 and stdout lists Cartesian size, generated case count, reduction percent, total valid tuples, excluded tuples, and coverage percent.
- [ ] Given invalid input, when running `pairgen stats`, then exit code is 2 with an error on stderr.

### US-008 — Get clear errors for invalid input
**Maps to:** REQ-001, REQ-007
**As a** user **I want** invalid schemas rejected with exit code 2 **so that** typos in constraints fail fast.

**Acceptance criteria:**
- [ ] Unknown parameter or value in a constraint, empty value list, duplicate values, `strength > parameterCount`, fewer parameters than `strength`, or unknown keys exit 2 with a descriptive message on stderr.
- [ ] Missing input file or unwritable `--out` path exits 2 with an I/O error on stderr.
- [ ] No partial or generated output is written to stdout on schema error.

### US-009 — Generate 3-way combinatorial coverage
**Maps to:** REQ-002, REQ-007
**As a** tester **I want** `--strength 3` or `strength: 3` **so that** I can cover all valid 3-tuples.

**Acceptance criteria:**
- [ ] CLI `--strength 3` overrides input `strength`.
- [ ] Given a matrix with at least 3 parameters and strength 3, when generated, then every valid 3-tuple appears in at least one case and verification passes.
- [ ] Given strength greater than parameter count, when validated, then exit code is 2.

### US-010 — Get deterministic, offline, fast output
**Maps to:** REQ-010, REQ-011
**As a** CI maintainer **I want** byte-identical output and sub-100 ms runtime **so that** snapshots are stable and CI stays fast.

**Acceptance criteria:**
- [ ] Running `pairgen generate` twice on the same input produces byte-identical output.
- [ ] No network calls are made; only runtime dependency is `yaml`.
- [ ] A 10-parameter × 6-value matrix at `t = 2` generates and verifies in under 100 ms on standard hardware.
