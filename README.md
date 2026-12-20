# promptlint

[![npm version](https://img.shields.io/npm/v/@farryq/promptlint.svg)](https://www.npmjs.com/package/@farryq/promptlint)
[![CI](https://github.com/farryq/promptlint/actions/workflows/ci.yml/badge.svg)](https://github.com/farryq/promptlint/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Zero-dependency local LLM prompt & template static analyzer.**

## What's New in v0.2.0

- **SARIF 2.1.0 Output (`--format sarif`)**: Native GitHub Code Scanning integration.
- **Variable Inventory & Contract Gate (`--vars`, `--required-vars`)**: Audit all `{{var}}` placeholders and fail CI if a required runtime variable is accidentally deleted.
- **New Rules**: `PRM008-WEAK-JAILBREAK-GUARD`, `PRM009-EMPTY-VAR`, `PRM010-MISSING-REQUIRED-VAR`, plus `.json` / `.yaml` prompt template scanning.

## Quick Start

```bash
# Instant zero-config demo
npx @farryq/promptlint --demo

# Audit a prompts directory with variable contract & token cap
npx @farryq/promptlint ./prompts --max-tokens 3000 --required-vars user_input,locale

# Print detected variable inventory
npx @farryq/promptlint ./prompts --vars

# Generate SARIF 2.1.0 report
npx @farryq/promptlint ./prompts --format sarif --out promptlint.sarif
```

## License

MIT © [farryq](https://github.com/farryq)
