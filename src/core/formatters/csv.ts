import type { MatrixParameter, TestCase } from "../model.js";

export interface CsvOptions {
  includeId?: boolean;
}

function csvField(text: string): string {
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function formatCsv(
  parameters: MatrixParameter[],
  cases: TestCase[],
  options: CsvOptions = {},
): string {
  const includeId = options.includeId === true;
  const headers = parameters.map((parameter) => parameter.name);
  const lines: string[] = [];
  lines.push(
    [...(includeId ? ["id"] : []), ...headers].map((header) => csvField(header)).join(","),
  );
  for (const testCase of cases) {
    const fields = parameters.map((parameter) =>
      csvField(testCase.values[parameter.name] ?? ""),
    );
    lines.push([...(includeId ? [String(testCase.id)] : []), ...fields].join(","));
  }
  return `${lines.join("\n")}\n`;
}
