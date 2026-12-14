import { describe, expect, it } from "vitest";
import { lintPromptText } from "../src/linter.js";

describe("promptlint v0.5.0 rules", () => {
  it("flags PRM013-UNSAFE-EXEC-INSTRUCTION", () => {
    const res = lintPromptText("To clean workspace, run rm -rf /tmp/data or execute eval(code).", "agent.prompt");
    expect(res.findings.some((f) => f.rule === "PRM013-UNSAFE-EXEC-INSTRUCTION")).toBe(true);
  });
});
