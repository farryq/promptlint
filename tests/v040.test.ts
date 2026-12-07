import { describe, expect, it } from "vitest";
import { lintPromptText } from "../src/linter.js";

describe("promptlint v0.4.0 rules", () => {
  it("flags PRM011-PII-IN-PROMPT for hardcoded email or SSN", () => {
    const res = lintPromptText(
      "Forward escalations to alice@acme-corp.io and verify SSN 987-65-4321.",
      "support.prompt"
    );
    expect(res.findings.some((f) => f.rule === "PRM011-PII-IN-PROMPT")).toBe(true);
  });

  it("flags PRM012-LONG-UNSTRUCTURED for >1500 char wall of text without headings or XML", () => {
    const longWall = "Always verify every customer billing record carefully before issuing refunds. ".repeat(25);
    const res = lintPromptText(longWall, "wall.prompt");
    expect(res.findings.some((f) => f.rule === "PRM012-LONG-UNSTRUCTURED")).toBe(true);
  });

  it("does not flag PRM012 when Markdown headings are present", () => {
    const structured = "## Role\n" + "Always verify every customer billing record carefully. ".repeat(35);
    const res = lintPromptText(structured, "structured.prompt");
    expect(res.findings.some((f) => f.rule === "PRM012-LONG-UNSTRUCTURED")).toBe(false);
  });
});
