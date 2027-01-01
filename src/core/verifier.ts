import { compileConstraints, type CompiledConstraints } from "./constraints.js";
import type {
  CoverageCertificate,
  CoverageStats,
  GenerationResult,
  InvalidCase,
  Matrix,
  TestCase,
  UncoveredTuple,
} from "./model.js";

export interface VerificationResult {
  stats: CoverageStats;
  certificate: CoverageCertificate;
}

interface ValidTuple {
  indices: number[];
  values: string[];
  key: string;
}

function combinations(items: number[], size: number): number[][] {
  const result: number[][] = [];
  const current: number[] = [];
  const visit = (start: number): void => {
    if (current.length === size) {
      result.push([...current]);
      return;
    }
    for (let index = start; index <= items.length - (size - current.length); index += 1) {
      const item = items[index];
      if (item === undefined) {
        continue;
      }
      current.push(item);
      visit(index + 1);
      current.pop();
    }
  };
  visit(0);
  return result;
}

function tupleKey(indices: number[], values: string[]): string {
  return `${indices.join(",")}|${JSON.stringify(values)}`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

type RowCheck =
  | { valid: true; values: Record<string, string> }
  | { valid: false; reason: string };

function checkRow(
  matrix: Matrix,
  engine: CompiledConstraints,
  row: unknown,
): RowCheck {
  if (row === null || typeof row !== "object" || Array.isArray(row)) {
    return { valid: false, reason: "case row must be an object" };
  }
  const record = row as Record<string, unknown>;
  const values: Record<string, string> = {};
  for (const parameter of matrix.parameters) {
    if (!(parameter.name in record) || record[parameter.name] === undefined) {
      return { valid: false, reason: `missing parameter '${parameter.name}'` };
    }
    const raw = record[parameter.name];
    if (typeof raw !== "string") {
      return {
        valid: false,
        reason: `unknown value ${JSON.stringify(raw)} for parameter '${parameter.name}'`,
      };
    }
    if (!parameter.values.includes(raw)) {
      return {
        valid: false,
        reason: `unknown value '${raw}' for parameter '${parameter.name}'`,
      };
    }
    values[parameter.name] = raw;
  }
  if (!engine.isValidRow(values)) {
    return { valid: false, reason: "constraint violation" };
  }
  return { valid: true, values };
}

export function verifyRows(
  matrix: Matrix,
  rows: ReadonlyArray<unknown>,
): VerificationResult {
  const engine = compileConstraints(matrix);
  const allIndices = matrix.parameters.map((_, index) => index);
  const subsetCombos = combinations(allIndices, matrix.strength);

  const validTuples: ValidTuple[] = [];
  const validKeys = new Set<string>();
  let excludedTuples = 0;

  for (const indices of subsetCombos) {
    const recurse = (position: number, values: string[]): void => {
      if (position === indices.length) {
        const partial: Record<string, string> = {};
        indices.forEach((paramIndex, offset) => {
          const parameter = matrix.parameters[paramIndex];
          const value = values[offset];
          if (parameter !== undefined && value !== undefined) {
            partial[parameter.name] = value;
          }
        });
        if (engine.isExtendable(partial)) {
          const key = tupleKey(indices, values);
          validKeys.add(key);
          validTuples.push({ indices, values: [...values], key });
        } else {
          excludedTuples += 1;
        }
        return;
      }
      const paramIndex = indices[position];
      const parameter = paramIndex === undefined ? undefined : matrix.parameters[paramIndex];
      if (parameter === undefined) {
        return;
      }
      for (const value of parameter.values) {
        values.push(value);
        recurse(position + 1, values);
        values.pop();
      }
    };
    recurse(0, []);
  }

  const covered = new Set<string>();
  const invalidCases: InvalidCase[] = [];

  rows.forEach((row, index) => {
    const checked = checkRow(matrix, engine, row);
    if (!checked.valid) {
      invalidCases.push({ index, reason: checked.reason });
      return;
    }
    for (const indices of subsetCombos) {
      const values: string[] = [];
      let complete = true;
      for (const paramIndex of indices) {
        const parameter = matrix.parameters[paramIndex];
        const value = parameter === undefined ? undefined : checked.values[parameter.name];
        if (value === undefined) {
          complete = false;
          break;
        }
        values.push(value);
      }
      if (!complete) {
        continue;
      }
      const key = tupleKey(indices, values);
      if (validKeys.has(key)) {
        covered.add(key);
      }
    }
  });

  const uncoveredTuples: UncoveredTuple[] = [];
  for (const tuple of validTuples) {
    if (!covered.has(tuple.key)) {
      uncoveredTuples.push({
        parameters: tuple.indices.map((index) => matrix.parameters[index]?.name ?? ""),
        values: tuple.values,
      });
    }
  }

  let cartesianProduct = 1;
  for (const parameter of matrix.parameters) {
    cartesianProduct *= parameter.values.length;
  }

  const generatedCases = rows.length;
  const totalValidTuples = validTuples.length;
  const coveredTuples = covered.size;
  const coveragePercent =
    totalValidTuples === 0 ? 100 : round2((coveredTuples / totalValidTuples) * 100);
  const reductionPercent =
    cartesianProduct === 0
      ? 0
      : round2((1 - generatedCases / cartesianProduct) * 100);

  const stats: CoverageStats = {
    cartesianProduct,
    generatedCases,
    reductionPercent,
    totalValidTuples,
    coveredTuples,
    coveragePercent,
    excludedTuples,
  };
  const certificate: CoverageCertificate = {
    verified: uncoveredTuples.length === 0 && invalidCases.length === 0,
    uncoveredTuples,
    invalidCases,
  };
  return { stats, certificate };
}

export function createGenerationResult(
  matrix: Matrix,
  cases: TestCase[],
): GenerationResult {
  const { stats, certificate } = verifyRows(
    matrix,
    cases.map((testCase) => testCase.values),
  );
  return {
    name: matrix.name,
    strength: matrix.strength,
    stats,
    cases,
    certificate,
  };
}
