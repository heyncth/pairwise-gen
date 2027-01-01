import type { Matrix, TestCase } from "./model.js";

function cartesian(parameters: Matrix["parameters"]): Record<string, string>[] {
  let rows: Record<string, string>[] = [{}];
  for (const parameter of parameters) {
    const next: Record<string, string>[] = [];
    for (const row of rows) {
      for (const value of parameter.values) {
        next.push({ ...row, [parameter.name]: value });
      }
    }
    rows = next;
  }
  return rows;
}

export function generateCases(matrix: Matrix): TestCase[] {
  if (matrix.constraints.length > 0) {
    throw new Error("generator: constraints are not implemented yet (tracer bullet)");
  }
  if (matrix.parameters.length !== matrix.strength) {
    throw new Error("generator: only strength == parameter count is implemented (tracer bullet)");
  }
  return cartesian(matrix.parameters).map((values, index) => ({ id: index + 1, values }));
}
