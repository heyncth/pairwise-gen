import type { ConstraintRule, Matrix, MatrixInput, MatrixParameter, Selector } from "./model.js";

export class MatrixValidationError extends Error {
  readonly field: string;

  constructor(field: string, message: string) {
    super(message);
    this.name = "MatrixValidationError";
    this.field = field;
  }
}

const TOP_LEVEL_KEYS = new Set(["name", "strength", "parameters", "constraints"]);
const RULE_KEYS = new Set(["exclude", "require"]);
const REQUIRE_KEYS = new Set(["if", "then"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateSelector(
  raw: unknown,
  field: string,
  domains: Map<string, Set<string>>,
): Selector {
  if (!isPlainObject(raw)) {
    throw new MatrixValidationError(field, "rule selector must be an object");
  }
  const keys = Object.keys(raw);
  if (keys.length === 0) {
    throw new MatrixValidationError(field, "rule selector must not be empty");
  }
  const selector: Selector = {};
  for (const param of keys) {
    const domain = domains.get(param);
    if (domain === undefined) {
      throw new MatrixValidationError(`${field}.${param}`, `unknown parameter '${param}'`);
    }
    const rawValue = raw[param];
    if (typeof rawValue === "string") {
      if (!domain.has(rawValue)) {
        throw new MatrixValidationError(`${field}.${param}`, `unknown value '${rawValue}' for parameter '${param}'`);
      }
      selector[param] = rawValue;
    } else if (Array.isArray(rawValue)) {
      if (rawValue.length === 0) {
        throw new MatrixValidationError(`${field}.${param}`, `value list for '${param}' must not be empty`);
      }
      const values: string[] = [];
      for (const value of rawValue) {
        if (typeof value !== "string") {
          throw new MatrixValidationError(`${field}.${param}`, `values for '${param}' must be strings`);
        }
        if (!domain.has(value)) {
          throw new MatrixValidationError(`${field}.${param}`, `unknown value '${value}' for parameter '${param}'`);
        }
        values.push(value);
      }
      selector[param] = values;
    } else {
      throw new MatrixValidationError(
        `${field}.${param}`,
        `value for '${param}' must be a string or an array of strings`,
      );
    }
  }
  return selector;
}

function validateConstraints(
  rawConstraints: unknown,
  domains: Map<string, Set<string>>,
): ConstraintRule[] {
  if (!Array.isArray(rawConstraints)) {
    throw new MatrixValidationError("constraints", "constraints must be an array");
  }
  const rules: ConstraintRule[] = [];
  for (let index = 0; index < rawConstraints.length; index += 1) {
    const rawRule: unknown = rawConstraints[index];
    const base = `constraints[${index}]`;
    if (!isPlainObject(rawRule)) {
      throw new MatrixValidationError(base, "constraint rule must be an object");
    }
    const keys = Object.keys(rawRule);
    if (keys.length === 0) {
      throw new MatrixValidationError(base, "constraint rule must not be empty");
    }
    const kind = keys[0] ?? "";
    if (keys.length > 1 || !RULE_KEYS.has(kind)) {
      throw new MatrixValidationError(base, "constraint rule must have exactly one key: 'exclude' or 'require'");
    }
    if (kind === "exclude") {
      rules.push({ exclude: validateSelector(rawRule["exclude"], `${base}.exclude`, domains) });
      continue;
    }
    const rawRequire = rawRule["require"];
    if (!isPlainObject(rawRequire)) {
      throw new MatrixValidationError(`${base}.require`, "'require' must be an object with 'if' and 'then'");
    }
    const requireKeys = Object.keys(rawRequire);
    if (
      requireKeys.length !== REQUIRE_KEYS.size ||
      !requireKeys.every((key) => REQUIRE_KEYS.has(key))
    ) {
      throw new MatrixValidationError(`${base}.require`, "'require' must have exactly 'if' and 'then'");
    }
    rules.push({
      require: {
        if: validateSelector(rawRequire["if"], `${base}.require.if`, domains),
        then: validateSelector(rawRequire["then"], `${base}.require.then`, domains),
      },
    });
  }
  return rules;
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
  const domains = new Map<string, Set<string>>();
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
    domains.set(paramName, seen);
  }

  const rawStrength: unknown = strengthOverride !== undefined ? strengthOverride : input["strength"];
  const strength = rawStrength === undefined ? 2 : rawStrength;
  if (typeof strength !== "number" || !Number.isInteger(strength) || strength < 2) {
    throw new MatrixValidationError("strength", "strength must be an integer >= 2");
  }
  if (strength > parameters.length) {
    throw new MatrixValidationError("strength", `strength ${strength} exceeds parameter count ${parameters.length}`);
  }

  const rawConstraints = input["constraints"];
  const constraints =
    rawConstraints === undefined ? [] : validateConstraints(rawConstraints, domains);

  return { name, strength, parameters, constraints };
}

export type { MatrixInput };
