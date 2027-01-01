import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const cliPath = path.resolve("dist/cli/index.js");
let root = "";
let matrixPath = "";

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function writeFixture(name: string, content: string): string {
  const filePath = path.join(root, name);
  writeFileSync(filePath, content);
  return filePath;
}

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "pairgen-cli-verify-"));
  matrixPath = writeFixture(
    "matrix.yaml",
    [
      "name: login",
      "parameters:",
      "  A: [a1, a2]",
      "  B: [b1, b2]",
      "constraints:",
      "  - exclude: { A: a1, B: b1 }",
      "",
    ].join("\n"),
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("CLI verify command", () => {
  it("exits 0 for a complete CSV suite and prints counts", () => {
    const casesPath = writeFixture("full.csv", "A,B\na1,b2\na2,b1\na2,b2\n");
    const run = runCli(["verify", matrixPath, "--cases", casesPath]);
    expect(run.status, run.stderr).toBe(0);
    expect(run.stderr).toBe("");
    expect(run.stdout).toContain("Coverage: 3/3 valid tuples (100%)");
    expect(run.stdout).toContain("Excluded: 1");
    expect(run.stdout).toContain("Invalid: 0");
    expect(run.stdout).not.toContain("Uncovered tuples:");
    expect(run.stdout).not.toContain("Invalid cases:");
  });

  it("exits 0 for JSON array-of-maps, array-of-wrappers, and GenerationResult shapes", () => {
    const plain = writeFixture(
      "plain.json",
      JSON.stringify([
        { A: "a1", B: "b2" },
        { A: "a2", B: "b1" },
        { A: "a2", B: "b2" },
      ]),
    );
    const wrapped = writeFixture(
      "wrapped.json",
      JSON.stringify({
        name: "login",
        strength: 2,
        stats: {},
        cases: [
          { id: 1, values: { A: "a1", B: "b2" } },
          { id: 2, values: { A: "a2", B: "b1" } },
          { id: 3, values: { A: "a2", B: "b2" } },
        ],
      }),
    );
    for (const casesPath of [plain, wrapped]) {
      const run = runCli(["verify", matrixPath, "--cases", casesPath]);
      expect(run.status, `${casesPath}: ${run.stderr}`).toBe(0);
      expect(run.stderr).toBe("");
      expect(run.stdout).toContain("Coverage: 3/3 valid tuples (100%)");
    }
  });

  it("exits 1 for a truncated CSV and lists every uncovered tuple", () => {
    const casesPath = writeFixture("truncated.csv", "A,B\na1,b2\na2,b2\n");
    const run = runCli(["verify", matrixPath, "--cases", casesPath]);
    expect(run.status).toBe(1);
    expect(run.stderr).toBe("");
    expect(run.stdout).toContain("Coverage: 2/3 valid tuples (66.67%)");
    expect(run.stdout).toContain("Excluded: 1");
    expect(run.stdout).toContain("Invalid: 0");
    expect(run.stdout).toContain("Uncovered tuples:\nA=a2, B=b1\n");
    expect(run.stdout).not.toContain("A=a1, B=b1");
  });

  it("exits 1 and lists every uncovered tuple for a truncated JSON suite", () => {
    const casesPath = writeFixture("truncated.json", JSON.stringify([{ A: "a2", B: "b2" }]));
    const run = runCli(["verify", matrixPath, "--cases", casesPath]);
    expect(run.status).toBe(1);
    expect(run.stderr).toBe("");
    expect(run.stdout).toContain("Coverage: 1/3 valid tuples (33.33%)");
    expect(run.stdout).toContain("A=a1, B=b2");
    expect(run.stdout).toContain("A=a2, B=b1");
  });

  it("exits 1 with 0-based index and reason for constraint-violating and unknown-value rows", () => {
    const violating = writeFixture(
      "violating.csv",
      "A,B\na1,b2\na1,b1\na2,b1\na2,b2\n",
    );
    const violatingRun = runCli(["verify", matrixPath, "--cases", violating]);
    expect(violatingRun.status).toBe(1);
    expect(violatingRun.stderr).toBe("");
    expect(violatingRun.stdout).toContain("Invalid: 1");
    expect(violatingRun.stdout).toContain("Invalid cases:\ncase 1: constraint violation\n");
    expect(violatingRun.stdout).not.toContain("Uncovered tuples:");

    const unknown = writeFixture("unknown.json", JSON.stringify([{ A: "a1", B: "b9" }]));
    const unknownRun = runCli(["verify", matrixPath, "--cases", unknown]);
    expect(unknownRun.status).toBe(1);
    expect(unknownRun.stderr).toBe("");
    expect(unknownRun.stdout).toContain("case 0: unknown value 'b9' for parameter 'B'");

    const missing = writeFixture("missing.json", JSON.stringify([{ A: "a1" }]));
    const missingRun = runCli(["verify", matrixPath, "--cases", missing]);
    expect(missingRun.status).toBe(1);
    expect(missingRun.stdout).toContain("case 0: missing parameter 'B'");
  });

  it("ignores extra CSV columns, accepts RFC 4180 quoting and CRLF, and handles duplicates", () => {
    const matrixWithTricky = writeFixture(
      "tricky.yaml",
      JSON.stringify({
        parameters: {
          A: ["a,1", 'a"2'],
          B: ["b1", "b2"],
        },
      }),
    );
    const trickyCases = writeFixture(
      "tricky.csv",
      'Extra,A,B\r\nx,"a,1",b1\r\n"z","a""2",b2\r\nw,"a""2",b1\r\ny,"a,1",b2\r\ny,"a,1",b2\r\n',
    );
    const trickyRun = runCli(["verify", matrixWithTricky, "--cases", trickyCases]);
    expect(trickyRun.status, trickyRun.stderr).toBe(0);
    expect(trickyRun.stderr).toBe("");
    expect(trickyRun.stdout).toContain("Coverage: 4/4 valid tuples (100%)");
  });

  it("exits 1 with all valid tuples uncovered for an empty valid-header CSV", () => {
    const casesPath = writeFixture("empty.csv", "A,B\n");
    const run = runCli(["verify", matrixPath, "--cases", casesPath]);
    expect(run.status).toBe(1);
    expect(run.stderr).toBe("");
    expect(run.stdout).toContain("Coverage: 0/3 valid tuples (0%)");
    expect(run.stdout).toContain("Uncovered tuples:\nA=a1, B=b2\nA=a2, B=b1\nA=a2, B=b2\n");
  });

  it("exits 2 on malformed JSON/CSV, wrong shapes, missing --cases, and missing files", () => {
    const cases: Array<[string, string]> = [
      ["bad-json.json", "{"],
      ["wrong-shape.json", JSON.stringify({ parameters: {} })],
      ["wrong-entry-shape.json", JSON.stringify({ cases: "nope" })],
      ["missing-header.csv", "A\na1\n"],
      ["unterminated.csv", 'A,B\n"a1,b2\n'],
      ["a.txt", "A,B\na1,b2\n"],
    ];
    for (const [name, content] of cases) {
      const casesPath = writeFixture(name, content);
      const run = runCli(["verify", matrixPath, "--cases", casesPath]);
      expect(run.status, `${name}: ${run.stderr}`).toBe(2);
      expect(run.stdout).toBe("");
      expect(run.stderr, name).toMatch(/^pairgen: error: /);
    }

    const missingFlag = runCli(["verify", matrixPath]);
    expect(missingFlag.status).toBe(2);
    expect(missingFlag.stdout).toBe("");
    expect(missingFlag.stderr).toMatch(/^pairgen: error: /);

    const missingFile = runCli([
      "verify",
      matrixPath,
      "--cases",
      path.join(root, "does-not-exist.csv"),
    ]);
    expect(missingFile.status).toBe(2);
    expect(missingFile.stdout).toBe("");
    expect(missingFile.stderr).toMatch(/^pairgen: error: /);

    const missingMatrix = runCli(["verify", "--cases", writeFixture("ok.csv", "A,B\n")]);
    expect(missingMatrix.status).toBe(2);
    expect(missingMatrix.stdout).toBe("");
    expect(missingMatrix.stderr).toMatch(/^pairgen: error: /);
  });

  it("exits 2 on an invalid matrix before reading cases", () => {
    const badMatrix = writeFixture("bad-matrix.yaml", "parameters:\n  A: []\n");
    const run = runCli(["verify", badMatrix, "--cases", path.join(root, "missing.json")]);
    expect(run.status).toBe(2);
    expect(run.stdout).toBe("");
    expect(run.stderr).toMatch(/^pairgen: error: /);
  });
});
