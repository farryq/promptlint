import { describe, expect, it } from "vitest";
import { generatePromptContractJson } from "../src/index.js";

describe("promptlint v0.6.0 generatePromptContractJson", () => {
  it("emits a valid JSON Schema contract for prompt template variables", () => {
    const prompt = "Summarize <doc>{{document_text}}</doc> in {{target_language}}.";
    const schema = generatePromptContractJson(prompt);
    expect(schema.type).toBe("object");
    expect(schema.hasXmlDelimiters).toBe(true);
    expect(schema.required).toEqual(["document_text", "target_language"]);
    expect(schema.properties.document_text.type).toBe("string");
    expect(schema.estimatedTokens).toBeGreaterThan(0);
  });
});
