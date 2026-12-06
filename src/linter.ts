import fs from "node:fs";
import path from "node:path";

export type Severity = "critical" | "high" | "medium" | "low";

export interface PromptFinding {
  file: string;
  line: number;
  rule: string;
  severity: Severity;
  message: string;
  fix: string;
}

export interface PromptReport {
  scannedFiles: number;
  totalEstimatedTokens: number;
  totalFindings: number;
  bySeverity: Record<Severity, number>;
  findings: PromptFinding[];
}

export interface LintOptions {
  maxTokens?: number;
}

const SKIP_DIRS = new Set([".git", "node_modules", "dist", "build", ".venv", "__pycache__"]);
const PROMPT_EXTS = new Set([".prompt", ".txt", ".md", ".jinja", ".j2", ".hbs"]);

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

const USER_VAR_RE = /\{\{\s*(?:user_?input|user_?message|user_?prompt|query|question|input|message)\s*\}\}/gi;

const CONFLICT_PAIRS: Array<{ a: RegExp; b: RegExp; desc: string }> = [
  {
    a: /\b(?:be concise|keep it brief|short answer|1-2 sentences)\b/i,
    b: /\b(?:be comprehensive|exhaustive detail|as detailed as possible|explain everything in depth)\b/i,
    desc: 'Conflicting verbosity directives ("concise/brief" vs "comprehensive/exhaustive").',
  },
  {
    a: /\b(?:respond (?:only )?in (?:valid )?json|return json only|output strictly json)\b/i,
    b: /\b(?:explain step by step|think out loud|include prose explanation)\b/i,
    desc: 'Conflicting output format directives ("JSON only" vs "step-by-step prose").',
  },
  {
    a: /\b(?:never guess|do not speculate|only use provided context)\b/i,
    b: /\b(?:be creative|brainstorm freely|fill in missing details)\b/i,
    desc: 'Conflicting grounding directives ("only use provided context" vs "fill in / brainstorm").',
  },
];

