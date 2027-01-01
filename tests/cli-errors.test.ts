import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const cli = resolve(process.cwd(), "dist/cli/index.js");
const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "pairgen-cli-validate-"));
  tempDirs.push(dir);
  return dir;
}

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("CLI schema error model", () => {
  it("exits 2 with stderr message and empty stdout on invalid constraint reference", () => {
    const dir = tempDir();
    const matrixPath = join(dir, "bad-ref.yaml");
    writeFileSync(
      matrixPath,
      [
        "parameters:",
        "  OS: [Windows, Linux]",
        "  Browser: [Chrome, Safari]",
        "constraints:",
        "  - exclude: { OS: Linux, Browser: IE }",
        "",
      ].join("\n"),
    );
    const result = runCli(["generate", matrixPath]);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/^pairgen: error: .*Browser/);
  });

  it("exits 2 on malformed YAML and on invalid strength override", () => {
    const dir = tempDir();
    const badYaml = join(dir, "bad.yaml");
    writeFileSync(badYaml, "parameters: [unclosed\n");
    const badYamlResult = runCli(["generate", badYaml]);
    expect(badYamlResult.status).toBe(2);
    expect(badYamlResult.stdout).toBe("");
    expect(badYamlResult.stderr).toMatch(/^pairgen: error: /);

    const valid = join(dir, "valid.yaml");
    writeFileSync(
      valid,
      ["parameters:", "  OS: [Windows, Linux]", "  Browser: [Chrome, Safari]", ""].join("\n"),
    );
    const badStrength = runCli(["generate", valid, "--strength", "3"]);
    expect(badStrength.status).toBe(2);
    expect(badStrength.stdout).toBe("");
    expect(badStrength.stderr).toMatch(/^pairgen: error: strength/);

    const nonNumeric = runCli(["generate", valid, "--strength", "abc"]);
    expect(nonNumeric.status).toBe(2);
    expect(nonNumeric.stderr).toMatch(/^pairgen: error: strength/);
  });

  it("exits 2 on unknown flag and on empty parameter list", () => {
    const dir = tempDir();
    const emptyParams = join(dir, "empty.yaml");
    writeFileSync(emptyParams, "parameters: {}\n");
    const emptyResult = runCli(["generate", emptyParams]);
    expect(emptyResult.status).toBe(2);
    expect(emptyResult.stdout).toBe("");
    expect(emptyResult.stderr).toMatch(/^pairgen: error: parameters/);

    const valid = join(dir, "valid.yaml");
    writeFileSync(
      valid,
      ["parameters:", "  OS: [Windows, Linux]", "  Browser: [Chrome, Safari]", ""].join("\n"),
    );
    const unknownFlag = runCli(["generate", valid, "--nope"]);
    expect(unknownFlag.status).toBe(2);
    expect(unknownFlag.stdout).toBe("");
    expect(unknownFlag.stderr).toMatch(/^pairgen: error: /);
  });
});
