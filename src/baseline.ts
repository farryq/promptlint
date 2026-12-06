import fs from "node:fs";
import path from "node:path";
import type { PromptFinding, PromptReport } from "./linter.js";

export interface PromptlintConfig {
  maxTokens?: number;
  requiredVars?: string[];
  failOnHigh?: boolean;
  baseline?: string;
}

export interface BaselineFile {
  version: 1;
  generatedAt: string;
  count: number;
  fingerprints: string[];
}

export function findingFingerprint(f: PromptFinding): string {
  return `${f.file}::${f.rule}::${f.line}`;
}

export function saveBaseline(destPath: string, findings: PromptFinding[]): BaselineFile {
  const fps = Array.from(new Set(findings.map(findingFingerprint))).sort();
  const payload: BaselineFile = {
    version: 1,
    generatedAt: new Date().toISOString(),
    count: fps.length,
    fingerprints: fps,
  };
  fs.writeFileSync(destPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
  return payload;
}

export function loadBaseline(srcPath: string): Set<string> {
  const raw = JSON.parse(fs.readFileSync(srcPath, "utf8")) as BaselineFile;
  return new Set(Array.isArray(raw.fingerprints) ? raw.fingerprints : []);
}

export function filterReportWithBaseline(
  report: PromptReport,
  baselineSet: Set<string>
): { report: PromptReport; suppressedByBaseline: number } {
  const kept: PromptFinding[] = [];
  let suppressedByBaseline = 0;

  for (const f of report.findings) {
    if (baselineSet.has(findingFingerprint(f))) suppressedByBaseline++;
    else kept.push(f);
  }

  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of kept) bySeverity[f.severity]++;

  return {
    suppressedByBaseline,
    report: {
      ...report,
      totalFindings: kept.length,
      bySeverity,
      findings: kept,
    },
  };
}

export function loadConfig(baseDir: string, explicitPath?: string): PromptlintConfig {
  const candidate = explicitPath
    ? path.resolve(explicitPath)
    : path.join(path.resolve(baseDir), ".promptlintrc.json");
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) return {};
  return JSON.parse(fs.readFileSync(candidate, "utf8")) as PromptlintConfig;
}
