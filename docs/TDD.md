# Technical Design — pairgen

## Architecture
```text
src/
├── index.ts                  # public exports: generatePairwise, verifyCoverage, types, MatrixValidationError
├── core/
│   ├── model.ts              # MatrixInput, ConstraintRule, TestCase, CoverageStats, CoverageCertificate, GenerationResult
│   ├── validate.ts           # strict MatrixInput validation → MatrixValidationError
│   ├── constraints.ts        # compile rules; isValidRow; isExtendable (partial assignment → valid full row)
│   ├── generator.ts          # deterministic IPOG (t-way, constraint-aware)
│   ├── verifier.ts           # independent valid-tuple enumeration → stats + certificate
│   └── formatters/
│       ├── table.ts          # fixed-width plain table
│       ├── markdown.ts       # GFM table + summary line
│       ├── csv.ts            # RFC 4180
│       └── json.ts           # GenerationResult (certificate optional)
└── cli/
    ├── index.ts              # argparse + dispatch (generate | verify | stats)
    ├── load.ts               # YAML/JSON file loading, case file parsing
    └── commands.ts           # generate/verify/stats handlers
tests/                        # Vitest unit + CLI integration + acceptance
scripts/validate_ids.py       # docs validator (hard gate)
```

Data flow is synchronous: load → validate → compile constraints → generate → verify → format → write.

## Data flow

### Generate
1. **Load** (`cli/load.ts` or JS object): `.yaml`/`.yml` → `YAML.parse`, `.json` → `JSON.parse`; unreadable/invalid syntax → exit 2.
2. **Validate** (`core/validate.ts`): strict schema check, strength normalized (CLI `--strength` overrides input), constraint references checked. Returns normalized `Matrix` with parameter names in declaration order and domain arrays in declaration order.
3. **Compile constraints** (`core/constraints.ts`): rules become fast evaluators over a `valuesByParam` map; validation guarantees all referenced parameters/values exist.
4. **Generate** (`core/generator.ts`): deterministic IPOG over valid `t`-tuples.
5. **Verify** (`core/verifier.ts`): independent enumeration produces stats + certificate; never reads generator counters.
6. **Format** (`core/formatters/*`): output columns in declaration order; JSON keys emitted in fixed order; `\n` line endings; UTF-8.
7. **Write**: `--out` writes file atomically (write temp in same dir then rename) or stdout; write failure → exit 2.

`pairgen stats` runs steps 1–5 and prints stats lines only. `pairgen verify` runs steps 1–3, parses cases (step 2b below), runs verifier, prints report, exits 0/1/2.

### Verify
1. Validate matrix exactly as generate.
2. Parse `--cases`: `.csv` → RFC 4180 header row must contain every parameter name; extra columns ignored; `.json` → accepts a `GenerationResult` (`{cases:[...]}`), an array of `{id?, values}` or an array of plain parameter maps; any other shape → exit 2.
3. Check each row: every parameter present with a value in its domain and all constraints satisfied; violations go to `invalidCases` with 0-based row index and reason. Invalid rows never count toward coverage. Missing parameter or unknown value in a case row is an invalid case (exit 1), not a schema error.
4. Run the same independent verifier over valid rows only.
5. Report text: counts (`covered/total`, `excluded`, `invalid`), each uncovered tuple as `param=value, ...`, each invalid row as `case <index>: <reason>`.
6. Exit 0 iff `uncoveredTuples` and `invalidCases` are empty; else 1.

### Library
- `generatePairwise(input: MatrixInput): GenerationResult` — throws `MatrixValidationError` (with `field` and message) on invalid input; validates, generates, verifies, returns cases + stats + certificate.
- `verifyCoverage(input: MatrixInput, cases: CaseInput[]): CoverageCertificate` — validates input, throws on invalid matrix; `cases` entries are `{id?: number, values: Record<string,string>}` or plain parameter maps; returns certificate without mutating input.
- No hidden global state; all functions pure w.r.t. input.

