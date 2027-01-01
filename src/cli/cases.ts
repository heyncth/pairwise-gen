import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { CliError } from "./load.js";

function parseCsvRecords(text: string, source: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let rowStarted = false;
  let inQuotes = false;
  let index = 0;

  while (index < text.length) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
        index += 1;
        continue;
      }
      field += char;
      index += 1;
      continue;
    }
    if (char === '"') {
      if (field.length !== 0) {
        throw new CliError(
          `malformed CSV in '${source}': unexpected quote in unquoted field`,
        );
      }
      inQuotes = true;
      rowStarted = true;
      index += 1;
      continue;
    }
    if (char === ",") {
      record.push(field);
      field = "";
      rowStarted = true;
      index += 1;
      continue;
    }
    if (char === "\r" || char === "\n") {
      if (char === "\r" && text[index + 1] === "\n") {
        index += 2;
      } else {
        index += 1;
      }
      if (rowStarted || record.length > 0 || field.length > 0) {
        record.push(field);
        records.push(record);
      }
      record = [];
      field = "";
      rowStarted = false;
      continue;
    }
    field += char;
    rowStarted = true;
    index += 1;
  }

  if (inQuotes) {
    throw new CliError(`malformed CSV in '${source}': unterminated quoted field`);
  }
  if (rowStarted || record.length > 0 || field.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
}

function parseCsvCases(
  text: string,
  parameterNames: string[],
  source: string,
): unknown[] {
  const withoutBom = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const records = parseCsvRecords(withoutBom, source);
  const header = records[0];
  if (header === undefined) {
    throw new CliError(`malformed CSV in '${source}': missing header row`);
  }
  const columnIndexes = new Map<string, number>();
  header.forEach((name, index) => {
    if (!columnIndexes.has(name)) {
      columnIndexes.set(name, index);
    }
  });
  for (const name of parameterNames) {
    if (!columnIndexes.has(name)) {
      throw new CliError(
        `malformed CSV in '${source}': header missing parameter '${name}'`,
      );
    }
  }
  return records.slice(1).map((cells) => {
    const row: Record<string, string> = {};
    for (const name of parameterNames) {
      const columnIndex = columnIndexes.get(name);
      if (columnIndex === undefined) {
        continue;
      }
      const value = cells[columnIndex];
      if (value !== undefined) {
        row[name] = value;
      }
    }
    return row;
  });
}

function normalizeJsonRow(entry: unknown): unknown {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return entry;
  }
  const record = entry as Record<string, unknown>;
  const values = record.values;
  if (
    Object.prototype.hasOwnProperty.call(record, "values") &&
    values !== null &&
    typeof values === "object" &&
    !Array.isArray(values)
  ) {
    return values;
  }
  return entry;
}

function parseJsonCases(text: string, source: string): unknown[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new CliError(`malformed JSON in '${source}': ${reason}`);
  }
  let list: unknown;
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (
    parsed !== null &&
    typeof parsed === "object" &&
    Object.prototype.hasOwnProperty.call(parsed, "cases") &&
    Array.isArray((parsed as Record<string, unknown>).cases)
  ) {
    list = (parsed as Record<string, unknown>).cases;
  } else {
    throw new CliError(
      `malformed cases JSON in '${source}': expected an array of cases or an object with a 'cases' array`,
    );
  }
  return (list as unknown[]).map(normalizeJsonRow);
}

export function loadCasesFile(
  filePath: string,
  parameterNames: string[],
): unknown[] {
  let text: string;
  try {
    text = readFileSync(filePath, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new CliError(`cannot read cases file '${filePath}': ${reason}`);
  }
  const extension = extname(filePath).toLowerCase();
  if (extension === ".csv") {
    return parseCsvCases(text, parameterNames, filePath);
  }
  if (extension === ".json") {
    return parseJsonCases(text, filePath);
  }
  throw new CliError(
    `unsupported cases file extension '${extension || filePath}'; expected .csv or .json`,
  );
}
