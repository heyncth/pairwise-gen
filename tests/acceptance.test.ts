import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { verifyCoverage } from "../src/index.js";
import type { GenerationResult, TestCase } from "../src/index.js";
import { validateMatrix } from "../src/core/validate.js";
import {
  coveredTupleKeys,
  enumerateBruteValidTuples,
  validTupleKeySet,
} from "./oracle.js";

const cliPath = path.resolve("dist/cli/index.js");
const fixtures = path.resolve("tests/fixtures");
const unconstrainedFixture = path.join(fixtures, "3x3x3x2.yaml");
const constrainedFixture = path.join(fixtures, "constrained.yaml");
let root = "";

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function loadMatrix(fixturePath: string): ReturnType<typeof validateMatrix> {
  return validateMatrix(parseYaml(readFileSync(fixturePath, "utf8")));
}

function tableRows(stdout: string): string[][] {
  const lines = stdout.trimEnd().split("\n");
  return lines.slice(2).map((line) => line.trim().split(/\s+/));
}

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "pairgen-acceptance-"));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("acceptance regression", () => {
  it("generates at most 12 cases with 100% pairwise coverage in declaration order", () => {
    const tableRun = runCli(["generate", unconstrainedFixture]);
    expect(tableRun.status, tableRun.stderr).toBe(0);
    expect(tableRun.stderr).toBe("");
    const lines = tableRun.stdout.trimEnd().split("\n");
    expect(lines[0]?.trim().split(/\s+/)).toEqual([
      "OS",
      "Browser",
      "Plan",
      "Currency",
    ]);
    expect(lines[1]).toMatch(/^[- ]+$/);
    const rows = tableRows(tableRun.stdout);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(12);
    for (const row of rows) {
      expect(row).toHaveLength(4);
    }

    const jsonRun = runCli(["generate", unconstrainedFixture, "--format", "json"]);
    expect(jsonRun.status, jsonRun.stderr).toBe(0);
    const result = JSON.parse(jsonRun.stdout) as GenerationResult;
    expect(result.name).toBe("checkout");
    expect(result.strength).toBe(2);
    expect(result.cases.length).toBeLessThanOrEqual(12);
    expect(result.stats.generatedCases).toBe(result.cases.length);
    expect(result.stats.cartesianProduct).toBe(54);
    expect(result.stats.totalValidTuples).toBe(45);
    expect(result.stats.coveredTuples).toBe(45);
    expect(result.stats.coveragePercent).toBe(100);
    expect(result.stats.excludedTuples).toBe(0);
    expect(result.stats.reductionPercent).toBe(
      Math.round((1 - result.cases.length / 54) * 10000) / 100,
    );
    expect(result.certificate).toEqual({
      verified: true,
      uncoveredTuples: [],
      invalidCases: [],
    });
    for (const testCase of result.cases) {
      expect(Object.keys(testCase.values)).toEqual([
        "OS",
        "Browser",
        "Plan",
        "Currency",
      ]);
    }
    expect(tableRows(tableRun.stdout)).toEqual(
      result.cases.map((testCase) => Object.values(testCase.values)),
    );

    const matrix = loadMatrix(unconstrainedFixture);
    const validKeys = validTupleKeySet(matrix);
    expect(validKeys.size).toBe(45);
    const actualKeys = coveredTupleKeys(
      matrix,
      result.cases.map((testCase) => testCase.values),
    );
    expect([...actualKeys].sort()).toEqual([...validKeys].sort());
    expect(
      verifyCoverage(
        parseYaml(readFileSync(unconstrainedFixture, "utf8")) as Parameters<
          typeof verifyCoverage
        >[0],
        result.cases,
      ).verified,
    ).toBe(true);
  });

  it("enforces exclude and require constraints while covering every valid pair", () => {
    const matrix = loadMatrix(constrainedFixture);
    const jsonRun = runCli(["generate", constrainedFixture, "--format", "json"]);
    expect(jsonRun.status, jsonRun.stderr).toBe(0);
    expect(jsonRun.stderr).toBe("");
    const result = JSON.parse(jsonRun.stdout) as GenerationResult;
    for (const testCase of result.cases) {
      const values = testCase.values;
      expect(values["OS"] === "Linux" && values["Browser"] === "Safari").toBe(false);
      expect(values["OS"] === "Windows" && values["Browser"] === "Safari").toBe(false);
      if (values["Plan"] === "Free") {
        expect(values["Currency"]).toBe("USD");
      }
    }
    const validKeys = validTupleKeySet(matrix);
    const validTuples = enumerateBruteValidTuples(matrix);
    const actualKeys = coveredTupleKeys(
      matrix,
      result.cases.map((testCase) => testCase.values),
    );
    expect(result.stats.totalValidTuples).toBe(validTuples.length);
    expect(result.stats.coveredTuples).toBe(validKeys.size);
    expect(result.stats.excludedTuples).toBe(45 - validKeys.size);
    expect(result.stats.excludedTuples).toBeGreaterThan(0);
    expect(actualKeys.size).toBe(validKeys.size);
    expect(result.stats.coveragePercent).toBe(100);
    expect(result.certificate?.verified).toBe(true);
    expect(result.certificate?.uncoveredTuples).toEqual([]);
    expect(result.certificate?.invalidCases).toEqual([]);
  });

  it("verifies a complete CSV suite with exit 0 and a truncated suite with exit 1", () => {
    const matrix = loadMatrix(unconstrainedFixture);
    const jsonRun = runCli(["generate", unconstrainedFixture, "--format", "json"]);
    expect(jsonRun.status, jsonRun.stderr).toBe(0);
    const result = JSON.parse(jsonRun.stdout) as GenerationResult;
    const cases: TestCase[] = result.cases;
    expect(cases.length).toBeGreaterThan(1);

    const fullCsvPath = path.join(root, "full.csv");
    const fullCsvRun = runCli([
      "generate",
      unconstrainedFixture,
      "--format",
      "csv",
      "--out",
      fullCsvPath,
    ]);
    expect(fullCsvRun.status, fullCsvRun.stderr).toBe(0);
    expect(fullCsvRun.stdout).toBe("");
    const fullVerify = runCli([
      "verify",
      unconstrainedFixture,
      "--cases",
      fullCsvPath,
    ]);
    expect(fullVerify.status, fullVerify.stderr).toBe(0);
    expect(fullVerify.stderr).toBe("");
    expect(fullVerify.stdout).toContain(
      `Coverage: ${result.stats.totalValidTuples}/${result.stats.totalValidTuples} valid tuples (100%)`,
    );
    expect(fullVerify.stdout).toContain("Invalid: 0");

    const csvLines = readFileSync(fullCsvPath, "utf8").trimEnd().split("\n");
    expect(csvLines[0]).toBe("OS,Browser,Plan,Currency");
    expect(csvLines.length).toBe(cases.length + 1);
    const truncatedCsvPath = path.join(root, "truncated.csv");
    writeFileSync(truncatedCsvPath, `${csvLines.slice(0, -1).join("\n")}\n`);
    const keptRows = cases.slice(0, -1).map((testCase) => testCase.values);
    const keptKeys = coveredTupleKeys(matrix, keptRows);
    const expectedUncovered = enumerateBruteValidTuples(matrix).filter(
      (tuple) => !keptKeys.has(tuple.key),
    );
    expect(expectedUncovered.length).toBeGreaterThan(0);

    const truncatedVerify = runCli([
      "verify",
      unconstrainedFixture,
      "--cases",
      truncatedCsvPath,
    ]);
    expect(truncatedVerify.status).toBe(1);
    expect(truncatedVerify.stderr).toBe("");
    const reportedLines = new Set(truncatedVerify.stdout.trimEnd().split("\n"));
    expect(reportedLines.has("Uncovered tuples:")).toBe(true);
    for (const tuple of expectedUncovered) {
      const line = tuple.parameters
        .map((name, index) => `${name}=${tuple.values[index] ?? ""}`)
        .join(", ");
      expect(reportedLines.has(line), line).toBe(true);
    }

    const invalidCsvPath = path.join(root, "invalid.csv");
    writeFileSync(
      invalidCsvPath,
      "OS,Browser,Plan,Currency\nWindows,Chrome,Free,VND\nWindows,Chrome,Free,USD\n",
    );
    const invalidRun = runCli([
      "verify",
      constrainedFixture,
      "--cases",
      invalidCsvPath,
    ]);
    expect(invalidRun.status).toBe(1);
    expect(invalidRun.stderr).toBe("");
    expect(invalidRun.stdout).toContain("Invalid: 1");
    expect(invalidRun.stdout).toContain("case 0: constraint violation");
  });

  it("produces byte-identical output on repeated CLI runs", () => {
    for (const args of [
      ["generate", unconstrainedFixture],
      ["generate", unconstrainedFixture, "--format", "json"],
      ["generate", unconstrainedFixture, "--format", "csv", "--include-id"],
    ]) {
      const first = runCli(args);
      const second = runCli(args);
      expect(first.status, first.stderr).toBe(0);
      expect(second.status, second.stderr).toBe(0);
      expect(first.stderr).toBe("");
      expect(second.stderr).toBe("");
      expect(first.stdout).toBe(second.stdout);
    }
  });

  it("rejects invalid constraints, empty lists, and excessive strength with exit 2", () => {
    const invalidFixtures = [
      "invalid-constraint.yaml",
      "empty-domain.yaml",
      "empty-parameters.yaml",
      "strength-too-high.yaml",
    ];
    for (const name of invalidFixtures) {
      const run = runCli(["generate", path.join(fixtures, name)]);
      expect(run.status, `${name}: ${run.stderr}`).toBe(2);
      expect(run.stdout, name).toBe("");
      expect(run.stderr, name).toMatch(/^pairgen: error: /);
      expect(run.stderr.length, name).toBeGreaterThan("pairgen: error: ".length + 1);
    }
    const outPath = path.join(root, "must-not-create.csv");
    const withOut = runCli([
      "generate",
      path.join(fixtures, "invalid-constraint.yaml"),
      "--format",
      "csv",
      "--out",
      outPath,
    ]);
    expect(withOut.status).toBe(2);
    expect(withOut.stdout).toBe("");
    expect(withOut.stderr).toMatch(/^pairgen: error: /);
    expect(existsSync(outPath)).toBe(false);
  });
});
