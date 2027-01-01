import { generateCases } from "./core/generator.js";
import type { CaseInput, CoverageCertificate, GenerationResult, MatrixInput } from "./core/model.js";
import { MatrixValidationError, validateMatrix } from "./core/validate.js";
import { createGenerationResult, verifyRows } from "./core/verifier.js";

export * from "./core/model.js";
export { MatrixValidationError };
export const version = "0.1.0";

export function generatePairwise(input: MatrixInput): GenerationResult {
  const matrix = validateMatrix(input);
  const cases = generateCases(matrix);
  return createGenerationResult(matrix, cases);
}

function normalizeCase(raw: unknown): unknown {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return raw;
  }
  const record = raw as Record<string, unknown>;
  const wrapped = record["values"];
  if (typeof wrapped === "object" && wrapped !== null && !Array.isArray(wrapped)) {
    return { ...(wrapped as Record<string, unknown>) };
  }
  return { ...record };
}

export function verifyCoverage(input: MatrixInput, cases: CaseInput[]): CoverageCertificate {
  const matrix = validateMatrix(input);
  if (!Array.isArray(cases)) {
    throw new MatrixValidationError("cases", "cases must be an array");
  }
  const normalized = cases.map((raw) => normalizeCase(raw));
  return verifyRows(matrix, normalized).certificate;
}
