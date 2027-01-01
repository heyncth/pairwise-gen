import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CliError, loadMatrixFile } from "../src/cli/load.js";
import { MatrixValidationError, validateMatrix } from "../src/core/validate.js";

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "pairgen-validate-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const validInput = {
  name: "checkout",
  parameters: { OS: ["Windows", "Linux"], Browser: ["Chrome", "Firefox"] },
};

function expectValidation(fn: () => unknown, fieldPattern?: RegExp | string): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(MatrixValidationError);
    if (fieldPattern !== undefined) {
      expect((error as MatrixValidationError).field).toMatch(fieldPattern);
    }
    return;
  }
  throw new Error("expected MatrixValidationError");
}

describe("input validation: parameters and strength", () => {
  it("accepts valid input and applies defaults", () => {
    const matrix = validateMatrix(validInput);
    expect(matrix.name).toBe("checkout");
    expect(matrix.strength).toBe(2);
    expect(matrix.parameters.map((parameter) => parameter.name)).toEqual(["OS", "Browser"]);
    expect(matrix.constraints).toEqual([]);
  });

  it("defaults name to matrix", () => {
    expect(validateMatrix({ parameters: { OS: ["A", "B"], Browser: ["C", "D"] } }).name).toBe("matrix");
  });

  it("rejects non-object input", () => {
    expectValidation(() => validateMatrix(null), "input");
    expectValidation(() => validateMatrix([]), "input");
    expectValidation(() => validateMatrix("matrix"), "input");
  });

  it("rejects unknown top-level keys", () => {
    expectValidation(() => validateMatrix({ ...validInput, strengths: 2 }), "strengths");
  });

  it("rejects empty parameters and empty domains", () => {
    expectValidation(() => validateMatrix({ parameters: {} }), "parameters");
    expectValidation(() => validateMatrix({ parameters: { OS: [] } }), "parameters.OS");
    expectValidation(() => validateMatrix({ parameters: { OS: ["A"], Browser: [] } }), "parameters.Browser");
  });

  it("rejects empty parameter names", () => {
    expectValidation(() => validateMatrix({ parameters: { "": ["A"], Browser: ["C", "D"] } }), "parameters");
  });

  it("rejects non-string, empty, and duplicate values", () => {
    expectValidation(() => validateMatrix({ parameters: { OS: [1] } }), "parameters.OS");
    expectValidation(() => validateMatrix({ parameters: { OS: [""] } }), "parameters.OS");
    expectValidation(() => validateMatrix({ parameters: { OS: ["A", "A"] } }), "parameters.OS");
    expectValidation(() => validateMatrix({ parameters: { OS: [true] } }), "parameters.OS");
  });

  it("rejects invalid strength values", () => {
    expectValidation(() => validateMatrix({ ...validInput, strength: 1 }), "strength");
    expectValidation(() => validateMatrix({ ...validInput, strength: 2.5 }), "strength");
    expectValidation(() => validateMatrix({ ...validInput, strength: 3 }), "strength");
    expectValidation(() => validateMatrix({ ...validInput, strength: "2" }), "strength");
  });

  it("rejects fewer parameters than strength", () => {
    expectValidation(
      () => validateMatrix({ parameters: { OS: ["A"], Browser: ["C"] }, strength: 3 }),
      "strength",
    );
  });

  it("uses CLI strength override in place of input strength", () => {
    expect(validateMatrix(validInput, 2).strength).toBe(2);
    expectValidation(() => validateMatrix(validInput, 3), "strength");
    expectValidation(() => validateMatrix(validInput, Number.NaN), "strength");
    const matrix = validateMatrix(
      { parameters: { A: ["1"], B: ["2"], C: ["3"] }, strength: 2 },
      3,
    );
    expect(matrix.strength).toBe(3);
  });
});

