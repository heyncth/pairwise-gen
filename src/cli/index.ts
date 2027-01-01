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
import { createGenerationResult } from "../core/verifier.js";
import { CliError, loadMatrixFile } from "./load.js";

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

function run(argv: string[]): void {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      format: { type: "string", short: "f", default: "table" },
      strength: { type: "string", short: "t" },
      out: { type: "string", short: "o" },
      "include-id": { type: "boolean", default: false },
      "no-cert": { type: "boolean", default: false },
    },
  });
  const [command, matrixPath] = positionals;
  if (command !== "generate") {
    throw new CliError("usage: pairgen generate <matrix>");
  }
  if (matrixPath === undefined) {
    throw new CliError("missing matrix file path");
  }
  const strengthOverride =
    values.strength === undefined ? undefined : Number(values.strength);
  const matrix = validateMatrix(loadMatrixFile(matrixPath), strengthOverride);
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
