import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const cliPath = path.resolve("dist/cli/index.js");
let root = "";
let matrixPath = "";
let strengthFixture = "";

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function parseLines(stdout: string): Record<string, string> {
  const entries: Record<string, string> = {};
  for (const line of stdout.trimEnd().split("\n")) {
    const separator = line.indexOf(": ");
    expect(separator).toBeGreaterThan(0);
    entries[line.slice(0, separator)] = line.slice(separator + 2);
  }
  return entries;
}

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "pairgen-cli-stats-"));
  matrixPath = path.join(root, "checkout.yaml");
  writeFileSync(
    matrixPath,
    [
      "name: checkout",
      "parameters:",
      "  OS: [Windows, macOS, Linux]",
      "  Browser: [Chrome, Firefox, Safari]",
      "  Plan: [Free, Pro]",
      "  Currency: [USD, VND]",
      "constraints:",
      "  - require:",
      "      if: { Plan: Free }",
      "      then: { Currency: USD }",
      "",
    ].join("\n"),
  );
  strengthFixture = path.join(root, "four.json");
  writeFileSync(
    strengthFixture,
    JSON.stringify({
      parameters: {
        A: ["a1", "a2", "a3"],
        B: ["b1", "b2"],
        C: ["c1", "c2"],
        D: ["d1", "d2"],
      },
    }),
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("CLI stats command", () => {
  it("prints the six stats values matching JSON output for the same input", () => {
    const statsRun = runCli(["stats", matrixPath]);
    expect(statsRun.status, statsRun.stderr).toBe(0);
    expect(statsRun.stderr).toBe("");
    const jsonRun = runCli(["generate", matrixPath, "--format", "json"]);
    expect(jsonRun.status, jsonRun.stderr).toBe(0);
    const stats = (
      JSON.parse(jsonRun.stdout) as {
        stats: {
          cartesianProduct: number;
          generatedCases: number;
          reductionPercent: number;
          totalValidTuples: number;
          excludedTuples: number;
          coveragePercent: number;
        };
      }
    ).stats;
    const lines = statsRun.stdout.trimEnd().split("\n");
    expect(lines).toHaveLength(6);
    const parsed = parseLines(statsRun.stdout);
    expect(parsed["Cartesian product"]).toBe(String(stats.cartesianProduct));
    expect(parsed["Generated cases"]).toBe(String(stats.generatedCases));
    expect(parsed["Reduction"]).toBe(`${stats.reductionPercent}%`);
    expect(parsed["Total valid tuples"]).toBe(String(stats.totalValidTuples));
    expect(parsed["Excluded tuples"]).toBe(String(stats.excludedTuples));
    expect(parsed["Coverage"]).toBe(`${stats.coveragePercent}%`);
    expect(statsRun.stdout).not.toMatch(/^(a1|b1|OS|id)/m);
  });

  it("respects --strength and -t overrides", () => {
    for (const flag of [["--strength", "3"], ["-t", "3"]]) {
      const statsRun = runCli(["stats", strengthFixture, ...flag]);
      expect(statsRun.status, statsRun.stderr).toBe(0);
      const jsonRun = runCli([
        "generate",
        strengthFixture,
        "--format",
        "json",
        ...flag,
      ]);
      expect(jsonRun.status, jsonRun.stderr).toBe(0);
      const stats = (
        JSON.parse(jsonRun.stdout) as {
          stats: { totalValidTuples: number; coveragePercent: number };
        }
      ).stats;
      const parsed = parseLines(statsRun.stdout);
      expect(parsed["Total valid tuples"]).toBe(String(stats.totalValidTuples));
      expect(parsed["Coverage"]).toBe(`${stats.coveragePercent}%`);
    }
  });

  it("exits 2 with empty stdout on invalid input or flags", () => {
    const invalidMatrix = path.join(root, "bad.yaml");
    writeFileSync(invalidMatrix, "parameters:\n  A: []\n");
    const invalid = runCli(["stats", invalidMatrix]);
    expect(invalid.status).toBe(2);
    expect(invalid.stdout).toBe("");
    expect(invalid.stderr).toMatch(/^pairgen: error: /);

    const badStrength = runCli(["stats", strengthFixture, "--strength", "5"]);
    expect(badStrength.status).toBe(2);
    expect(badStrength.stdout).toBe("");
    expect(badStrength.stderr).toMatch(/^pairgen: error: /);

    const formatFlag = runCli(["stats", matrixPath, "--format", "json"]);
    expect(formatFlag.status).toBe(2);
    expect(formatFlag.stdout).toBe("");
    expect(formatFlag.stderr).toMatch(/^pairgen: error: /);

    const missingPath = runCli(["stats"]);
    expect(missingPath.status).toBe(2);
    expect(missingPath.stdout).toBe("");
    expect(missingPath.stderr).toMatch(/^pairgen: error: /);
  });
});
