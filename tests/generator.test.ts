import { describe, expect, it } from "vitest";
import { compileConstraints } from "../src/core/constraints.js";
import { generateCases } from "../src/core/generator.js";
import type { Matrix } from "../src/core/model.js";
import { validateMatrix } from "../src/core/validate.js";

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

function bruteForceValidRows(matrix: Matrix): Record<string, string>[] {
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

function tupleKey(indices: number[], values: string[]): string {
  return `${indices.join(",")}|${JSON.stringify(values)}`;
}

function tupleCoverage(
  matrix: Matrix,
  rows: Record<string, string>[],
): Set<string> {
  const allIndices = matrix.parameters.map((_, index) => index);
  const covered = new Set<string>();
  for (const row of rows) {
    for (const indices of combinations(allIndices, matrix.strength)) {
      const values: string[] = [];
      for (const index of indices) {
        const name = matrix.parameters[index]?.name;
        const value = name === undefined ? undefined : row[name];
        if (value === undefined) {
          values.length = 0;
          break;
        }
        values.push(value);
      }
      if (values.length === indices.length) {
        covered.add(tupleKey(indices, values));
      }
    }
  }
  return covered;
}

function assertCompleteValidRows(matrix: Matrix, rows: Record<string, string>[]): void {
  const engine = compileConstraints(matrix);
  for (const row of rows) {
    expect(Object.keys(row)).toEqual(matrix.parameters.map((parameter) => parameter.name));
    for (const parameter of matrix.parameters) {
      const value = row[parameter.name];
      expect(parameter.values).toContain(value);
    }
    expect(engine.isValidRow(row)).toBe(true);
  }
}

function assertCoversAllValidTuples(matrix: Matrix): number {
  const cases = generateCases(matrix);
  const rows = cases.map((testCase) => testCase.values);
  assertCompleteValidRows(matrix, rows);
  const validRows = bruteForceValidRows(matrix);
  const expected = tupleCoverage(matrix, validRows);
  const actual = tupleCoverage(matrix, rows);
  for (const key of expected) {
    expect(actual.has(key)).toBe(true);
  }
  for (const key of actual) {
    expect(expected.has(key)).toBe(true);
  }
  return cases.length;
}

const checkout = {
  parameters: {
    OS: ["Windows", "macOS", "Linux"],
    Browser: ["Chrome", "Firefox", "Safari"],
    Plan: ["Free", "Pro", "Enterprise"],
    Currency: ["USD", "VND"],
  },
};

describe("IPOG generator: coverage and constraints", () => {
  it("covers all valid pairs for 3x3x3x2 in at most 12 cases", () => {
    const matrix = validateMatrix(checkout);
    const count = assertCoversAllValidTuples(matrix);
    expect(count).toBeLessThanOrEqual(12);
    expect(count).toBeGreaterThan(0);
  });

  it("respects exclude rules and covers remaining valid pairs", () => {
    const matrix = validateMatrix({
      ...checkout,
      constraints: [
        { exclude: { OS: "Linux", Browser: "Safari" } },
        { exclude: { OS: "Windows", Browser: "Safari" } },
      ],
    });
    const cases = generateCases(matrix);
    for (const testCase of cases) {
      const { OS: os, Browser: browser } = testCase.values;
      expect(os === "Linux" && browser === "Safari").toBe(false);
      expect(os === "Windows" && browser === "Safari").toBe(false);
    }
    assertCoversAllValidTuples(matrix);
  });

  it("respects require implications and covers remaining valid pairs", () => {
    const matrix = validateMatrix({
      ...checkout,
      constraints: [{ require: { if: { Plan: "Free" }, then: { Currency: "USD" } } }],
    });
    const cases = generateCases(matrix);
    for (const testCase of cases) {
      if (testCase.values.Plan === "Free") {
        expect(testCase.values.Currency).toBe("USD");
      }
    }
    assertCoversAllValidTuples(matrix);
  });

  it("handles combined exclude and require constraints", () => {
    const matrix = validateMatrix({
      ...checkout,
      constraints: [
        { exclude: { OS: ["Linux", "Windows"], Browser: "Safari" } },
        { require: { if: { Plan: "Free" }, then: { Currency: "USD", Browser: "Chrome" } } },
      ],
    });
    assertCoversAllValidTuples(matrix);
  });

  it("covers all valid 3-tuples for strength 3", () => {
    const matrix = validateMatrix({
      strength: 3,
      parameters: {
        A: ["a1", "a2", "a3", "a4"],
        B: ["b1", "b2", "b3"],
        C: ["c1", "c2", "c3"],
        D: ["d1", "d2"],
      },
    });
    const count = assertCoversAllValidTuples(matrix);
    expect(count).toBeLessThan(72);
    expect(count).toBeGreaterThan(0);
  });

  it("covers all valid 3-tuples with constraints", () => {
    const matrix = validateMatrix({
      strength: 3,
      parameters: {
        A: ["a1", "a2", "a3"],
        B: ["b1", "b2", "b3"],
        C: ["c1", "c2", "c3"],
        D: ["d1", "d2"],
      },
      constraints: [
        { exclude: { A: "a1", B: "b1" } },
        { require: { if: { C: "c3" }, then: { D: "d2" } } },
      ],
    });
    assertCoversAllValidTuples(matrix);
  });

  it("returns no cases when constraints eliminate every full row", () => {
    const matrix = validateMatrix({
      parameters: { OS: ["A", "B"], Browser: ["C", "D"] },
      constraints: [{ exclude: { OS: "A" } }, { exclude: { OS: "B" } }],
    });
    const cases = generateCases(matrix);
    expect(cases).toEqual([]);
  });

  it("keeps output columns in declaration order despite domain-size sorting", () => {
    const matrix = validateMatrix({
      parameters: { Small: ["s"], Big: ["1", "2", "3"] },
    });
    const cases = generateCases(matrix);
    expect(cases.length).toBeGreaterThan(0);
    for (const testCase of cases) {
      expect(Object.keys(testCase.values)).toEqual(["Small", "Big"]);
    }
  });

  it("is deterministic across repeated runs", () => {
    const matrix = validateMatrix({
      ...checkout,
      constraints: [{ require: { if: { Plan: "Free" }, then: { Currency: "USD" } } }],
    });
    const first = JSON.stringify(generateCases(matrix));
    const second = JSON.stringify(generateCases(validateMatrix({
      ...checkout,
      constraints: [{ require: { if: { Plan: "Free" }, then: { Currency: "USD" } } }],
    })));
    expect(first).toBe(second);
  });

  it("assigns sequential ids starting at 1", () => {
    const cases = generateCases(validateMatrix(checkout));
    expect(cases.map((testCase) => testCase.id)).toEqual(cases.map((_, index) => index + 1));
  });
});
