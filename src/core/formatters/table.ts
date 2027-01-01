import type { MatrixParameter, TestCase } from "../model.js";

export function formatTable(parameters: MatrixParameter[], cases: TestCase[]): string {
  const headers = parameters.map((parameter) => parameter.name);
  const rows = cases.map((testCase) => headers.map((header) => testCase.values[header] ?? ""));
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => row[index]?.length ?? 0)),
  );
  const pad = (text: string, width: number) => text.padEnd(width, " ");
  const headerLine = headers.map((header, index) => pad(header, widths[index] ?? 0)).join(" ").trimEnd();
  const separatorLine = widths.map((width) => "-".repeat(width)).join(" ");
  const rowLines = rows.map((row) =>
    row.map((value, index) => pad(value, widths[index] ?? 0)).join(" ").trimEnd(),
  );
  return [headerLine, separatorLine, ...rowLines].join("\n") + "\n";
}
