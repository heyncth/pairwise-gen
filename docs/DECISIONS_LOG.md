# Decisions Log

## D-001 — Implementation stack: TypeScript / Node.js
- **Date:** 2027-01-01
- **Decision:** Build as a TypeScript library + CLI on Node.js ≥ 20.
- **Status:** active
- **Alternatives:** Rust core + CLI/WASM; Rust core with TS wrapper.
- **Reason:** Direct import into Vitest/Jest/Playwright; fast pure-TS implementation; no native bindings; matches user's answer.
- **Trade-offs:** No single static binary; slower worst-case runtime than Rust for very large matrices. Accepted for v1.0.
- **Constraints:** Node ≥ 20, strict TypeScript, dual ESM+CJS output.
- **Evidence:** user answer Q1 (session), docs/TECH_STACK.md
- **Approved by:** user (round 1 of pushback)

## D-002 — v1.0 constraint grammar: exclude + require (if/then)
- **Date:** 2027-01-01
- **Decision:** v1.0 supports `exclude` selectors and `require` implications only. Arbitrary nested AND/OR/NOT expression trees deferred to v1.1.
- **Status:** active
- **Alternatives:** `exclude` only; full boolean expression tree in v1.0.
- **Reason:** Matches PRD §4.1, keeps constraint engine clean and predictable; nested trees deferred as explicitly requested.
- **Trade-offs:** Users needing nested boolean logic wait for v1.1. Resolves PRD conflict between §1.3 (AND/OR/NOT) and §4.1.
- **Constraints:** Validation must reject unknown rule kinds.
- **Evidence:** user answer Q2, docs/PRD.md REQ-003
- **Approved by:** user (round 1)

## D-003 — Valid-tuple definition under constraints
- **Date:** 2027-01-01
- **Decision:** A `t`-tuple is valid iff it extends to at least one constraint-valid full row. `totalValidTuples` = extendable tuples; `coveredTuples` = valid tuples hit by cases; `excludedTuples` = tuples extending to no valid full row; `uncoveredTuples` = valid-but-missed tuples.
- **Status:** active
- **Alternatives:** Valid = not matching any partial exclude rule directly; count only excluded full rows.
- **Reason:** Consistent, verifiable definition; resolves PRD §4.2 example ambiguity (`excludedTuples` undefined, counts not adding up).
- **Trade-offs:** Requires extendability check (backtracking) for tuple validity; cost bounded by equality-only rules.
- **Constraints:** Generator and verifier both use this single definition.
- **Evidence:** user answer Q3, docs/TDD.md
- **Approved by:** user (round 1)

## D-004 — v1.0 output formats; snippets deferred
- **Date:** 2027-01-01
- **Decision:** v1.0 emits table, markdown, csv, json only. Test-runner snippet formatters deferred to v1.1.
- **Status:** active
- **Alternatives:** Add `snippet` format for Vitest/Playwright/pytest in v1.0.
- **Reason:** Resolves PRD conflict between §1.2 goal (fixtures/snippets) and §4.2 formats; smaller release surface.
- **Trade-offs:** Consumers write their own runner adapters in v1.0.
- **Constraints:** — 
- **Evidence:** user answer Q4, docs/PRD.md REQ-012
- **Approved by:** user (round 1)

## D-005 — npm package name `pairwise-gen`, binary `pairgen`
- **Date:** 2027-01-01
- **Decision:** npm package name is `pairwise-gen`; CLI binary remains `pairgen`; product name stays `pairgen`.
- **Status:** active
- **Alternatives:** `pairgen` (taken on npm by unrelated NGS simulator v0.1.5, last modified 2022), `pairgen-cli`, `pairgen-ts`, `allpairs`, scoped package.
- **Reason:** Closest available name to product name; user selected after registry check showing `pairgen` taken.
- **Trade-offs:** Docs and package name differ; publishing not done yet so name is only reserved by choice, not claimed.
- **Constraints:** Unclaimed names can be taken before publish.
- **Evidence:** npm registry lookup during Gate 1 (session), user answer
- **Approved by:** user (round 1)

## D-006 — Tooling: Node ≥20, npm, tsup, Vitest, yaml
- **Date:** 2027-01-01
- **Decision:** Node ≥ 20, npm, strict TypeScript, tsup dual ESM+CJS build, Vitest tests, `yaml` as sole runtime dependency. ESLint 10 + typescript-eslint assumed for the lint gate.
- **Status:** active
- **Alternatives:** Jest, node:test, tsc dual build, js-yaml, commander/yargs.
- **Reason:** Confirmed by user; minimal deps; zero-dep CLI parsing via built-in `util.parseArgs`.
- **Trade-offs:** Linter choice was not explicitly confirmed (assumption); ESLint adds dev dependencies only.
- **Constraints:** Runtime dependencies limited to `yaml`.
- **Evidence:** user answer Q5, docs/TECH_STACK.md
- **Approved by:** user (round 1)

## D-007 — Hard gate: git hook only, no GitHub workflow yet
- **Date:** 2027-01-01
- **Decision:** Initialize git repo and track `.githooks/pre-commit` (validator + tests/lint/typecheck when `package.json` exists), enabled via `git config core.hooksPath .githooks`. No `.github/workflows/validate.yml` until a remote exists.
- **Status:** active
- **Alternatives:** GitHub Actions workflow now; hook + workflow; off.
- **Reason:** Repo had no git; hook works locally without remote; user requested hook only.
- **Trade-offs:** No server-side enforcement until remote workflow added later.
- **Constraints:** Pre-commit gates run only when `package.json` exists; validator always runs.
- **Evidence:** user answer Q6, `.githooks/pre-commit`
- **Approved by:** user (round 1)

## D-008 — Conditional docs skipped (no UI, no DB, no HTTP API)
- **Date:** 2027-01-01
- **Decision:** Project has no UI, database, or HTTP API, so `UI_UX_SPEC.md`, `DATABASE.md`, and `API_SPEC.md` are not created; CLI and library contracts live in TDD.md.
- **Status:** active
- **Alternatives:** Create empty or stub files.
- **Reason:** No empty files rule (R7); conditional docs do not apply.
- **Trade-offs:** Validator skips API/TBL checks; contract tracking relies on TDD.
- **Constraints:** — 
- **Evidence:** docs/TECH_STACK.md, docs/TDD.md
- **Approved by:** user (Gate 0 approval, Gate 1 approval)
