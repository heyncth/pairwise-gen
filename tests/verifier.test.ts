import { describe, expect, it } from "vitest";
import { generateCases } from "../src/core/generator.js";
import type { Matrix } from "../src/core/model.js";
import { validateMatrix } from "../src/core/validate.js";
import { createGenerationResult, verifyRows } from "../src/core/verifier.js";
import {
  coveredTupleKeys,
  enumerateBruteValidTuples,
  type OracleTuple,
  validTupleKeySet,
} from "./oracle.js";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function expectCompleteGeneration(matrix: Matrix, maxCases?: number): ReturnType<typeof generateCases> {
  const cases = generateCases(matrix);
  const result = createGenerationResult(matrix, cases);
  const oracleTuples = enumerateBruteValidTuples(matrix);
  const cartesian = matrix.parameters.reduce(
    (product, parameter) => product * parameter.values.length,
    1,
  );

  expect(result.name).toBe(matrix.name);
  expect(result.strength).toBe(matrix.strength);
  expect(result.stats.totalValidTuples).toBe(oracleTuples.length);
  expect(result.stats.coveredTuples).toBe(oracleTuples.length);
  expect(result.stats.coveragePercent).toBe(100);
  expect(result.stats.generatedCases).toBe(cases.length);
  expect(result.stats.cartesianProduct).toBe(cartesian);
  expect(result.stats.reductionPercent).toBe(
    round2((1 - cases.length / cartesian) * 100),
  );
  expect(result.certificate).toEqual({
    verified: true,
    uncoveredTuples: [],
    invalidCases: [],
  });
  if (maxCases !== undefined) {
    expect(cases.length).toBeLessThanOrEqual(maxCases);
  }
  return cases;
}

const checkout = {
  parameters: {
    OS: ["Windows", "macOS", "Linux"],
    Browser: ["Chrome", "Firefox", "Safari"],
    Plan: ["Free", "Pro", "Enterprise"],
    Currency: ["USD", "VND"],
  },
};

