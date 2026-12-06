#!/usr/bin/env node
import fs from "node:fs";
import { auditPath, buildDemoReport } from "./linter.js";
import { formatHtml, formatMarkdown, formatTable } from "./reporter.js";

function printHelp(): void {
  console.log(`
promptlint — Zero-dependency LLM prompt & template static analyzer

Usage:
  promptlint [path] [options]

Options:
  --max-tokens <n>    Maximum estimated tokens per prompt (default: 4000)
  --format <fmt>      Output format: table | json | markdown | html (default: table)
  --out <file>        Write report to file
  --fail-on-high      Exit with code 1 if any critical or high finding is detected
  --fail-on-any       Exit with code 1 if any finding is detected
  --demo              Run a zero-config synthetic demo
  -h, --help          Show help
`);
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes("-h") || args.includes("--help")) {
    printHelp();
    process.exit(0);
  }

  let target = ".";
  let maxTokens = 4000;
  let format: "table" | "json" | "markdown" | "html" = "table";
  let outFile: string | undefined;
  let failOnHigh = false;
  let failOnAny = false;
  let demo = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--fail-on-high") failOnHigh = true;
    else if (a === "--fail-on-any") failOnAny = true;
    else if (a === "--demo") demo = true;
    else if (a === "--max-tokens" && args[i + 1]) {
      const n = Number(args[++i]);
      if (!Number.isNaN(n) && n > 0) maxTokens = n;
    } else if (a === "--format" && args[i + 1]) {
      const f = args[++i];
      if (f === "table" || f === "json" || f === "markdown" || f === "html") format = f;
    } else if (a === "--out" && args[i + 1]) {
      outFile = args[++i];
    } else if (!a.startsWith("-")) {
      target = a;
    }
  }

  const report = demo ? buildDemoReport() : auditPath(target, { maxTokens });
  const rendered =
    format === "json"
      ? JSON.stringify(report, null, 2)
      : format === "markdown"
        ? formatMarkdown(report)
        : format === "html"
          ? formatHtml(report)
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
