#!/usr/bin/env node
import { parseArgs } from "node:util";
import { formatTable } from "../core/formatters/table.js";
import { generateCases } from "../core/generator.js";
import { MatrixValidationError, validateMatrix } from "../core/validate.js";
import { CliError, loadMatrixFile } from "./load.js";

function run(argv: string[]): void {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      format: { type: "string", short: "f", default: "table" },
      strength: { type: "string", short: "t" },
    },
  });
  const [command, matrixPath] = positionals;
  if (command !== "generate") {
    throw new CliError("usage: pairgen generate <matrix>");
  }
  if (matrixPath === undefined) {
    throw new CliError("missing matrix file path");
  }
  if (values.format !== "table") {
    throw new CliError(`format '${values.format}' is not implemented yet`);
  }
  const strengthOverride =
    values.strength === undefined ? undefined : Number(values.strength);
  const matrix = validateMatrix(loadMatrixFile(matrixPath), strengthOverride);
  const cases = generateCases(matrix);
  process.stdout.write(formatTable(matrix.parameters, cases));
}

try {
  run(process.argv.slice(2));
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
  process.exitCode = 2;
}
