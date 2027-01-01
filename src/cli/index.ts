#!/usr/bin/env node
import { renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { formatCsv } from "../core/formatters/csv.js";
import { formatJson } from "../core/formatters/json.js";
import { formatMarkdown } from "../core/formatters/markdown.js";
import { formatTable } from "../core/formatters/table.js";
import { generateCases } from "../core/generator.js";
import { MatrixValidationError, validateMatrix } from "../core/validate.js";
import { createGenerationResult, verifyRows } from "../core/verifier.js";
import { loadCasesFile } from "./cases.js";
import { CliError, loadMatrixFile } from "./load.js";

const USAGE = [
  "Usage:",
  "  pairgen generate <matrix> [--format table|markdown|csv|json] [-f <format>]",
  "                          [--strength <n>] [-t <n>] [--out <path>] [-o <path>]",
  "                          [--include-id] [--no-cert]",
  "  pairgen verify <matrix> --cases <file.csv|file.json>",
  "  pairgen stats <matrix> [--strength <n>] [-t <n>]",
  "  pairgen --help",
  "",
  "Commands:",
  "  generate  Generate a t-way test suite from a matrix.",
  "  verify    Verify an existing suite against the matrix.",
  "  stats     Print reduction and coverage statistics.",
  "  --help    Show this help and exit 0.",
  "",
].join("\n");

function writeFileAtomic(filePath: string, content: string): void {
  const directory = path.dirname(filePath);
  const tempPath = path.join(
    directory,
    `.${path.basename(filePath)}.${process.pid}.tmp`,
  );
  try {
    writeFileSync(tempPath, content, { encoding: "utf8" });
    renameSync(tempPath, filePath);
  } catch (error) {
    try {
      unlinkSync(tempPath);
    } catch {
      // Temp file may not exist if the initial write failed.
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(`cannot write output file '${filePath}': ${message}`);
  }
}

function parseStrength(value: string | undefined): number | undefined {
  return value === undefined ? undefined : Number(value);
}

function requireMatrixPath(positionals: string[]): string {
  const [matrixPath] = positionals;
  if (matrixPath === undefined) {
    throw new CliError("missing matrix file path");
  }
  if (positionals.length > 1) {
    throw new CliError(`unexpected argument '${positionals[1]}'`);
  }
  return matrixPath;
}

function runGenerate(args: string[]): void {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      format: { type: "string", short: "f", default: "table" },
      strength: { type: "string", short: "t" },
      out: { type: "string", short: "o" },
      "include-id": { type: "boolean", default: false },
      "no-cert": { type: "boolean", default: false },
    },
  });
  const matrixPath = requireMatrixPath(positionals);
  const matrix = validateMatrix(
    loadMatrixFile(matrixPath),
    parseStrength(values.strength),
  );
  const result = createGenerationResult(matrix, generateCases(matrix));
  let output: string;
  switch (values.format) {
    case "table":
      output = formatTable(matrix.parameters, result.cases);
      break;
    case "markdown":
      output = formatMarkdown(matrix.parameters, result, {
        includeId: values["include-id"],
      });
      break;
    case "csv":
      output = formatCsv(matrix.parameters, result.cases, {
        includeId: values["include-id"],
      });
      break;
    case "json":
      output = formatJson(result, { omitCertificate: values["no-cert"] });
      break;
    default:
      throw new CliError(`unsupported format '${values.format}'`);
  }
  if (values.out !== undefined) {
    writeFileAtomic(values.out, output);
  } else {
    process.stdout.write(output);
  }
}

function runVerify(args: string[]): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      cases: { type: "string" },
    },
  });
  const matrixPath = requireMatrixPath(positionals);
  if (values.cases === undefined) {
    throw new CliError("missing required option '--cases <file>'");
  }
  const matrix = validateMatrix(loadMatrixFile(matrixPath));
  const rows = loadCasesFile(
    values.cases,
    matrix.parameters.map((parameter) => parameter.name),
  );
  const { stats, certificate } = verifyRows(matrix, rows);
  const lines = [
    `Coverage: ${stats.coveredTuples}/${stats.totalValidTuples} valid tuples (${stats.coveragePercent}%)`,
    `Excluded: ${stats.excludedTuples}`,
    `Invalid: ${certificate.invalidCases.length}`,
  ];
  if (certificate.uncoveredTuples.length > 0) {
    lines.push("Uncovered tuples:");
    for (const tuple of certificate.uncoveredTuples) {
      lines.push(
        tuple.parameters
          .map((name, index) => `${name}=${tuple.values[index] ?? ""}`)
          .join(", "),
      );
    }
  }
  if (certificate.invalidCases.length > 0) {
    lines.push("Invalid cases:");
    for (const invalid of certificate.invalidCases) {
      lines.push(`case ${invalid.index}: ${invalid.reason}`);
    }
  }
  process.stdout.write(`${lines.join("\n")}\n`);
  return certificate.verified ? 0 : 1;
}

function runStats(args: string[]): void {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      strength: { type: "string", short: "t" },
    },
  });
  const matrixPath = requireMatrixPath(positionals);
  const matrix = validateMatrix(
    loadMatrixFile(matrixPath),
    parseStrength(values.strength),
  );
  const { stats } = createGenerationResult(matrix, generateCases(matrix));
  const lines = [
    `Cartesian product: ${stats.cartesianProduct}`,
    `Generated cases: ${stats.generatedCases}`,
    `Reduction: ${stats.reductionPercent}%`,
    `Total valid tuples: ${stats.totalValidTuples}`,
    `Excluded tuples: ${stats.excludedTuples}`,
    `Coverage: ${stats.coveragePercent}%`,
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
}

function run(argv: string[]): number {
  if (argv.length === 1 && (argv[0] === "--help" || argv[0] === "-h")) {
    process.stdout.write(USAGE);
    return 0;
  }
  const [command, ...args] = argv;
  switch (command) {
    case undefined:
      process.stderr.write(USAGE);
      process.stderr.write("pairgen: error: missing command\n");
      return 2;
    case "generate":
      runGenerate(args);
      return 0;
    case "verify":
      return runVerify(args);
    case "stats":
      runStats(args);
      return 0;
    default:
      throw new CliError(`unknown command '${command}'; run 'pairgen --help' for usage`);
  }
}

let exitCode: number;
try {
  exitCode = run(process.argv.slice(2));
} catch (error) {
  if (error instanceof MatrixValidationError) {
    process.stderr.write(`pairgen: error: ${error.field}: ${error.message}\n`);
  } else if (error instanceof CliError) {
    process.stderr.write(`pairgen: error: ${error.message}\n`);
  } else if (error instanceof Error) {
    process.stderr.write(`pairgen: error: ${error.message}\n`);
  } else {
    process.stderr.write(`pairgen: error: ${String(error)}\n`);
  }
  if (process.env.DEBUG) {
    const stack = error instanceof Error ? error.stack : undefined;
    if (stack !== undefined) {
      process.stderr.write(`${stack}\n`);
    }
  }
  exitCode = 2;
}
process.exitCode = exitCode;
