import type { ConstraintRule, Matrix, MatrixParameter, Selector } from "./model.js";

export interface CompiledConstraints {
  isValidRow(values: Record<string, string>): boolean;
  findCompletion(partial: Record<string, string>): Record<string, string> | undefined;
  isExtendable(partial: Record<string, string>): boolean;
}

function selectorMatches(selector: Selector, values: Record<string, string>): boolean {
  for (const [param, expected] of Object.entries(selector)) {
    const actual = values[param];
    if (Array.isArray(expected)) {
      if (actual === undefined || !expected.includes(actual)) {
        return false;
      }
    } else if (actual !== expected) {
      return false;
    }
  }
  return true;
}

function selectorFullyAssignedMatches(
  selector: Selector,
  values: Record<string, string>,
): boolean {
  return Object.entries(selector).every(([param, expected]) => {
    const actual = values[param];
    if (actual === undefined) {
      return false;
    }
    return Array.isArray(expected) ? expected.includes(actual) : actual === expected;
  });
}

function selectorHasAssignedMismatch(
  selector: Selector,
  values: Record<string, string>,
): boolean {
  return Object.entries(selector).some(([param, expected]) => {
    const actual = values[param];
    if (actual === undefined) {
      return false;
    }
    return Array.isArray(expected) ? !expected.includes(actual) : actual !== expected;
  });
}

function compileRule(rule: ConstraintRule): (values: Record<string, string>) => boolean {
  if ("exclude" in rule) {
    const { exclude } = rule;
    return (values) => !selectorMatches(exclude, values);
  }
  const { if: condition, then: consequence } = rule.require;
  return (values) => !selectorMatches(condition, values) || selectorMatches(consequence, values);
}

function ruleForcesViolation(
  rule: ConstraintRule,
  partial: Record<string, string>,
): boolean {
  if ("exclude" in rule) {
    return selectorFullyAssignedMatches(rule.exclude, partial);
  }
  const { if: condition, then: consequence } = rule.require;
  if (selectorHasAssignedMismatch(condition, partial)) {
    return false;
  }
  if (!selectorFullyAssignedMatches(condition, partial)) {
    return false;
  }
  return selectorHasAssignedMismatch(consequence, partial);
}

export function compileConstraints(
  matrix: Pick<Matrix, "parameters" | "constraints">,
): CompiledConstraints {
  const rules = matrix.constraints;
  const checkers = rules.map(compileRule);

  const isValidRow = (values: Record<string, string>): boolean =>
    checkers.every((check) => check(values));

  const partialConsistent = (partial: Record<string, string>): boolean =>
    rules.every((rule) => !ruleForcesViolation(rule, partial));

  const findCompletion = (
    partial: Record<string, string>,
  ): Record<string, string> | undefined => {
    const completion: Record<string, string> = { ...partial };
    if (!partialConsistent(completion)) {
      return undefined;
    }
    const unassigned: MatrixParameter[] = matrix.parameters.filter(
      (parameter) => completion[parameter.name] === undefined,
    );

    const search = (index: number): boolean => {
      if (index === unassigned.length) {
        return isValidRow(completion);
      }
      const parameter = unassigned[index];
      if (parameter === undefined) {
        return isValidRow(completion);
      }
      for (const value of parameter.values) {
        completion[parameter.name] = value;
        if (partialConsistent(completion) && search(index + 1)) {
          return true;
        }
      }
      delete completion[parameter.name];
      return false;
    };

    return search(0) ? completion : undefined;
  };

  return {
    isValidRow,
    findCompletion,
    isExtendable: (partial) => findCompletion(partial) !== undefined,
  };
}
