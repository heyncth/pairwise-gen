import { describe, expect, it } from "vitest";
import { formatCsv } from "../src/core/formatters/csv.js";
import { formatMarkdown } from "../src/core/formatters/markdown.js";
import { generatePairwise } from "../src/index.js";
import type { MatrixInput } from "../src/index.js";

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let index = 0;
  while (index < text.length) {
    const ch = text[index];
    if (inQuotes) {
      if (ch === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
        index += 1;
        continue;
      }
      field += ch;
      index += 1;
      continue;
    }
    if (ch === '"' && field.length === 0) {
      inQuotes = true;
      index += 1;
      continue;
    }
    if (ch === ",") {
      row.push(field);
      field = "";
      index += 1;
      continue;
    }
    if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      index += 1;
      continue;
    }
    if (ch === "\r" && text[index + 1] === "\n") {
      index += 1;
      continue;
    }
    field += ch;
    index += 1;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const checkout: MatrixInput = {
  parameters: {
    OS: ["Windows", "macOS", "Linux"],
    Browser: ["Chrome", "Firefox", "Safari"],
    Plan: ["Free", "Pro", "Enterprise"],
    Currency: ["USD", "VND"],
  },
};

function summaryFor(result: ReturnType<typeof generatePairwise>): string {
  const { stats } = result;
  return (
    `**Coverage:** ${stats.coveredTuples}/${stats.totalValidTuples} valid tuples ` +
    `(${stats.coveragePercent}%) — ${stats.generatedCases} cases vs ` +
    `${stats.cartesianProduct} Cartesian (${stats.reductionPercent}% reduction), ` +
    `${stats.excludedTuples} excluded`
  );
}