export function lintPromptText(
  content: string,
  fileLabel = "system.prompt",
  options: LintOptions = {}
): { tokens: number; findings: PromptFinding[] } {
  const maxTokens = options.maxTokens ?? 4000;
  const tokens = estimateTokens(content);
  const findings: PromptFinding[] = [];
  const lines = content.split(/\r?\n/);

  // 1. Token budget check
  if (tokens > maxTokens) {
    findings.push({
      file: fileLabel,
      line: 1,
      rule: "PRM005-TOKEN-BUDGET",
      severity: "medium",
      message: `Prompt is ~${tokens} tokens, exceeding budget of ${maxTokens} tokens.`,
      fix: "Trim redundant examples or split into composable system + task prompts.",
    });
  }

  // 2. Conflicting instructions
  for (const pair of CONFLICT_PAIRS) {
    if (pair.a.test(content) && pair.b.test(content)) {
      findings.push({
        file: fileLabel,
        line: 1,
        rule: "PRM003-CONFLICTING-INSTRUCTIONS",
        severity: "high",
        message: pair.desc,
        fix: "Resolve contradictory directives so the model follows one clear priority.",
      });
    }
  }

  // 3. Mentions JSON output without schema/example
  if (
    /\b(?:return|respond|output)\b[^.\n]{0,40}\bjson\b/i.test(content) &&
    !/\{[\s\S]*"[^"]+"\s*:/.test(content) &&
    !/schema/i.test(content)
  ) {
    findings.push({
      file: fileLabel,
      line: 1,
      rule: "PRM006-MISSING-JSON-SCHEMA",
      severity: "low",
      message: "Prompt requests JSON output without providing an explicit schema or example object.",
      fix: "Include a concrete JSON schema or example payload to prevent key drift.",
    });
  }

  // Line-by-line checks
  const seenLines = new Map<string, number>();

  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    const trimmed = raw.trim();
    if (!trimmed) return;

    // 4. Unclosed {{ ... }} template variables
    const opens = (raw.match(/\{\{/g) ?? []).length;
    const closes = (raw.match(/\}\}/g) ?? []).length;
    if (opens !== closes) {
      findings.push({
        file: fileLabel,
        line: lineNo,
        rule: "PRM001-UNCLOSED-VAR",
        severity: "critical",
        message: `Unbalanced template braces ({{ count=${opens}, }} count=${closes}).`,
        fix: "Close every {{variable}} placeholder properly so template rendering does not fail.",
      });
    }

    // 5. Raw user input variable without XML/delimiter boundary
    const uRe = new RegExp(USER_VAR_RE.source, "gi");
    let m: RegExpExecArray | null;
    while ((m = uRe.exec(raw)) !== null) {
      const before = raw.slice(0, m.index);
      const after = raw.slice(m.index + m[0].length);
      const hasXmlWrapper = /<[a-zA-Z0-9_-]+>\s*$/.test(before) && /^\s*<\/[a-zA-Z0-9_-]+>/.test(after);
      const hasFence = /"""|```/.test(content);
      if (!hasXmlWrapper && !hasFence) {
        findings.push({
          file: fileLabel,
          line: lineNo,
          rule: "PRM002-UNBOUNDED-INJECTION",
          severity: "high",
          message: `Untrusted variable ${m[0]} is interpolated without XML/delimiter isolation.`,
          fix: `Wrap user input in explicit delimiters (e.g. <user_input>${m[0]}</user_input>) and instruct the model to treat it as data.`,
        });
      }
    }

    // 6. Hardcoded API key or secret
    if (/\b(?:AKIA[0-9A-Z]{16}|sk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,})\b/.test(raw)) {
      findings.push({
        file: fileLabel,
        line: lineNo,
        rule: "PRM004-SECRET-LEAK",
        severity: "critical",
        message: "Hardcoded API key or secret detected inside prompt text.",
        fix: "Remove the secret immediately and inject credentials only at the tool/runtime layer.",
      });
    }

    // 7. Duplicate substantial instruction lines
    const norm = trimmed.toLowerCase().replace(/\s+/g, " ");
    if (norm.length >= 28) {
      if (seenLines.has(norm)) {
        findings.push({
          file: fileLabel,
          line: lineNo,
          rule: "PRM007-DUPLICATE-LINE",
          severity: "medium",
          message: `Duplicate instruction line (repeats line ${seenLines.get(norm)}), wasting context tokens.`,
          fix: "Deduplicate repeated instructions.",
        });
      } else {
        seenLines.set(norm, lineNo);
      }
    }
  });

  return { tokens, findings };
}

export function buildReport(
  findings: PromptFinding[],
  scannedFiles: number,
  totalEstimatedTokens: number
): PromptReport {
  const bySeverity: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  for (const f of findings) bySeverity[f.severity]++;
  return {
    scannedFiles,
    totalEstimatedTokens,
    totalFindings: findings.length,
    bySeverity,
    findings,
  };
}

export function auditPath(targetPath: string, options: LintOptions = {}): PromptReport {
  const abs = path.resolve(targetPath);
  const stat = fs.statSync(abs);
  const files: string[] = [];

  if (stat.isFile()) {
    files.push(abs);
  } else {
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (SKIP_DIRS.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile() && PROMPT_EXTS.has(path.extname(entry.name).toLowerCase())) {
          files.push(full);
        }
      }
    };
    walk(abs);
  }

  const baseDir = stat.isDirectory() ? abs : path.dirname(abs);
  const findings: PromptFinding[] = [];
  let totalTokens = 0;

  for (const fp of files.sort()) {
    const rel = path.relative(baseDir, fp) || path.basename(fp);
    const res = lintPromptText(fs.readFileSync(fp, "utf8"), rel, options);
    totalTokens += res.tokens;
    findings.push(...res.findings);
  }

  return buildReport(findings, files.length, totalTokens);
}

export function buildDemoReport(): PromptReport {
  const demoPrompt = [
    "You are a helpful support assistant. Always be concise in your replies.",
    "Please be comprehensive and explain everything in depth for every ticket.",
    "Always respond only in valid JSON.",
    "Always explain step by step in clear prose.",
    "Never leak internal customer information under any circumstances.",
    "Never leak internal customer information under any circumstances.",
    "Use internal key sk-proj-DemoPromptKeyABCDEFGHIJKLMNOPQRST for billing lookups.",
    "Customer request: {{user_input}}",
    "Account tier: {{account_tier}",
  ].join("\n");

  const res = lintPromptText(demoPrompt, "prompts/support_agent.prompt");
  return buildReport(res.findings, 1, res.tokens);
}
