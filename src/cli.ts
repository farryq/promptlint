#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { auditPath, buildDemoReport, generatePromptContractJson } from "./linter.js";
import { filterReportWithBaseline, loadBaseline, loadConfig, saveBaseline } from "./baseline.js";
import { formatHtml, formatMarkdown, formatSarif, formatTable } from "./reporter.js";

function printHelp(): void {
  console.log(`
promptlint v0.7.0 — Zero-dependency LLM prompt & template static analyzer

Usage:
  promptlint [path] [options]

Options:
  --max-tokens <n>        Maximum estimated tokens per prompt (default: 4000)
  --required-vars <list>  Comma-separated variable names that must exist in templates
  --vars                  Print only the detected template variable inventory (JSON)
  --contract <file>       Emit JSON Schema variable contract for a prompt template file
  --config <file>         Path to .promptlintrc.json config file
  --save-baseline <file>  Save current findings as a baseline JSON file
  --baseline <file>       Only report new findings not present in baseline JSON
  --format <fmt>          Output format: table | json | markdown | html | sarif (default: table)
  --out <file>            Write report to file
  --fail-on-high          Exit with code 1 if any critical or high finding is detected
  --fail-on-any           Exit with code 1 if any finding is detected
  --demo                  Run a zero-config synthetic demo
  -v, --version           Show version
  -h, --help              Show help
`);
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes("-v") || args.includes("--version")) {
    console.log("0.7.0");
    process.exit(0);
  }
  if (args.includes("-h") || args.includes("--help")) {
    printHelp();
    process.exit(0);
  }

  let target = ".";
  let maxTokens: number | undefined;
  let format: "table" | "json" | "markdown" | "html" | "sarif" = "table";
  let outFile: string | undefined;
  let configPath: string | undefined;
  let saveBaselinePath: string | undefined;
  let baselinePath: string | undefined;
  let failOnHigh = false;
  let failOnAny = false;
  let showVarsOnly = false;
  let contractFile: string | undefined;
  let demo = false;
  const requiredVars: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--fail-on-high") failOnHigh = true;
    else if (a === "--fail-on-any") failOnAny = true;
    else if (a === "--vars") showVarsOnly = true;
    else if (a === "--contract" && args[i + 1]) contractFile = args[++i];
    else if (a === "--demo") demo = true;
    else if (a === "--config" && args[i + 1]) configPath = args[++i];
    else if (a === "--save-baseline" && args[i + 1]) saveBaselinePath = args[++i];
    else if (a === "--baseline" && args[i + 1]) baselinePath = args[++i];
    else if (a === "--max-tokens" && args[i + 1]) {
      const n = Number(args[++i]);
      if (!Number.isNaN(n) && n > 0) maxTokens = n;
    } else if (a === "--required-vars" && args[i + 1]) {
      for (const v of args[++i].split(",")) {
        if (v.trim()) requiredVars.push(v.trim());
      }
    } else if (a === "--format" && args[i + 1]) {
      const f = args[++i];
      if (f === "table" || f === "json" || f === "markdown" || f === "html" || f === "sarif") {
        format = f;
      }
    } else if (a === "--out" && args[i + 1]) outFile = args[++i];
    else if (!a.startsWith("-")) target = a;
  }

  if (contractFile) {
    const raw = fs.readFileSync(path.resolve(contractFile), "utf8");
    const schemaJson = JSON.stringify(generatePromptContractJson(raw), null, 2);
    if (outFile) {
      fs.writeFileSync(outFile, schemaJson + "\n", "utf8");
      console.log(`Wrote prompt contract schema to ${outFile}`);
    } else {
      console.log(schemaJson);
    }
    process.exit(0);
  }

  let report = demo
    ? buildDemoReport()
    : (() => {
        const baseDir = fs.statSync(path.resolve(target)).isDirectory()
          ? path.resolve(target)
          : path.dirname(path.resolve(target));
        const cfg = loadConfig(baseDir, configPath);
        if (cfg.failOnHigh) failOnHigh = true;
        if (!baselinePath && cfg.baseline) baselinePath = cfg.baseline;
        return auditPath(target, {
          maxTokens: maxTokens ?? cfg.maxTokens ?? 4000,
          requiredVars: [...(cfg.requiredVars ?? []), ...requiredVars],
        });
      })();

  if (showVarsOnly) {
    console.log(JSON.stringify(report.detectedVariables, null, 2));
    process.exit(0);
  }

  if (!demo && saveBaselinePath) {
    const saved = saveBaseline(saveBaselinePath, report.findings);
    console.log(`Saved baseline with ${saved.count} finding(s) to ${saveBaselinePath}`);
  }

  if (!demo && baselinePath && fs.existsSync(baselinePath)) {
    report = filterReportWithBaseline(report, loadBaseline(baselinePath)).report;
  }

  const rendered =
    format === "json"
      ? JSON.stringify(report, null, 2)
      : format === "markdown"
        ? formatMarkdown(report)
        : format === "html"
          ? formatHtml(report)
          : format === "sarif"
            ? formatSarif(report)
            : formatTable(report);

  if (outFile) {
    fs.writeFileSync(outFile, rendered, "utf8");
    console.log(`Wrote report to ${outFile}`);
  } else {
    console.log(rendered);
  }

  if (!demo) {
    if (failOnAny && report.totalFindings > 0) process.exit(1);
    if (failOnHigh && (report.bySeverity.critical > 0 || report.bySeverity.high > 0)) {
      process.exit(1);
    }
  }
}

main();