describe("independent verifier, stats, certificate", () => {
  it("verifies the unconstrained 3x3x3x2 fixture and computes stats formulas", () => {
    const matrix = validateMatrix(checkout);
    const cases = expectCompleteGeneration(matrix, 12);
    const result = createGenerationResult(matrix, cases);
    expect(result.stats.cartesianProduct).toBe(54);
    expect(result.stats.totalValidTuples).toBe(45);
    expect(result.stats.excludedTuples).toBe(0);
  });

  it("counts excluded tuples against brute-force for exclude constraints", () => {
    const matrix = validateMatrix({
      ...checkout,
      constraints: [
        { exclude: { OS: "Linux", Browser: "Safari" } },
        { exclude: { OS: "Windows", Browser: "Safari" } },
      ],
    });
    expectCompleteGeneration(matrix, 12);
    const result = createGenerationResult(matrix, generateCases(matrix));
    const oracleValid = validTupleKeySet(matrix).size;
    expect(result.stats.totalValidTuples).toBe(oracleValid);
    expect(result.stats.excludedTuples).toBe(45 - oracleValid);
    expect(result.stats.excludedTuples).toBe(2);
  });

  it("counts excluded tuples against brute-force for require constraints", () => {
    const matrix = validateMatrix({
      ...checkout,
      constraints: [{ require: { if: { Plan: "Free" }, then: { Currency: "USD" } } }],
    });
    expectCompleteGeneration(matrix, 12);
    const result = createGenerationResult(matrix, generateCases(matrix));
    const oracleValid = validTupleKeySet(matrix).size;
    expect(result.stats.totalValidTuples).toBe(oracleValid);
    expect(result.stats.excludedTuples).toBe(45 - oracleValid);
  });

  it("verifies a constrained 3-way fixture", () => {
    const matrix = validateMatrix({
      strength: 3,
      parameters: {
        A: ["a1", "a2", "a3", "a4"],
        B: ["b1", "b2", "b3"],
        C: ["c1", "c2", "c3"],
        D: ["d1", "d2"],
      },
      constraints: [
        { exclude: { A: "a1", B: "b1" } },
        { require: { if: { C: "c3" }, then: { D: "d2" } } },
      ],
    });
    expectCompleteGeneration(matrix, 72);
  });

  it("handles all-rows-excluded edge with totalValidTuples 0 and coverage 100", () => {
    const matrix = validateMatrix({
      parameters: { OS: ["A", "B"], Browser: ["C", "D"] },
      constraints: [{ exclude: { OS: "A" } }, { exclude: { OS: "B" } }],
    });
    const cases = generateCases(matrix);
    expect(cases).toEqual([]);
    const result = createGenerationResult(matrix, cases);
    expect(result.stats).toMatchObject({
      cartesianProduct: 4,
      generatedCases: 0,
      totalValidTuples: 0,
      coveredTuples: 0,
      coveragePercent: 100,
      excludedTuples: 4,
    });
    expect(result.stats.reductionPercent).toBe(100);
    expect(result.certificate).toEqual({
      verified: true,
      uncoveredTuples: [],
      invalidCases: [],
    });
  });

  it("reports exact uncovered tuples on a hand-built truncated suite in enumeration order", () => {
    const matrix = validateMatrix(checkout);
    const rows = [
      { OS: "Windows", Browser: "Chrome", Plan: "Free", Currency: "USD" },
    ];
    const report = verifyRows(matrix, rows);
    const oracleTuples: OracleTuple[] = enumerateBruteValidTuples(matrix);
    const covered = coveredTupleKeys(matrix, rows);
    const expected = oracleTuples
      .filter((tuple) => !covered.has(tuple.key))
      .map((tuple) => ({ parameters: tuple.parameters, values: tuple.values }));
    expect(report.certificate.verified).toBe(false);
    expect(report.certificate.invalidCases).toEqual([]);
    expect(report.certificate.uncoveredTuples).toEqual(expected);
    expect(report.certificate.uncoveredTuples.length).toBe(45 - 6);
    expect(report.stats.coveredTuples).toBe(6);
    expect(report.stats.totalValidTuples).toBe(45);
    expect(report.stats.coveragePercent).toBe(round2((6 / 45) * 100));
    expect(report.stats.generatedCases).toBe(1);
  });

  it("classifies missing, unknown, and constraint-violating rows as invalid and covers nothing for them", () => {
    const matrix = validateMatrix({
      ...checkout,
      constraints: [
        { exclude: { OS: "Linux", Browser: "Safari" } },
        { exclude: { OS: "Windows", Browser: "Safari" } },
      ],
    });
    const rows = [
      { OS: "Windows", Browser: "Chrome", Plan: "Free", Currency: "USD" },
      { OS: "macOS", Browser: "Chrome", Currency: "USD" },
      { OS: "Windows", Browser: "Firefox", Plan: "Pro", Currency: "EUR" },
      { OS: "Linux", Browser: "Safari", Plan: "Pro", Currency: "USD" },
    ];
    const report = verifyRows(matrix, rows);
    expect(report.certificate.verified).toBe(false);
    expect(report.certificate.invalidCases).toEqual([
      { index: 1, reason: "missing parameter 'Plan'" },
      { index: 2, reason: "unknown value 'EUR' for parameter 'Currency'" },
      { index: 3, reason: "constraint violation" },
    ]);
    expect(report.stats.generatedCases).toBe(4);
    expect(report.stats.totalValidTuples).toBe(43);
    expect(report.stats.excludedTuples).toBe(2);
    expect(report.stats.coveredTuples).toBe(6);
    expect(report.stats.coveragePercent).toBe(round2((6 / 43) * 100));
    expect(report.stats.coveragePercent).toBe(13.95);
    expect(report.certificate.uncoveredTuples.length).toBe(43 - 6);
  });

  it("covers nothing when every row is invalid", () => {
    const matrix = validateMatrix({
      ...checkout,
      constraints: [{ exclude: { OS: "Linux", Browser: "Safari" } }],
    });
    const report = verifyRows(matrix, [
      { OS: "Linux", Browser: "Safari", Plan: "Free", Currency: "USD" },
    ]);
    expect(report.stats.coveredTuples).toBe(0);
    expect(report.stats.coveragePercent).toBe(0);
    expect(report.stats.totalValidTuples).toBe(44);
    expect(report.certificate.uncoveredTuples.length).toBe(44);
    expect(report.certificate.invalidCases).toHaveLength(1);
    expect(report.certificate.verified).toBe(false);
  });

  it("counts duplicate cases without inflating covered tuples", () => {
    const matrix = validateMatrix({
      parameters: { A: ["a1", "a2"], B: ["b1", "b2"] },
    });
    const row = { A: "a1", B: "b1" };
    const report = verifyRows(matrix, [row, row]);
    expect(report.stats.generatedCases).toBe(2);
    expect(report.stats.coveredTuples).toBe(1);
    expect(report.stats.totalValidTuples).toBe(4);
    expect(report.stats.coveragePercent).toBe(25);
    expect(report.stats.reductionPercent).toBe(50);
  });

  it("ignores extra keys in case rows", () => {
    const matrix = validateMatrix({
      parameters: { A: ["a1", "a2"], B: ["b1", "b2"] },
    });
    const report = verifyRows(matrix, [
      { A: "a1", B: "b1", Extra: "ignored" },
    ]);
    expect(report.certificate.invalidCases).toEqual([]);
    expect(report.stats.coveredTuples).toBe(1);
  });
});
