import type { Matrix, MatrixInput, MatrixParameter } from "./model.js";

export class MatrixValidationError extends Error {
  readonly field: string;

  constructor(field: string, message: string) {
    super(message);
    this.name = "MatrixValidationError";
    this.field = field;
  }
}

const TOP_LEVEL_KEYS = new Set(["name", "strength", "parameters", "constraints"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateMatrix(input: unknown, strengthOverride?: number): Matrix {
  if (!isPlainObject(input)) {
    throw new MatrixValidationError("input", "matrix input must be an object");
  }
  for (const key of Object.keys(input)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      throw new MatrixValidationError(key, `unknown top-level key '${key}'`);
    }
  }

  const rawName = input["name"];
  if (rawName !== undefined && (typeof rawName !== "string" || rawName.length === 0)) {
    throw new MatrixValidationError("name", "name must be a non-empty string");
  }
  const name = rawName ?? "matrix";

  const rawParams = input["parameters"];
  if (!isPlainObject(rawParams)) {
    throw new MatrixValidationError("parameters", "parameters must be an object");
  }
  const parameterEntries = Object.entries(rawParams);
  if (parameterEntries.length === 0) {
    throw new MatrixValidationError("parameters", "parameters must not be empty");
  }

  const parameters: MatrixParameter[] = [];
  for (const [paramName, rawValues] of parameterEntries) {
    if (paramName.length === 0) {
      throw new MatrixValidationError("parameters", "parameter name must not be empty");
    }
    if (!Array.isArray(rawValues) || rawValues.length === 0) {
      throw new MatrixValidationError(`parameters.${paramName}`, `parameter '${paramName}' must have a non-empty value list`);
    }
    const seen = new Set<string>();
    const values: string[] = [];
    for (const value of rawValues) {
      if (typeof value !== "string" || value.length === 0) {
        throw new MatrixValidationError(`parameters.${paramName}`, `parameter '${paramName}' values must be non-empty strings`);
      }
      if (seen.has(value)) {
        throw new MatrixValidationError(`parameters.${paramName}`, `duplicate value '${value}' in parameter '${paramName}'`);
      }
      seen.add(value);
      values.push(value);
    }
    parameters.push({ name: paramName, values });
  }

  const rawStrength = strengthOverride ?? input["strength"];
  const strength = rawStrength === undefined ? 2 : rawStrength;
  if (typeof strength !== "number" || !Number.isInteger(strength) || strength < 2) {
    throw new MatrixValidationError("strength", "strength must be an integer >= 2");
  }
  if (strength > parameters.length) {
    throw new MatrixValidationError("strength", `strength ${strength} exceeds parameter count ${parameters.length}`);
  }

  const rawConstraints = input["constraints"];
  if (rawConstraints !== undefined && !Array.isArray(rawConstraints)) {
    throw new MatrixValidationError("constraints", "constraints must be an array");
  }
  const constraints = rawConstraints ?? [];
  if (constraints.length > 0) {
    throw new MatrixValidationError("constraints", "constraints are not supported yet");
  }

  return { name, strength, parameters, constraints: [] };
}

export type { MatrixInput };
