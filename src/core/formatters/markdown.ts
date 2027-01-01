import type { GenerationResult, MatrixParameter } from "../model.js";

export interface MarkdownOptions {
  includeId?: boolean;
}

function markdownCell(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\r\n|\r|\n/g, "<br>");
}

export function formatMarkdown(
  parameters: MatrixParameter[],
  result: GenerationResult,
  options: MarkdownOptions = {},
): string {
  const includeId = options.includeId === true;
  const headers = parameters.map((parameter) => parameter.name);
  const headerCells = [...(includeId ? ["id"] : []), ...headers];
  const lines: string[] = [];
  lines.push(`| ${headerCells.map((header) => markdownCell(header)).join(" | ")} |`);
  lines.push(`| ${headerCells.map(() => "---").join(" | ")} |`);
  for (const testCase of result.cases) {
    const cells = parameters.map((parameter) =>
      markdownCell(testCase.values[parameter.name] ?? ""),
    );
    lines.push(
      `| ${[...(includeId ? [String(testCase.id)] : []), ...cells].join(" | ")} |`,
    );
  }
  const { stats } = result;
  const summary =
    `**Coverage:** ${stats.coveredTuples}/${stats.totalValidTuples} valid tuples ` +
    `(${stats.coveragePercent}%) — ${stats.generatedCases} cases vs ` +
    `${stats.cartesianProduct} Cartesian (${stats.reductionPercent}% reduction), ` +
    `${stats.excludedTuples} excluded`;
  lines.push("");
  lines.push(summary);
  return `${lines.join("\n")}\n`;
}