describe("input validation: constraints", () => {
  const parameters = {
    OS: ["Windows", "Linux"],
    Browser: ["Chrome", "Safari"],
    Plan: ["Free", "Pro"],
    Currency: ["USD", "VND"],
  };
  const base = { parameters };

  it("accepts exclude and require rules and normalizes them", () => {
    const matrix = validateMatrix({
      ...base,
      constraints: [
        { exclude: { OS: "Linux", Browser: "Safari" } },
        { exclude: { Browser: ["Safari", "Chrome"] } },
        { require: { if: { Plan: "Free" }, then: { Currency: "USD" } } },
      ],
    });
    expect(matrix.constraints).toEqual([
      { exclude: { OS: "Linux", Browser: "Safari" } },
      { exclude: { Browser: ["Safari", "Chrome"] } },
      { require: { if: { Plan: "Free" }, then: { Currency: "USD" } } },
    ]);
  });

  it("accepts empty constraints list", () => {
    expect(validateMatrix({ ...base, constraints: [] }).constraints).toEqual([]);
  });

  it("rejects non-array constraints", () => {
    expectValidation(() => validateMatrix({ ...base, constraints: {} }), "constraints");
  });

  it("rejects malformed rule structures", () => {
    expectValidation(() => validateMatrix({ ...base, constraints: ["x"] }), "constraints[0]");
    expectValidation(() => validateMatrix({ ...base, constraints: [{}] }), "constraints[0]");
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ foo: {} }] }),
      "constraints[0]",
    );
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ exclude: {}, extra: {} }] }),
      "constraints[0]",
    );
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ exclude: {} }] }),
      "constraints[0].exclude",
    );
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ require: { if: {} } }] }),
      "constraints[0].require",
    );
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ require: { if: { Plan: "Free" }, then: {}, x: {} } }] }),
      "constraints[0].require",
    );
  });

  it("rejects unknown parameter and value references", () => {
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ exclude: { OSX: "Linux" } }] }),
      "constraints[0].exclude.OSX",
    );
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ exclude: { OS: "BeOS" } }] }),
      "constraints[0].exclude.OS",
    );
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ exclude: { OS: ["Linux", "BeOS"] } }] }),
      "constraints[0].exclude.OS",
    );
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ require: { if: { Nope: "x" }, then: { Currency: "USD" } } }] }),
      "constraints[0].require.if.Nope",
    );
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ require: { if: { Plan: "Free" }, then: { Currency: "EUR" } } }] }),
      "constraints[0].require.then.Currency",
    );
  });

  it("rejects bad selector value types and empty arrays", () => {
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ exclude: { OS: 1 } }] }),
      "constraints[0].exclude.OS",
    );
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ exclude: { OS: [] } }] }),
      "constraints[0].exclude.OS",
    );
    expectValidation(
      () => validateMatrix({ ...base, constraints: [{ exclude: { OS: [1] } }] }),
      "constraints[0].exclude.OS",
    );
  });
});

describe("file loading", () => {
  it("loads YAML and JSON into equal validated matrices", () => {
    const dir = tempDir();
    const yamlPath = join(dir, "matrix.yaml");
    const jsonPath = join(dir, "matrix.json");
    writeFileSync(
      yamlPath,
      [
        "name: checkout",
        "strength: 2",
        "parameters:",
        "  OS: [Windows, Linux]",
        "  Browser: [Chrome, Firefox]",
        "constraints:",
        "  - exclude: { OS: Linux, Browser: Firefox }",
        "  - require:",
        "      if: { OS: Windows }",
        "      then: { Browser: Chrome }",
        "",
      ].join("\n"),
    );
    writeFileSync(
      jsonPath,
      JSON.stringify({
        name: "checkout",
        strength: 2,
        parameters: { OS: ["Windows", "Linux"], Browser: ["Chrome", "Firefox"] },
        constraints: [
          { exclude: { OS: "Linux", Browser: "Firefox" } },
          { require: { if: { OS: "Windows" }, then: { Browser: "Chrome" } } },
        ],
      }),
    );
    const fromYaml = validateMatrix(loadMatrixFile(yamlPath));
    const fromJson = validateMatrix(loadMatrixFile(jsonPath));
    expect(fromYaml).toEqual(fromJson);
    expect(fromYaml.constraints).toHaveLength(2);
  });

  it("maps malformed files to CliError", () => {
    const dir = tempDir();
    const badYaml = join(dir, "bad.yaml");
    const badJson = join(dir, "bad.json");
    writeFileSync(badYaml, "name: [unclosed\n");
    writeFileSync(badJson, "{ not json");
    expect(() => loadMatrixFile(badYaml)).toThrow(CliError);
    expect(() => loadMatrixFile(badJson)).toThrow(CliError);
    expect(() => loadMatrixFile(join(dir, "missing.yaml"))).toThrow(CliError);
  });
});