## Component boundaries
- **model.ts:** types only; no logic. Public type surface.
- **validate.ts:** owns schema rules and error messages; does not generate. Must not import generator or verifier.
- **constraints.ts:** owns rule compilation, `isValidRow(values)`, and `isExtendable(partialAssignment)` (deterministic backtracking over unassigned parameters in declaration order, first valid completion wins). No knowledge of generator internals.
- **generator.ts:** owns IPOG only; never formats or validates raw input; only emits complete valid rows; must not use node I/O.
- **verifier.ts:** owns tuple enumeration, stats math, coverage certificate. It must be implementable from `Matrix` + optional extra constraints without calling generator helpers for tuple coverage sets. Must not trust generator-supplied counts.
- **formatters/*:** pure `(result | report) → string`; no I/O. Each formatter owns escaping for its format.
- **cli/:** owns argument parsing, file I/O, exit codes, stderr/stdout. No algorithm logic beyond mapping args to core calls.
- **index.ts:** re-exports public API only.

## Auth & security design
No authentication, accounts, or network access exist. Trust boundaries:
- **Input validation is the only trust boundary:** all YAML/JSON/JS-object input is schema-validated before generation; constraints referencing unknown names/values are rejected. YAML parsed with default safe schema (no custom tags, no code execution).
- **Output safety:** CSV escaping per RFC 4180, Markdown escaping of `|`, no HTML generation; no `eval`/`Function`; regexes avoided for constraint matching (equality only).
- **Filesystem:** reads only the named matrix/cases paths; writes only the explicit `--out` path; no temp files outside target directory; no network.
- **Resource limits:** extendability search is bounded by input domain size; validation rejects absurdly malformed structures early. No explicit size cap in v1.0 (documented in Risks).

## Key technical decisions

### Input model and validation (REQ-001)
```ts
interface MatrixInput {
  name?: string;                 // default "matrix"
  strength?: number;             // integer >= 2, default 2
  parameters: Record<string, string[]>;
  constraints?: ConstraintRule[];
}
type ConstraintRule =
  | { exclude: Record<string, string | string[]> }
  | { require: { if: Record<string, string | string[]>; then: Record<string, string | string[]> } };
```
Rules:
- `parameters` non-empty object; each domain non-empty array of non-empty strings; no duplicate values within a domain; parameter names non-empty.
- `strength` integer ≥ 2 and ≤ number of parameters.
- `exclude` object non-empty; keys are known parameters; each value is a known domain value or non-empty array of known domain values.
- `require` has exactly `if` and `then`, both non-empty objects of the same shape as `exclude`.
- Unknown top-level keys, unknown rule keys (e.g. `{exclude, foo}`), and unknown inner keys are rejected.
- Input strength from CLI `--strength` replaces `input.strength` before validation.

### Constraint semantics (REQ-003)
- `match(selector, values)`: true iff for every key `p`, `values[p]` equals the string or is in the array.
- `exclude` rule: row invalid iff `match(selector, row)` is true.
- `require` rule: row invalid iff `match(if, row)` is true AND NOT `match(then, row)`.
- A partial assignment is **consistent** iff no fully-assigned rule already fails; it is **extendable** iff some completion satisfies all rules (backtracking over unassigned parameters in declaration order, domain order).
- A `t`-tuple (assignment to `t` distinct parameters) is **valid** iff extendable. This is the single definition used by generator and verifier.
- Column/domain iteration order is always declaration order; sorting only affects IPOG parameter processing order (stable descending domain size, tie-break declaration index).

### IPOG generator (REQ-002, REQ-003)
Parameters indexed in declaration order; processing order `order` = stable sort by domain length descending.
1. **Seed:** all assignments of the first `t` processing-order parameters (Cartesian, value order = declaration order), filtered to extendable partial rows. Complete remaining parameters? No: seed owns only those `t` columns; other columns unassigned (don't-care).
2. **Horizontal growth:** for each remaining parameter `p` in processing order: for each existing row in insertion order, choose the domain value that (a) keeps the partial row extendable and (b) maximizes the number of newly covered valid `t`-tuples involving `p` and previously assigned parameters; tie-break = first value in declaration order. If a row has no extendable value, drop that row (cannot happen for previously extendable rows because extendability implies a completion exists for every remaining parameter, but the rule is defined defensively).
3. **Vertical growth:** for each valid `t`-tuple not yet covered (enumerated in deterministic parameter-combination order: lexicographic parameter indices in declaration order; tuple value order lexicographic by each domain order): if it is valid, start a new row fixing the tuple's values; if not extendable, skip (never happens for valid tuples). For every unassigned parameter in processing order, pick the value that keeps the row extendable and maximizes newly covered valid `t`-tuples (first in declaration order on ties). Insert the row and mark its covered tuples.
4. Repeat horizontal/vertical logic only once per parameter/tuple pass — coverage must be 100% by construction; verifier asserts.
5. Rows emitted in creation order; columns re-emitted in declaration order. No randomness, no time, no hash-order iteration (use arrays and `Map` insertion order only).

Don't-care cells are filled during vertical growth by the greedy rule; every emitted row is complete and valid.

### Independent verifier (REQ-004)
1. Enumerate all parameter subsets of size `t` (indices in declaration order, combinations in lexicographic index order).
2. For each subset, enumerate all value assignments in domain order; classify each as valid (extendable to ≥1 valid full row) or excluded.
3. `totalValidTuples` = valid count; `excludedTuples` = non-valid count; over all subsets.
4. For each valid row in the suite, mark which valid tuples it covers (right rows map tuple→present). `coveredTuples` = unique valid tuples present; `uncoveredTuples` = valid tuples not present, emitted as `{parameters: string[], values: string[]}` in enumeration order. Rows with unknown/missing values or constraint violations go to `invalidCases` and do not cover tuples.
5. `cartesianProduct` = product of domain sizes; `generatedCases` = number of cases in suite (for generation) or checked rows (verify). `reductionPercent = round2((1 - generatedCases / cartesianProduct) * 100)` (0 when cartesianProduct is 0, impossible after validation). `coveragePercent = totalValidTuples === 0 ? 100 : round2(coveredTuples / totalValidTuples * 100)`.
6. `verified = uncoveredTuples.length === 0 && invalidCases.length === 0`.
7. Edge: constraints eliminate every full row → `totalValidTuples = 0`, `excludedTuples` = all enumerated tuples, empty cases, `verified = true`, `coveragePercent = 100`.

### Determinism
- No `Math.random`, `Date`, localeCompare, or unordered object-key iteration in output paths. Plain `Object.keys` on validated input preserves declaration order for string keys (non-integer-like parameter names are enforced? — parameter names that look like array indices keep JS key ordering rules; accepted as-is).
- JSON output: fixed property insertion order, `2`-space indent, single trailing newline.
- Same input + strength + flags → byte-identical bytes; verified by repeated-run test.

### CLI contract (REQ-007, REQ-008, REQ-009)
- Commands: `pairgen generate <matrix> [flags]`, `pairgen verify <matrix> --cases <path>`, `pairgen stats <matrix> [--strength n]`.
- `generate` flags: `--format|-f` (`table|markdown|csv|json`, default `table`), `--strength|-t` (int), `--out|-o` (path), `--include-id` (csv/markdown only), `--no-cert` (JSON only). Default output stdout.
- `verify` prints plain-text report (no format flag in v1.0).
- `stats` prints plain-text stats lines; no cases.
- Errors: one line `pairgen: error: <message>` to stderr, exit 2; stdout empty; no output file created.
- Exit codes: 0 success / verification passed; 1 verification failed; 2 schema, constraint, usage, or I/O error.
- `--include-id` on JSON/table is accepted but ignored? No — document csv/markdown only; on other formats it is ignored (determined as harmless). [ASSUMPTION: --include-id ignored for table/json; PRD scopes it to CSV/Markdown]

### Formatter specifics (REQ-006)
- `table`: left-aligned columns padded to max column width, single space separator, header row then `-` separator line, then rows; `--include-id` is ignored for table (flag applies to CSV/Markdown only).
- `markdown`: header `| OS | Browser | ... |`, separator `| --- |`, rows; with `--include-id` first column `id`; `|` escaped as `\|`, backslash and newlines escaped/rendered as `<br>` inside cells; trailing summary line: `**Coverage:** <covered>/<total> valid tuples (<coveragePercent>%) — <generated> cases vs <cartesian> Cartesian (<reductionPercent>% reduction), <excluded> excluded`.
- `csv`: RFC 4180 quoting (wrap field in `"` and double internal `"` when field contains comma, quote, CR or LF); header = parameter names; optional leading `id` column (`1..n`); `\n` row endings.
- `json`: full `GenerationResult` (`name`, `strength`, `stats`, `cases` with `id` + `values`, `certificate`); `--no-cert` removes only `certificate` key.

### Error strategy
- `MatrixValidationError extends Error` with `field: string`; thrown by library, caught by CLI → exit 2.
- Case parse/structure errors in CLI → `CliError` with message → exit 2.
- No exceptions cross the CLI boundary uncaught (top-level catch prints stderr and returns exit 2; stack only if `DEBUG` env set).

## Failure modes
- **Invalid or typo'd constraints slip into generation:** mitigation — strict validation rejects unknown keys/params/values, verified by exit-2 tests.
- **Verifier and generator share a broken coverage assumption (false 100%):** mitigation — verifier enumerates tuples from `Matrix` independently and has separate truncation tests; acceptance test uses truncated suites expecting uncovered lists.
- **Constraint-heavy inputs blow up extendability search beyond 100 ms:** mitigation — rules are equality-based so backtracking prunes at first complete assignment; performance test covers 10×6 typical matrix; worst-case constraint density documented as a risk, optimization deferred.
- **Non-deterministic ordering from unordered iteration:** mitigation — arrays/Maps in insertion order everywhere; repeated-run byte-identical tests in CI via pre-commit.

## Risks & open questions
- Performance target (<100 ms) measured on standard hardware; CI variability handled by benchmark test as stated in TESTING.md.
- Package publication and registry availability of `pairwise-gen` are deferred; package name locked but unclaimed until publish.
- Very large domains/parameters (beyond typical QA matrices) are untested; no size caps in v1.0.
- Linter choice ESLint + typescript-eslint is an assumption (see TECH_STACK); swapping it affects only `package.json` scripts and config.
