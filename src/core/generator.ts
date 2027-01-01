import { compileConstraints, type CompiledConstraints } from "./constraints.js";
import type { Matrix, TestCase } from "./model.js";

interface Row {
  cells: (string | undefined)[];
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

function cellsToRecord(matrix: Matrix, cells: (string | undefined)[]): Record<string, string> {
  const record: Record<string, string> = {};
  matrix.parameters.forEach((parameter, index) => {
    const value = cells[index];
    if (value !== undefined) {
      record[parameter.name] = value;
    }
  });
  return record;
}

function valuesForIndices(cells: (string | undefined)[], indices: number[]): string[] | undefined {
  const values: string[] = [];
  for (const index of indices) {
    const value = cells[index];
    if (value === undefined) {
      return undefined;
    }
    values.push(value);
  }
  return values;
}

function assignedIndices(cells: (string | undefined)[]): number[] {
  const indices: number[] = [];
  cells.forEach((value, index) => {
    if (value !== undefined) {
      indices.push(index);
    }
  });
  return indices;
}

export function generateCases(matrix: Matrix): TestCase[] {
  const parameterCount = matrix.parameters.length;
  const strength = matrix.strength;
  const engine: CompiledConstraints = compileConstraints(matrix);
  const processingOrder = matrix.parameters
    .map((_, index) => index)
    .sort((a, b) => {
      const sizeA = matrix.parameters[a]?.values.length ?? 0;
      const sizeB = matrix.parameters[b]?.values.length ?? 0;
      return sizeB - sizeA || a - b;
    });
  const covered = new Set<string>();
  const rows: Row[] = [];

  const isExtendable = (cells: (string | undefined)[]): boolean =>
    engine.isExtendable(cellsToRecord(matrix, cells));

  const markTuplesWith = (cells: (string | undefined)[], paramIndex: number): void => {
    const assigned = assignedIndices(cells);
    const others = assigned.filter((index) => index !== paramIndex);
    for (const combo of combinations(others, strength - 1)) {
      const indices = [...combo, paramIndex].sort((a, b) => a - b);
      const values = valuesForIndices(cells, indices);
      if (values !== undefined) {
        covered.add(tupleKey(indices, values));
      }
    }
  };

  const countNewTuples = (
    cells: (string | undefined)[],
    paramIndex: number,
  ): number => {
    const assigned = assignedIndices(cells);
    const others = assigned.filter((index) => index !== paramIndex);
    let count = 0;
    for (const combo of combinations(others, strength - 1)) {
      const indices = [...combo, paramIndex].sort((a, b) => a - b);
      const values = valuesForIndices(cells, indices);
      if (values !== undefined && !covered.has(tupleKey(indices, values))) {
        count += 1;
      }
    }
    return count;
  };

  const chooseValue = (cells: (string | undefined)[], paramIndex: number): string | undefined => {
    const parameter = matrix.parameters[paramIndex];
    if (parameter === undefined) {
      return undefined;
    }
    let bestValue: string | undefined;
    let bestCount = -1;
    for (const value of parameter.values) {
      cells[paramIndex] = value;
      if (isExtendable(cells)) {
        const count = countNewTuples(cells, paramIndex);
        if (count > bestCount) {
          bestCount = count;
          bestValue = value;
        }
      }
      cells[paramIndex] = undefined;
    }
    return bestValue;
  };

  const seedParameters = processingOrder.slice(0, strength);
  const seedCells: (string | undefined)[] = new Array(parameterCount).fill(undefined);
  const seedRecurse = (position: number): void => {
    if (position === seedParameters.length) {
      if (isExtendable(seedCells)) {
        rows.push({ cells: [...seedCells] });
        const indices = [...seedParameters].sort((a, b) => a - b);
        const values = valuesForIndices(seedCells, indices);
        if (values !== undefined) {
          covered.add(tupleKey(indices, values));
        }
      }
      return;
    }
    const paramIndex = seedParameters[position];
    const parameter = paramIndex === undefined ? undefined : matrix.parameters[paramIndex];
    if (paramIndex === undefined || parameter === undefined) {
      return;
    }
    for (const value of parameter.values) {
      seedCells[paramIndex] = value;
      seedRecurse(position + 1);
    }
    seedCells[paramIndex] = undefined;
  };
  seedRecurse(0);

  for (let position = strength; position < processingOrder.length; position += 1) {
    const paramIndex = processingOrder[position];
    if (paramIndex === undefined) {
      continue;
    }
    const surviving: Row[] = [];
    for (const row of rows) {
      const value = chooseValue(row.cells, paramIndex);
      if (value === undefined) {
        continue;
      }
      row.cells[paramIndex] = value;
      markTuplesWith(row.cells, paramIndex);
      surviving.push(row);
    }
    rows.length = 0;
    rows.push(...surviving);
  }

  const enumerateUncoveredValidTuples = (): ValidTuple[] => {
    const allIndices = matrix.parameters.map((_, index) => index);
    const tuples: ValidTuple[] = [];
    for (const indices of combinations(allIndices, strength)) {
      const recurse = (position: number, values: string[]): void => {
        if (position === indices.length) {
          const key = tupleKey(indices, values);
          if (covered.has(key)) {
            return;
          }
          const partial: Record<string, string> = {};
          indices.forEach((paramIndex, offset) => {
            const parameter = matrix.parameters[paramIndex];
            const value = values[offset];
            if (parameter !== undefined && value !== undefined) {
              partial[parameter.name] = value;
            }
          });
          if (engine.isExtendable(partial)) {
            tuples.push({ indices, values: [...values], key });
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
  };

  for (const tuple of enumerateUncoveredValidTuples()) {
    if (covered.has(tuple.key)) {
      continue;
    }
    const cells: (string | undefined)[] = new Array(parameterCount).fill(undefined);
    tuple.indices.forEach((paramIndex, offset) => {
      const value = tuple.values[offset];
      if (value !== undefined) {
        cells[paramIndex] = value;
      }
    });
    if (!isExtendable(cells)) {
      continue;
    }
    covered.add(tuple.key);
    const remaining = processingOrder.filter((index) => cells[index] === undefined);
    for (const paramIndex of remaining) {
      const value = chooseValue(cells, paramIndex);
      if (value === undefined) {
        throw new Error(
          `generator: no extendable value for parameter '${matrix.parameters[paramIndex]?.name ?? paramIndex}'`,
        );
      }
      cells[paramIndex] = value;
      markTuplesWith(cells, paramIndex);
    }
    rows.push({ cells });
  }

  return rows.map((row, index) => {
    const values: Record<string, string> = {};
    matrix.parameters.forEach((parameter, paramIndex) => {
      const value = row.cells[paramIndex];
      if (value === undefined) {
        throw new Error(`generator: incomplete row for parameter '${parameter.name}'`);
      }
      values[parameter.name] = value;
    });
    return { id: index + 1, values };
  });
}
