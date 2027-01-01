import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const cliPath = path.resolve("dist/cli/index.js");
let root = "";
let matrixPath = "";

function runCli(
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    env,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function writeFixture(name: string, content: string): string {
  const filePath = path.join(root, name);
  writeFileSync(filePath, content);
  return filePath;
}

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "pairgen-cli-flags-"));
  matrixPath = writeFixture(
    "matrix.json",
    JSON.stringify({
      name: "flags",
      parameters: {
        A: ["a,1", "a2"],
        B: ["b1", "b2"],
        C: ["c1", "c2"],
      },
    }),
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("CLI flags, help, and errors", () => {
  it("supports long and short format and strength aliases with identical output", () => {
    for (const format of ["table", "markdown", "csv", "json"]) {
      const long = runCli(["generate", matrixPath, "--format", format]);
      const short = runCli(["generate", matrixPath, "-f", format]);
      expect(long.status, `${format}: ${long.stderr}`).toBe(0);
      expect(short.status, `${format}: ${short.stderr}`).toBe(0);
      expect(long.stderr).toBe("");
      expect(short.stderr).toBe("");
      expect(short.stdout).toBe(long.stdout);
    }
    const defaultFormat = runCli(["generate", matrixPath]);
    const explicitTable = runCli(["generate", matrixPath, "--format", "table"]);
    expect(defaultFormat.status).toBe(0);
    expect(defaultFormat.stdout).toBe(explicitTable.stdout);
    expect(defaultFormat.stdout.split("\n")[0]?.trim().split(/\s+/)).toEqual([
      "A",
      "B",
      "C",
    ]);

    const longStrength = runCli([
      "generate",
      matrixPath,
      "--format",
      "json",
      "--strength",
      "3",
    ]);
    const shortStrength = runCli(["generate", matrixPath, "-f", "json", "-t", "3"]);
    expect(longStrength.status, longStrength.stderr).toBe(0);
    expect(shortStrength.status, shortStrength.stderr).toBe(0);
    expect(shortStrength.stdout).toBe(longStrength.stdout);
    const parsed = JSON.parse(longStrength.stdout) as { strength: number };
    expect(parsed.strength).toBe(3);
  });

  it("supports --out and -o aliases with identical files and empty stdout", () => {
    const longPath = path.join(root, "long.json");
    const shortPath = path.join(root, "short.json");
    const long = runCli(["generate", matrixPath, "-f", "json", "--out", longPath]);
    const short = runCli(["generate", matrixPath, "-f", "json", "-o", shortPath]);
    expect(long.status, long.stderr).toBe(0);
    expect(short.status, short.stderr).toBe(0);
    expect(long.stdout).toBe("");
    expect(short.stdout).toBe("");
    expect(readFileSync(shortPath, "utf8")).toBe(readFileSync(longPath, "utf8"));
  });

  it("scopes --include-id to csv/markdown and --no-cert to json", () => {
    const csvWith = runCli(["generate", matrixPath, "-f", "csv", "--include-id"]);
    const csvWithout = runCli(["generate", matrixPath, "-f", "csv"]);
    expect(csvWith.status, csvWith.stderr).toBe(0);
    expect(csvWithout.status, csvWithout.stderr).toBe(0);
    expect(csvWith.stdout.split("\n")[0]).toBe("id,A,B,C");
    expect(csvWithout.stdout.split("\n")[0]).toBe("A,B,C");

    const mdWith = runCli(["generate", matrixPath, "-f", "markdown", "--include-id"]);
    const mdWithout = runCli(["generate", matrixPath, "-f", "markdown"]);
    expect(mdWith.status, mdWith.stderr).toBe(0);
    expect(mdWith.stdout).toContain("| id | A | B | C |");
    expect(mdWithout.stdout).not.toContain("| id |");

    const tableWith = runCli(["generate", matrixPath, "--include-id"]);
    const tableWithout = runCli(["generate", matrixPath]);
    expect(tableWith.status, tableWith.stderr).toBe(0);
    expect(tableWith.stdout).toBe(tableWithout.stdout);

    const jsonWith = runCli(["generate", matrixPath, "-f", "json", "--include-id"]);
    const jsonWithout = runCli(["generate", matrixPath, "-f", "json"]);
    expect(jsonWith.status, jsonWith.stderr).toBe(0);
    expect(jsonWith.stdout).toBe(jsonWithout.stdout);

    const jsonNoCert = runCli(["generate", matrixPath, "-f", "json", "--no-cert"]);
    expect(jsonNoCert.status, jsonNoCert.stderr).toBe(0);
    const parsed = JSON.parse(jsonNoCert.stdout) as Record<string, unknown>;
    expect(parsed.certificate).toBeUndefined();
    expect(Object.keys(parsed)).toEqual(["name", "strength", "stats", "cases"]);
    for (const format of ["table", "markdown", "csv"]) {
      const withNoCert = runCli(["generate", matrixPath, "-f", format, "--no-cert"]);
      const withoutNoCert = runCli(["generate", matrixPath, "-f", format]);
      expect(withNoCert.status, `${format}: ${withNoCert.stderr}`).toBe(0);
      expect(withNoCert.stdout).toBe(withoutNoCert.stdout);
    }
  });

  it("rejects invalid strength values with exit 2 and empty stdout", () => {
    for (const strength of ["1", "0", "2.5", "abc", "4", ""]) {
      const run = runCli([
        "generate",
        matrixPath,
        "--strength",
        strength,
      ]);
      expect(run.status, `strength=${strength}: ${run.stderr}`).toBe(2);
      expect(run.stdout).toBe("");
      expect(run.stderr).toMatch(/^pairgen: error: .*strength/);
      expect(run.stderr).not.toMatch(/\n\s+at /);
    }
  });

  it("rejects unknown commands, unknown flags, missing paths, and missing option values", () => {
    const invalid: string[][] = [
      ["frobnicate", matrixPath],
      ["generate", matrixPath, "--bogus"],
      ["generate", matrixPath, "--format"],
      ["generate", matrixPath, "-f"],
      ["generate", matrixPath, "--out"],
      ["generate"],
      ["generate", path.join(root, "missing.yaml")],
      ["generate", matrixPath, "extra-positional"],
      ["verify", matrixPath, "--format", "csv", "--cases", matrixPath],
      ["verify", matrixPath, "--cases"],
      ["stats", matrixPath, "--out", path.join(root, "stats.csv")],
      ["stats", matrixPath, "--cases", path.join(root, "x.csv")],
      ["generate", matrixPath, "--nope", "value"],
    ];
    for (const args of invalid) {
      const run = runCli(args);
      expect(run.status, `${args.join(" ")}: ${run.stderr}`).toBe(2);
      expect(run.stdout, args.join(" ")).toBe("");
      expect(run.stderr, args.join(" ")).toMatch(/^pairgen: error: /);
      expect(run.stderr, args.join(" ")).not.toMatch(/\n\s+at /);
    }
  });

  it("prints usage for --help and -h with exit 0, and for no args with exit 2", () => {
    for (const flag of ["--help", "-h"]) {
      const run = runCli([flag]);
      expect(run.status).toBe(0);
      expect(run.stderr).toBe("");
      expect(run.stdout).toContain("Usage:");
      expect(run.stdout).toContain("pairgen generate <matrix>");
      expect(run.stdout).toContain("pairgen verify <matrix> --cases");
      expect(run.stdout).toContain("pairgen stats <matrix>");
    }
    const noArgs = runCli([]);
    expect(noArgs.status).toBe(2);
    expect(noArgs.stdout).toBe("");
    expect(noArgs.stderr).toContain("Usage:");
    expect(noArgs.stderr).toMatch(/pairgen: error: missing command/);
    expect(noArgs.stderr).not.toMatch(/\n\s+at /);
  });

  it("prints stack traces only when DEBUG is set", () => {
    const args = ["generate", matrixPath, "--bogus"];
    const normal = runCli(args);
    expect(normal.status).toBe(2);
    expect(normal.stderr).not.toMatch(/\n\s+at /);
    const debug = runCli(args, { ...process.env, DEBUG: "1" });
    expect(debug.status).toBe(2);
    expect(debug.stdout).toBe("");
    expect(debug.stderr).toMatch(/^pairgen: error: /);
    expect(debug.stderr).toMatch(/\n\s+at /);
  });
});