describe("CSV and Markdown formatters", () => {
  it("CSV escapes commas, quotes, and newlines per RFC 4180 and round-trips values", () => {
    const input: MatrixInput = {
      parameters: {
        A: ["plain", "with,comma", 'with"quote', "with\nnewline", "with\r\ncrlf"],
        B: ["x"],
      },
    };
    const result = generatePairwise(input);
    const csv = formatCsv(
      [
        { name: "A", values: input.parameters.A ?? [] },
        { name: "B", values: input.parameters.B ?? [] },
      ],
      result.cases,
    );
    expect(csv.startsWith("\uFEFF")).toBe(false);
    expect(csv.endsWith("\n")).toBe(true);
    const parsed = parseCsv(csv);
    expect(parsed[0]).toEqual(["A", "B"]);
    expect(parsed).toHaveLength(1 + result.cases.length);
    result.cases.forEach((testCase, rowIndex) => {
      expect(parsed[rowIndex + 1]).toEqual([testCase.values.A, testCase.values.B]);
    });
  });

  it("CSV writes header order in declaration order and optional leading id column", () => {
    const input: MatrixInput = {
      parameters: { Zeta: ["z1", "z2"], Alpha: ["a1", "a2"] },
    };
    const result = generatePairwise(input);
    const parameters = [
      { name: "Zeta", values: input.parameters.Zeta ?? [] },
      { name: "Alpha", values: input.parameters.Alpha ?? [] },
    ];
    const plain = formatCsv(parameters, result.cases);
    expect(plain.split("\n")[0]).toBe("Zeta,Alpha");
    const withId = formatCsv(parameters, result.cases, { includeId: true });
    const lines = withId.trimEnd().split("\n");
    expect(lines[0]).toBe("id,Zeta,Alpha");
    lines.slice(1).forEach((line, index) => {
      expect(line.startsWith(`${index + 1},`)).toBe(true);
      expect(line).toBe(`${index + 1},${result.cases[index]?.values.Zeta},${result.cases[index]?.values.Alpha}`);
    });
  });

  it("CSV emits header only when there are no cases", () => {
    const result = generatePairwise({
      parameters: { A: ["a1", "a2"], B: ["b1"] },
      constraints: [
        { exclude: { A: "a1" } },
        { exclude: { A: "a2" } },
      ],
    });
    expect(result.cases).toEqual([]);
    const csv = formatCsv(
      [
        { name: "A", values: ["a1", "a2"] },
        { name: "B", values: ["b1"] },
      ],
      result.cases,
    );
    expect(csv).toBe("A,B\n");
    const withId = formatCsv(
      [
        { name: "A", values: ["a1", "a2"] },
        { name: "B", values: ["b1"] },
      ],
      result.cases,
      { includeId: true },
    );
    expect(withId).toBe("id,A,B\n");
  });

  it("Markdown emits a GFM table in declaration order followed by the compact summary line", () => {
    const result = generatePairwise(checkout);
    const parameters = Object.entries(checkout.parameters).map(([name, values]) => ({
      name,
      values,
    }));
    const markdown = formatMarkdown(parameters, result);
    const lines = markdown.trimEnd().split("\n");
    expect(lines[0]).toBe("| OS | Browser | Plan | Currency |");
    expect(lines[1]).toBe("| --- | --- | --- | --- |");
    const expectedRows = result.cases.map(
      (testCase) =>
        `| ${testCase.values.OS} | ${testCase.values.Browser} | ${testCase.values.Plan} | ${testCase.values.Currency} |`,
    );
    expect(lines.slice(2, 2 + expectedRows.length)).toEqual(expectedRows);
    expect(markdown.trimEnd().endsWith(summaryFor(result))).toBe(true);
    expect(markdown.split(summaryFor(result))).toHaveLength(2);
  });

  it("Markdown escapes pipes, backslashes, and newlines in cells", () => {
    const input: MatrixInput = {
      parameters: {
        "Col|A": ["pipe|value", "back\\slash", "line1\nline2", "crlf\r\nbreak"],
        B: ["x"],
      },
    };
    const result = generatePairwise(input);
    const parameters = Object.entries(input.parameters).map(([name, values]) => ({
      name,
      values,
    }));
    const markdown = formatMarkdown(parameters, result);
    const lines = markdown.trimEnd().split("\n");
    expect(lines[0]).toBe("| Col\\|A | B |");
    expect(lines[1]).toBe("| --- | --- |");
    const dataLines = lines.slice(2, -2);
    expect(dataLines).toContain("| pipe\\|value | x |");
    expect(dataLines).toContain("| back\\\\slash | x |");
    expect(dataLines).toContain("| line1<br>line2 | x |");
    expect(dataLines).toContain("| crlf<br>break | x |");
    expect(lines[lines.length - 1]).toBe(summaryFor(result));
  });

  it("Markdown includeId adds a leading id column without changing the summary", () => {
    const result = generatePairwise(checkout);
    const parameters = Object.entries(checkout.parameters).map(([name, values]) => ({
      name,
      values,
    }));
    const markdown = formatMarkdown(parameters, result, { includeId: true });
    const lines = markdown.trimEnd().split("\n");
    expect(lines[0]).toBe("| id | OS | Browser | Plan | Currency |");
    expect(lines[1]).toBe("| --- | --- | --- | --- | --- |");
    result.cases.forEach((testCase, rowIndex) => {
      expect(lines[rowIndex + 2]?.startsWith(`| ${testCase.id} |`)).toBe(true);
    });
    expect(lines[lines.length - 1]).toBe(summaryFor(result));
  });

  it("Markdown summarizes zero valid tuples correctly", () => {
    const input: MatrixInput = {
      parameters: { A: ["a1", "a2"], B: ["b1"] },
      constraints: [
        { exclude: { A: "a1" } },
        { exclude: { A: "a2" } },
      ],
    };
    const result = generatePairwise(input);
    const markdown = formatMarkdown(
      [
        { name: "A", values: ["a1", "a2"] },
        { name: "B", values: ["b1"] },
      ],
      result,
    );
    expect(markdown.trimEnd().split("\n").at(-1)).toBe(
      "**Coverage:** 0/0 valid tuples (100%) — 0 cases vs 2 Cartesian (100% reduction), 2 excluded",
    );
  });

  it("formatters are deterministic for repeated calls", () => {
    const result = generatePairwise(checkout);
    const parameters = Object.entries(checkout.parameters).map(([name, values]) => ({
      name,
      values,
    }));
    expect(formatCsv(parameters, result.cases)).toBe(formatCsv(parameters, result.cases));
    expect(formatCsv(parameters, result.cases, { includeId: true })).toBe(
      formatCsv(parameters, result.cases, { includeId: true }),
    );
    expect(formatMarkdown(parameters, result)).toBe(formatMarkdown(parameters, result));
    expect(formatMarkdown(parameters, result, { includeId: true })).toBe(
      formatMarkdown(parameters, result, { includeId: true }),
    );
  });
});
