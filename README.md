# pairgen

Deterministic pairwise and combinatorial test case generator with constraint support, verifiable coverage certificates, and CSV/JSON/Markdown/table export.

`pairgen` takes a matrix of parameters and values and produces a compact suite that covers every valid interaction. It ships as both a CLI and a TypeScript library, runs offline, and uses a single runtime dependency (`yaml`).

## Features

- **t-way coverage**: pairwise (`t = 2`) by default; higher strengths such as `--strength 3` supported.
- **Constraints**: `exclude` rules and `require` (`if` / `then`) implications.
- **Coverage certificate**: an independent verifier reports `verified`, `uncoveredTuples`, and `invalidCases`.
- **Deterministic**: same input and flags produce byte-identical output.
- **Formats**: plain table, GitHub-Flavored Markdown, RFC 4180 CSV, and JSON.
- **CI gate**: `verify` exits `1` with the exact uncovered tuples or invalid rows when a suite is incomplete.
- **Zero network I/O**: runs locally and in CI without telemetry.

## Requirements

- Node.js >= 20
- npm

## Install from source

The package is not published to npm yet. Build and run from a clone:

```sh
git clone https://github.com/heyncth/pairwise-gen.git
cd pairwise-gen
npm install
npm run build
npm link        # optional: exposes the `pairgen` command globally
```

Without `npm link`, invoke the CLI with `node dist/cli/index.js`.

## Quick start

Create `matrix.yaml`:

```yaml
name: checkout
parameters:
  OS:
    - Windows
    - macOS
    - Linux
  Browser:
    - Chrome
    - Firefox
    - Safari
  Plan:
    - Free
    - Pro
    - Enterprise
  Currency:
    - USD
    - VND
```

Generate a table:

```sh
pairgen generate matrix.yaml
```

Generate Markdown or CSV:

```sh
pairgen generate matrix.yaml --format markdown
pairgen generate matrix.yaml --format csv --include-id --out cases.csv
```

Generate JSON without the certificate section:

```sh
pairgen generate matrix.yaml --format json --no-cert --out cases.json
```

Print reduction and coverage stats without cases:

```sh
pairgen stats matrix.yaml
```

Verify an existing suite as a CI gate:

```sh
pairgen verify matrix.yaml --cases cases.csv
```

A complete suite exits `0`:

```text
Coverage: 45/45 valid tuples (100%)
Excluded: 0
Invalid: 0
```

An incomplete or invalid suite exits `1` and lists every uncovered tuple and invalid case. Malformed input, bad flags, or I/O errors exit `2`.

## Constraints

Add `exclude` and `require` rules to the matrix:

```yaml
name: constrained-checkout
parameters:
  OS: [Windows, macOS, Linux]
  Browser: [Chrome, Firefox, Safari]
  Plan: [Free, Pro, Enterprise]
  Currency: [USD, VND]
constraints:
  - exclude:
      OS: Linux
      Browser: Safari
  - require:
      if:
        Plan: Free
      then:
        Currency: USD
```

- `exclude` matches when every key in the rule matches; an array value means "any of these values".
- `require` is an implication: whenever `if` matches, `then` must also match.
- Only rows that satisfy all rules are generated. Tuples that cannot extend to any valid row are counted as `excludedTuples`.

## CLI reference

```text
pairgen generate <matrix> [--format table|markdown|csv|json] [-f <format>]
                        [--strength <n>] [-t <n>] [--out <path>] [-o <path>]
                        [--include-id] [--no-cert]
pairgen verify <matrix> --cases <file.csv|file.json>
pairgen stats <matrix> [--strength <n>] [-t <n>]
pairgen --help
```

| Command | Options | Behavior |
|---|---|---|
| `generate` | `--format`, `--strength`, `--out`, `--include-id`, `--no-cert` | Generates and verifies cases, then prints or writes the selected format. |
| `verify` | `--cases <csv\|json>` | Verifies coverage of an existing suite. |
| `stats` | `--strength` | Prints Cartesian size, case count, reduction, valid/excluded tuples, and coverage. |

Exit codes: `0` success or verified, `1` verification failed, `2` usage, schema, constraint, or I/O error. Errors go to stderr as `pairgen: error: <message>`; set `DEBUG` to include a stack trace.

## Library usage

ESM:

```ts
import { generatePairwise, verifyCoverage } from "pairwise-gen";

const matrix = {
  parameters: {
    OS: ["Windows", "macOS", "Linux"],
    Browser: ["Chrome", "Firefox", "Safari"],
  },
  constraints: [
    { exclude: { OS: "Linux", Browser: "Safari" } },
  ],
};

const result = generatePairwise(matrix);
console.log(result.cases, result.stats, result.certificate);

const certificate = verifyCoverage(matrix, result.cases);
console.log(certificate.verified);
```

CommonJS:

```js
const { generatePairwise, verifyCoverage } = require("pairwise-gen");
```

`generatePairwise(input)` returns `{ name, strength, stats, cases, certificate }`. `verifyCoverage(input, cases)` accepts generated `{ id, values }` cases or plain parameter maps and returns the certificate.

## Development

```sh
npm run build
npm run typecheck
npm run lint
npm test
python ./scripts/validate_ids.py
```

The pre-commit hook runs the ID validator plus tests, lint, and typecheck. Enable it in a fresh clone:

```sh
git config core.hooksPath .githooks
```

## License

MIT
