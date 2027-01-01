import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formatCsv } from "../src/core/formatters/csv.js";
import { formatJson } from "../src/core/formatters/json.js";
import { formatMarkdown } from "../src/core/formatters/markdown.js";
import { formatTable } from "../src/core/formatters/table.js";
import { generatePairwise } from "../src/index.js";
import type { MatrixInput } from "../src/index.js";
import { coveredTupleKeys, enumerateBruteValidTuples, validTupleKeySet } from "./oracle.js";

const require = createRequire(import.meta.url);
const cliPath = path.resolve("dist/cli/index.js");
let root = "";
let fixturePath = "";

const fixtureYaml = [
  "name: checkout",
  "parameters:",
  "  OS:",
  "    - Windows",
  "    - macOS",
  "    - Linux",
  "  Browser:",
  "    - Chrome",
  "    - Firefox",
  "    - Safari",
  "  Plan:",
  "    - Free",
  "    - Pro",
  "    - Enterprise",
  "  Currency:",
  "    - USD",
  "    - VND",
  "constraints:",
  "  - require:",
  "      if:",
  "        Plan: Free",
  "      then:",
  "        Currency: USD",
  "",
].join("\n");

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "pairgen-determinism-"));
  fixturePath = path.join(root, "checkout.yaml");
  writeFileSync(fixturePath, fixtureYaml);
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe("determinism and performance", () => {
  it("covers every valid 3-tuple against an independent brute-force oracle", () => {
    const input: MatrixInput = {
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
    };
    const result = generatePairwise(input);
    const matrix = {
      name: "matrix",
      strength: 3,
      parameters: [
        { name: "A", values: ["a1", "a2", "a3", "a4"] },
        { name: "B", values: ["b1", "b2", "b3"] },
        { name: "C", values: ["c1", "c2", "c3"] },
        { name: "D", values: ["d1", "d2"] },
      ],
      constraints: input.constraints ?? [],
    };
    const oracleTuples = enumerateBruteValidTuples(matrix);
    const oracleKeys = validTupleKeySet(matrix);
    const actualKeys = coveredTupleKeys(
      matrix,
      result.cases.map((testCase) => testCase.values),
    );
    expect(result.certificate?.verified).toBe(true);
    expect(result.stats.totalValidTuples).toBe(oracleTuples.length);
    expect(result.stats.coveredTuples).toBe(oracleTuples.length);
    expect(result.stats.coveragePercent).toBe(100);
    expect(actualKeys.size).toBe(oracleKeys.size);
    for (const key of oracleKeys) {
      expect(actualKeys.has(key)).toBe(true);
    }
    expect(result.cases.length).toBeLessThan(72);
  });

  it("produces byte-identical CLI output across repeated runs for every format", () => {
    for (const format of ["table", "markdown", "csv", "json"]) {
      const args = ["generate", fixturePath, "--format", format];
      const first = runCli(args);
      const second = runCli(args);
      expect(first.status, `${format}: ${first.stderr}`).toBe(0);
      expect(second.status, `${format}: ${second.stderr}`).toBe(0);
      expect(first.stderr).toBe("");
      expect(second.stderr).toBe("");
      expect(first.stdout).toBe(second.stdout);
      expect(first.stdout.length).toBeGreaterThan(0);
    }
  });

  it("formats identical results and options byte-identically for every formatter", () => {
    const input: MatrixInput = {
      parameters: {
        OS: ["Windows", "macOS", "Linux"],
        Browser: ["Chrome", "Firefox", "Safari"],
      },
    };
    const first = generatePairwise(input);
    const second = generatePairwise(input);
    const parameters = Object.entries(input.parameters).map(([name, values]) => ({
      name,
      values,
    }));
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    for (const includeId of [false, true]) {
      expect(formatCsv(parameters, second.cases, { includeId })).toBe(
        formatCsv(parameters, first.cases, { includeId }),
      );
      expect(formatMarkdown(parameters, second, { includeId })).toBe(
        formatMarkdown(parameters, first, { includeId }),
      );
    }
    expect(formatTable(parameters, second.cases)).toBe(formatTable(parameters, first.cases));
    expect(formatJson(second)).toBe(formatJson(first));
    expect(formatJson(second, { omitCertificate: true })).toBe(
      formatJson(first, { omitCertificate: true }),
    );
  });

  it("generates and verifies a 10x6 t=2 matrix in under 100 ms after warm-up", () => {
    const parameters: Record<string, string[]> = {};
    for (let index = 0; index < 10; index += 1) {
      parameters[`P${index}`] = ["v0", "v1", "v2", "v3", "v4", "v5"];
    }
    const input: MatrixInput = { parameters };
    generatePairwise(input);
    const started = performance.now();
    const result = generatePairwise(input);
    const elapsed = performance.now() - started;
    expect(result.stats.cartesianProduct).toBe(6 ** 10);
    expect(result.stats.totalValidTuples).toBe(45 * 36);
    expect(result.stats.coveragePercent).toBe(100);
    expect(result.certificate?.verified).toBe(true);
    expect(elapsed).toBeLessThan(100);
  });

  it("declares only yaml as a runtime dependency and imports no network modules in source", () => {
    const packageJson = JSON.parse(readFileSync(path.resolve("package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
    };
    expect(Object.keys(packageJson.dependencies ?? {})).toEqual(["yaml"]);

    const forbidden =
      /(?:from\s+|require\(\s*)["'](?:node:)?(?:http|https|net|tls|dgram|dns)["']/;
    const files: string[] = [];
    const walk = (directory: string): void => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const fullPath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile() && /\.(?:ts|js|cjs|mjs)$/.test(entry.name)) {
          files.push(fullPath);
        }
      }
    };
    walk(path.resolve("src"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(forbidden);
    }
  });

  it("loads built ESM and CJS entry points with both public functions", async () => {
    const esm = (await import(
      pathToFileURL(path.resolve("dist/index.js")).href
    )) as typeof import("../src/index.js");
    const cjs = require(path.resolve("dist/index.cjs")) as typeof import("../src/index.js");
    for (const api of [esm, cjs]) {
      expect(typeof api.generatePairwise).toBe("function");
      expect(typeof api.verifyCoverage).toBe("function");
    }
  });
});
