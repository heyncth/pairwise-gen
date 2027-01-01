import { describe, expect, it } from "vitest";
import { formatTable } from "../src/core/formatters/table.js";
import { generateCases } from "../src/core/generator.js";
import { MatrixValidationError, validateMatrix } from "../src/core/validate.js";

describe("tracer bullet", () => {
  it("generates the cartesian rows for a 2-parameter matrix", () => {
    const matrix = validateMatrix({
      parameters: { OS: ["Windows", "Linux"], Browser: ["Chrome", "Firefox"] },
    });
    const cases = generateCases(matrix);
    expect(cases).toHaveLength(4);
    expect(cases[0]).toEqual({ id: 1, values: { OS: "Windows", Browser: "Chrome" } });
    expect(cases[3]).toEqual({ id: 4, values: { OS: "Linux", Browser: "Firefox" } });
  });

  it("formats a deterministic table in declaration order", () => {
    const matrix = validateMatrix({
      parameters: { OS: ["Windows", "Linux"], Browser: ["Chrome", "Firefox"] },
    });
    const table = formatTable(matrix.parameters, generateCases(matrix));
    expect(table).toBe(
      [
        "OS      Browser",
        "------- -------",
        "Windows Chrome",
        "Windows Firefox",
        "Linux   Chrome",
        "Linux   Firefox",
        "",
      ].join("\n"),
    );
  });

  it("rejects invalid schema with a field name", () => {
    expect(() => validateMatrix({ parameters: {} })).toThrow(MatrixValidationError);
    expect(() => validateMatrix({ parameters: { OS: [] } })).toThrow(/OS/);
    expect(() => validateMatrix({ strengths: 2, parameters: { OS: ["A"] } })).toThrow(/strengths/);
  });
});
