import { compileConstraints } from "../src/core/constraints.js";
import type { Matrix } from "../src/core/model.js";

export function combinations(items: number[], size: number): number[][] {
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

export function tupleKey(indices: number[], values: string[]): string {
  return `${indices.join(",")}|${JSON.stringify(values)}`;
}

export interface OracleTuple {
  indices: number[];
  parameters: string[];
  values: string[];
  key: string;
}

export function bruteForceValidRows(matrix: Matrix): Record<string, string>[] {
  const engine = compileConstraints(matrix);
  const rows: Record<string, string>[] = [];
  const current: Record<string, string> = {};
  const recurse = (index: number): void => {
    if (index === matrix.parameters.length) {
      if (engine.isValidRow(current)) {
        rows.push({ ...current });
      }
      return;
    }
    const parameter = matrix.parameters[index];
    if (parameter === undefined) {
      return;
    }
    for (const value of parameter.values) {
      current[parameter.name] = value;
      recurse(index + 1);
    }
  };
  recurse(0);
  return rows;
}

export function validTupleKeySet(matrix: Matrix): Set<string> {
  const rows = bruteForceValidRows(matrix);
  const allIndices = matrix.parameters.map((_, index) => index);
  const keys = new Set<string>();
  for (const indices of combinations(allIndices, matrix.strength)) {
    for (const row of rows) {
      const names = indices.map((index) => matrix.parameters[index]?.name ?? "");
      const values = names.map((name) => row[name] ?? "");
      keys.add(tupleKey(indices, values));
    }
  }
  return keys;
}

export function enumerateBruteValidTuples(matrix: Matrix): OracleTuple[] {
  const validKeys = validTupleKeySet(matrix);
  const allIndices = matrix.parameters.map((_, index) => index);
  const tuples: OracleTuple[] = [];
  for (const indices of combinations(allIndices, matrix.strength)) {
    const names = indices.map((index) => matrix.parameters[index]?.name ?? "");
    const recurse = (position: number, values: string[]): void => {
      if (position === indices.length) {
        const key = tupleKey(indices, values);
        if (validKeys.has(key)) {
          tuples.push({ indices, parameters: names, values: [...values], key });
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
  return tuples;
}

export function coveredTupleKeys(matrix: Matrix, rows: Record<string, string>[]): Set<string> {
  const allIndices = matrix.parameters.map((_, index) => index);
  const keys = new Set<string>();
  for (const row of rows) {
    for (const indices of combinations(allIndices, matrix.strength)) {
      const names = indices.map((index) => matrix.parameters[index]?.name ?? "");
      const values: string[] = [];
      let complete = true;
      for (const name of names) {
        const value = row[name];
        if (value === undefined) {
          complete = false;
          break;
        }
        values.push(value);
      }
      if (complete) {
        keys.add(tupleKey(indices, values));
      }
    }
  }
  return keys;
}
