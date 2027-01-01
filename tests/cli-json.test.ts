import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const cliPath = path.resolve("dist/cli/index.js");
let root = "";
let fixturePath = "";
let checkout: Record<string, unknown>;

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "pairgen-cli-json-"));
  checkout = {
    name: "checkout",
    parameters: {
      OS: ["Windows", "macOS", "Linux"],
      Browser: ["Chrome", "Firefox", "Safari"],
      Plan: ["Free", "Pro", "Enterprise"],
      Currency: ["USD", "VND"],
    },
    constraints: [{ require: { if: { Plan: "Free" }, then: { Currency: "USD" } } }],
  };
  fixturePath = path.join(root, "checkout.json");
  writeFileSync(fixturePath, JSON.stringify(checkout, null, 2));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("CLI json formatter, --out, and --no-cert", () => {
  it("prints valid JSON with fixed key order and declaration-ordered case columns", () => {
    const run = runCli(["generate", fixturePath, "--format", "json"]);
    expect(run.status, run.stderr).toBe(0);
    expect(run.stderr).toBe("");
    expect(run.stdout.endsWith("\n")).toBe(true);
    const parsed = JSON.parse(run.stdout) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual([
      "name",
      "strength",
      "stats",
      "cases",
      "certificate",
    ]);
    expect(parsed.name).toBe("checkout");
    expect(parsed.strength).toBe(2);
    const stats = parsed.stats as Record<string, unknown>;
    expect(Object.keys(stats)).toEqual([
      "cartesianProduct",
      "generatedCases",
      "reductionPercent",
      "totalValidTuples",
      "coveredTuples",
      "coveragePercent",
      "excludedTuples",
    ]);
    expect(stats.cartesianProduct).toBe(54);
    expect(stats.totalValidTuples).toBe(44);
    expect(stats.excludedTuples).toBe(1);
    expect(stats.coveredTuples).toBe(44);
    expect(stats.coveragePercent).toBe(100);
    const cases = parsed.cases as Array<{ id: number; values: Record<string, string> }>;
    expect(stats.generatedCases).toBe(cases.length);
    expect(cases.length).toBeGreaterThan(0);
    expect(cases.length).toBeLessThanOrEqual(12);
    expect(cases.map((testCase) => testCase.id)).toEqual(cases.map((_, index) => index + 1));
    for (const testCase of cases) {
      expect(Object.keys(testCase)).toEqual(["id", "values"]);
      expect(Object.keys(testCase.values)).toEqual(["OS", "Browser", "Plan", "Currency"]);
    }
    expect(parsed.certificate).toEqual({
      verified: true,
      uncoveredTuples: [],
      invalidCases: [],
    });
  });

  it("omits only the certificate key with --no-cert", () => {
    const full = runCli(["generate", fixturePath, "-f", "json"]);
    const noCert = runCli(["generate", fixturePath, "-f", "json", "--no-cert"]);
    expect(full.status).toBe(0);
    expect(noCert.status, noCert.stderr).toBe(0);
    const fullParsed = JSON.parse(full.stdout) as Record<string, unknown>;
    const noCertParsed = JSON.parse(noCert.stdout) as Record<string, unknown>;
    expect(Object.keys(noCertParsed)).toEqual(["name", "strength", "stats", "cases"]);
    expect(noCertParsed).toEqual({
      name: fullParsed.name,
      strength: fullParsed.strength,
      stats: fullParsed.stats,
      cases: fullParsed.cases,
    });
  });

  it("writes output file atomically with empty stdout for -o and --out", () => {
    const outPath = path.join(root, "cases.json");
    const run = runCli(["generate", fixturePath, "-f", "json", "-o", outPath]);
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toBe("");
    expect(run.stderr).toBe("");
    const stdoutRun = runCli(["generate", fixturePath, "--format", "json"]);
    expect(readFileSync(outPath, "utf8")).toBe(stdoutRun.stdout);
    expect(readFileSync(outPath, "utf8").endsWith("\n")).toBe(true);

    const csvPath = path.join(root, "cases.csv");
    const csvRun = runCli([
      "generate",
      fixturePath,
      "--format",
      "csv",
      "--include-id",
      "--out",
      csvPath,
    ]);
    expect(csvRun.status, csvRun.stderr).toBe(0);
    expect(csvRun.stdout).toBe("");
    const csvLines = readFileSync(csvPath, "utf8").trimEnd().split("\n");
    expect(csvLines[0]).toBe("id,OS,Browser,Plan,Currency");
    expect(csvLines[1]?.startsWith("1,")).toBe(true);
  });

  it("exits 2 with stderr and no partial file when the output path is unwritable", () => {
    const outDir = path.join(root, "out-dir");
    mkdirSync(outDir);
    const run = runCli(["generate", fixturePath, "-f", "json", "-o", outDir]);
    expect(run.status).toBe(2);
    expect(run.stdout).toBe("");
    expect(run.stderr).toMatch(/^pairgen: error: cannot write output file/);
    expect(run.stderr.endsWith("\n")).toBe(true);
    expect(existsSync(outDir)).toBe(true);
    expect(readdirSync(root).filter((name) => name.startsWith(".out-dir"))).toEqual([]);
    const leftoverTemp = runCli(["generate", fixturePath, "-f", "json", "-o", path.join(root, "missing-dir", "out.json")]);
    expect(leftoverTemp.status).toBe(2);
    expect(leftoverTemp.stdout).toBe("");
    expect(leftoverTemp.stderr).toMatch(/^pairgen: error: cannot write output file/);
    expect(existsSync(path.join(root, "missing-dir"))).toBe(false);
  });

  it("does not create an output file when validation fails", () => {
    const invalidPath = path.join(root, "invalid.json");
    writeFileSync(invalidPath, JSON.stringify({ parameters: { A: [] } }));
    const outPath = path.join(root, "should-not-exist.json");
    const run = runCli(["generate", invalidPath, "-f", "json", "-o", outPath]);
    expect(run.status).toBe(2);
    expect(run.stdout).toBe("");
    expect(run.stderr).toMatch(/^pairgen: error:/);
    expect(existsSync(outPath)).toBe(false);
  });

  it("table output is deterministic across repeated CLI runs", () => {
    const first = runCli(["generate", fixturePath]);
    const second = runCli(["generate", fixturePath]);
    expect(first.status, first.stderr).toBe(0);
    expect(second.status, second.stderr).toBe(0);
    expect(first.stdout).toBe(second.stdout);
    const lines = first.stdout.trimEnd().split("\n");
    expect(lines[0]?.trim().split(/\s+/)).toEqual(["OS", "Browser", "Plan", "Currency"]);
    expect(lines[1]).toMatch(/^[- ]+$/);
    expect(lines.length).toBeGreaterThan(2);
  });

  it("rejects unknown formats with exit 2 and empty stdout", () => {
    const run = runCli(["generate", fixturePath, "--format", "xml"]);
    expect(run.status).toBe(2);
    expect(run.stdout).toBe("");
    expect(run.stderr).toMatch(/^pairgen: error: /);
  });
});
