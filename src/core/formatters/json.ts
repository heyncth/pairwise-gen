import type { GenerationResult } from "../model.js";

export interface JsonOptions {
  omitCertificate?: boolean;
}

export function formatJson(result: GenerationResult, options: JsonOptions = {}): string {
  if (options.omitCertificate === true) {
    const withoutCertificate = {
      name: result.name,
      strength: result.strength,
      stats: result.stats,
      cases: result.cases,
    };
    return `${JSON.stringify(withoutCertificate, null, 2)}\n`;
  }
  return `${JSON.stringify(result, null, 2)}\n`;
}
