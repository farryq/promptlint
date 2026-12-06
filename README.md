# promptlint

**Zero-dependency local LLM prompt & template static analyzer.**

Catch unclosed `{{variable}` placeholders, unisolated `{{user_input}}` prompt-injection surfaces, contradictory instructions ("be concise" vs "exhaustive detail", "JSON only" vs "step-by-step prose"), hardcoded API keys, missing JSON schemas, duplicate lines, and token budget overflows in < 1 second.

## Quick Start

```bash
# Instant zero-config demo
npx @farryq/promptlint --demo

# Audit a prompts directory
npx @farryq/promptlint ./prompts --max-tokens 3000

# CI gate on Critical / High issues
npx @farryq/promptlint ./prompts --fail-on-high --format markdown

# Generate standalone HTML report
npx @farryq/promptlint ./prompts --format html --out promptlint-report.html
```

## GitHub Actions

```yaml
- uses: farryq/promptlint@v0.1.0
  with:
    path: ./prompts
    max-tokens: "4000"
    fail-on-high: "true"
    format: markdown
```

## License

MIT © [farryq](https://github.com/farryq)
