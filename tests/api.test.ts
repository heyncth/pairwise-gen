import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  generatePairwise,
  verifyCoverage,
  MatrixValidationError,
} from "../src/index.js";
import type { CaseInput, GenerationResult, MatrixInput } from "../src/index.js";

const require = createRequire(import.meta.url);

const checkout: MatrixInput = {
  parameters: {
    OS: ["Windows", "macOS", "Linux"],
    Browser: ["Chrome", "Firefox", "Safari"],
    Plan: ["Free", "Pro", "Enterprise"],
    Currency: ["USD", "VND"],
  },
  constraints: [{ require: { if: { Plan: "Free" }, then: { Currency: "USD" } } }],
};

describe("public library API", () => {
  it("generatePairwise returns cases, stats, and a verified certificate", () => {
    const result: GenerationResult = generatePairwise(checkout);
    expect(result.name).toBe("matrix");
    expect(result.strength).toBe(2);
    expect(result.cases.length).toBeGreaterThan(0);
    expect(result.cases.length).toBeLessThanOrEqual(12);
    expect(result.stats.generatedCases).toBe(result.cases.length);
    expect(result.stats.coveragePercent).toBe(100);
    expect(result.certificate).toEqual({
      verified: true,
      uncoveredTuples: [],
      invalidCases: [],
    });
  });

  it("throws MatrixValidationError on invalid MatrixInput", () => {
    let caught: unknown;
    try {
      generatePairwise({ parameters: { A: [] } });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(MatrixValidationError);
    expect((caught as MatrixValidationError).field).toBe("parameters.A");
    expect(() => verifyCoverage({ strength: 1, parameters: { A: ["a"] } }, [])).toThrow(
      MatrixValidationError,
    );
  });

  it("does not mutate input objects", () => {
    const input: MatrixInput = JSON.parse(JSON.stringify(checkout)) as MatrixInput;
    const before = JSON.stringify(input);
    generatePairwise(input);
    expect(JSON.stringify(input)).toBe(before);

    const result = generatePairwise(input);
    const cases = result.cases.map((testCase) => ({ ...testCase.values }));
    const casesBefore = JSON.stringify(cases);
    verifyCoverage(input, cases);
    expect(JSON.stringify(cases)).toBe(casesBefore);
    expect(JSON.stringify(input)).toBe(before);
  });

  it("verifyCoverage accepts generated {id, values} entries and plain parameter maps", () => {
    const result = generatePairwise(checkout);
    const wrapped: CaseInput[] = result.cases.map((testCase) => ({
      id: testCase.id,
      values: { ...testCase.values },
    }));
    const plain: CaseInput[] = result.cases.map((testCase) => ({ ...testCase.values }));
    expect(verifyCoverage(checkout, wrapped)).toEqual({
      verified: true,
      uncoveredTuples: [],
      invalidCases: [],
    });
    expect(verifyCoverage(checkout, plain)).toEqual(verifyCoverage(checkout, wrapped));
  });

  it("verifyCoverage reports incomplete suites", () => {
    const result = generatePairwise(checkout);
    const cases = result.cases.map((testCase) => ({ ...testCase.values }));
    const certificate = verifyCoverage(checkout, cases.slice(0, -1));
    expect(certificate.verified).toBe(false);
    expect(certificate.uncoveredTuples.length).toBeGreaterThan(0);
    expect(certificate.invalidCases).toEqual([]);
  });

  it("disambiguates a wrapped values object from a parameter named 'values'", () => {
    const input: MatrixInput = {
      parameters: { values: ["x", "y"], Other: ["p", "q"] },
    };
    const result = generatePairwise(input);
    const wrapped: CaseInput[] = result.cases.map((testCase) => ({
      id: testCase.id,
      values: { ...testCase.values },
    }));
    const plain: CaseInput[] = result.cases.map((testCase) => ({ ...testCase.values }));
    expect(verifyCoverage(input, wrapped).verified).toBe(true);
    expect(verifyCoverage(input, plain).verified).toBe(true);
  });

  it("classifies structurally invalid case rows instead of throwing", () => {
    const input: MatrixInput = { parameters: { A: ["a1", "a2"], B: ["b1", "b2"] } };
    const cases = [{ A: "a1" }, "not-an-object", null] as unknown as CaseInput[];
    const certificate = verifyCoverage(input, cases);
    expect(certificate.verified).toBe(false);
    expect(certificate.invalidCases).toEqual([
      { index: 0, reason: "missing parameter 'B'" },
      { index: 1, reason: "case row must be an object" },
      { index: 2, reason: "case row must be an object" },
    ]);
  });

  it("ships working ESM and CJS builds with matching output", async () => {
    const esm = (await import(
      pathToFileURL(path.resolve("dist/index.js")).href
    )) as typeof import("../src/index.js");
    const cjs = require(path.resolve("dist/index.cjs")) as typeof import("../src/index.js");
    for (const api of [esm, cjs]) {
      expect(typeof api.generatePairwise).toBe("function");
      expect(typeof api.verifyCoverage).toBe("function");
      expect(typeof api.MatrixValidationError).toBe("function");
    }
    const fromEsm = esm.generatePairwise(checkout);
    const fromCjs = cjs.generatePairwise(checkout);
    expect(fromCjs).toEqual(fromEsm);
    expect(cjs.verifyCoverage(checkout, fromCjs.cases)).toEqual(fromEsm.certificate);
  });

  it("emits type declarations describing the public API", () => {
    const dts = readFileSync(path.resolve("dist/index.d.ts"), "utf8");
    for (const name of [
      "generatePairwise",
      "verifyCoverage",
      "MatrixValidationError",
      "GenerationResult",
      "MatrixInput",
      "CaseInput",
    ]) {
      expect(dts).toContain(name);
    }
  });

  it("typechecks a TypeScript consumer against emitted declarations", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "pairgen-types-"));
    try {
      const dtsPath = path.resolve("dist/index.d.ts").replace(/\\/g, "/");
      writeFileSync(
        path.join(dir, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: {
            strict: true,
            noEmit: true,
            target: "ES2022",
            module: "NodeNext",
            moduleResolution: "NodeNext",
            skipLibCheck: true,
            baseUrl: ".",
            paths: { "pairwise-gen": [dtsPath] },
          },
          include: ["consumer.ts"],
        }),
      );
      writeFileSync(
        path.join(dir, "consumer.ts"),
        [
          'import { generatePairwise, verifyCoverage, MatrixValidationError } from "pairwise-gen";',
          'import type { MatrixInput, GenerationResult, CoverageCertificate, CaseInput } from "pairwise-gen";',
          'const input: MatrixInput = { parameters: { A: ["a", "b"], B: ["c", "d"] } };',
          "const result: GenerationResult = generatePairwise(input);",
          "const cases: CaseInput[] = result.cases;",
          "const certificate: CoverageCertificate = verifyCoverage(input, cases);",
          'if (!certificate.verified) { throw new MatrixValidationError("certificate", "unverified"); }',
          "",
        ].join("\n"),
      );
      const tscPath = path.resolve("node_modules/typescript/bin/tsc");
      const run = spawnSync(
        process.execPath,
        [tscPath, "--noEmit", "-p", path.join(dir, "tsconfig.json")],
        { encoding: "utf8" },
      );
      expect(run.status, run.stdout + run.stderr).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
