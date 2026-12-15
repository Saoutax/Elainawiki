# AGENTS.md

This file provides guidance to AI coding agents working in the **Elainawiki** repository.

## Project Overview

MediaWiki gadget and site-wide style/script management for `elaina.miraheze.org`. Source files under `src/` are validated, bundled/minified into `dist/` (wrapped in `/* <nowiki> */` blocks), and incrementally deployed to MediaWiki via the `mwn` bot API.

## Commands

Use `pnpm` (configured via `packageManager` in `package.json`):

```bash
pnpm run validate              # Validate all gadget definitions, section list, and source files
pnpm run build                 # Validate definitions, bundle JS/TS (Rolldown) & CSS (LightningCSS) into dist/
pnpm run deploy                # Build + deploy changed/deleted pages to wiki (requires .env credentials)
pnpm run deploy --dry-run      # Build + preview deployment plan without modifying the wiki
pnpm run deploy --no-build     # Deploy existing dist/ without rebuilding
pnpm run deploy --no-delete    # Deploy without deleting removed/disabled pages on the wiki
pnpm run test                  # Run unit tests in tests/ (Vitest)
pnpm run typecheck             # Run TypeScript type check (tsc --noEmit)
pnpm run lint                  # Lint repository with oxlint (type-aware)
pnpm run fmt                   # Format repository with oxfmt
```

## Directory Structure

```text
scripts/                       # Build & deploy CLI toolchain (TypeScript, Node.js ESM; entry: cli.ts)
src/
  gadgets/
    Gadgets-definition-list.yaml  # Section ordering & inclusion list for MediaWiki:Gadgets-definition
    {GadgetName}/
      definition.yaml             # Gadget metadata (ResourceLoader, rights, dependencies, enable, files, etc.)
      Gadget-*.{js,ts,css}        # Gadget entry files (modules can be split locally and imported from entry)
  global/                         # Site-wide JS/TS/CSS (Common.css, Citizen.css, Group-*.css/ts)
  types/                          # Global type augmentations (mediawiki.d.ts, libBottomRightCorner.d.ts)

dist/                             # Generated build output (git-ignored)
.vscode/schemas/                  # JSON Schemas for YAML editor validation
.github/workflows/deploy.yaml     # GitHub Actions auto-deploy on push to `main`
```

## Architecture & Conventions

### Build Pipeline

- **Definition Validation**: `scripts/gadgets/loader.ts` validates every `src/gadgets/{Name}/definition.yaml` and `src/gadgets/Gadgets-definition-list.yaml` using Zod schemas in `scripts/config/schemas.ts`.
    - Enabled gadgets (`enable: true`) must have matching source files for every entry in `files` (`Gadget-<name>` or `.ts` equivalent for `.js`).
    - Disabled gadgets (`enable: false`) are excluded from both `MediaWiki:Gadgets-definition` and `dist/`.
- **JS/TS Bundling**: `scripts/bundler/script.ts` uses `rolldown` to bundle each `Gadget-*.{js,ts}` and `src/global/*.{js,ts}` entry into a self-contained single file (`platform: 'browser'`, `transform.target: 'es2017'`, `format: 'cjs'`, `minify: true`, `codeSplitting: false`). Do not emit shared chunks, as MediaWiki ResourceLoader only loads declared gadget files.
- **CSS Bundling**: `scripts/bundler/style.ts` uses `lightningcss` (`bundleAsync`) to resolve CSS `@import`s and minify output (`minify: true`, `sourceMap: false`).
- **Wiki Wrapping**: `scripts/bundler/wrap.ts` prefixes all built JS/CSS files with the repository warning banner and wraps them in `/* <nowiki> */ ... /* </nowiki> */`.
- **In-Memory Build Result**: `buildAll()` writes `dist/` and returns an in-memory map of `title -> content` so `deploy` avoids re-scanning `dist/` unless `--no-build` is used.

### Deployment Pipeline

- **Incremental Sync**: `scripts/wiki/diff.ts` hashes pages with `node:crypto` SHA-256 and diffs against `MediaWiki:Deployment.json` on the wiki.
- **Page Deletion**: Pages present in `MediaWiki:Deployment.json` but absent from the current build (e.g., disabled or removed gadgets) are automatically deleted on deploy (unless `--no-delete` is passed). `MediaWiki:Gadgets-definition` and `MediaWiki:Deployment.json` are protected from deletion.
- **State Safety**: If `toUpdate` and `toDelete` are both empty, deployment is skipped. If any `save` or `delete` operation fails in `bot.batchOperation`, an error is thrown before updating `MediaWiki:Deployment.json`.
- **Per-Page Git Summaries**: `scripts/wiki/git.ts` uses `simple-git` (`--use-mailmap` / `check-mailmap` with `.mailmap`) to resolve the latest commit (hash, first-line subject, mapped wiki author, and `Co-authored-by` trailers) for each page's source path(s): `src/gadgets/{Name}/` plus any bundled `src/` modules for gadgets, `src/global/{File}` for global pages, and `Gadgets-definition-list.yaml` + `src/gadgets/*/definition.yaml` for `MediaWiki:Gadgets-definition`. Non-bot authors are linked as `[[U:<name>]]` unless excluded in `scripts/config/bot-authors.yaml`. CI checks out full history (`fetch-depth: 0`).
- **Credentials**: Validated via `DeployEnvSchema` (`USERAGENT`, `PASSWORD` in `.env` or GitHub Secrets in CI). Set `USERAGENT` to the wiki operator's approved identifier. The deployment appends it unchanged to the project User-Agent configured in `scripts/config/constants.ts`. `--dry-run` works without credentials by skipping the remote diff and listing built pages.

### Code Style & TypeScript Rules

- **TypeScript (`tsconfig.json`)**: extends `@saoutax/config/tsconfig` (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, `erasableSyntaxOnly: true`, `verbatimModuleSyntax: true`) with `lib: ["ES2024", "DOM", "DOM.Iterable"]`.
- **Oxlint (`oxlint.config.ts`)**: extends `@saoutax/config/oxlint` with type-aware linting (`oxlint-tsgolint`):
    - `func-style: ['error', 'expression']` — use `const fn = () => ...` expressions rather than `function` declarations.
    - `typescript/array-type: ['error', { default: 'array-simple' }]` — write `T[]` for simple types and `Array<T>` for complex types.
    - `typescript/consistent-type-definitions: ['error', 'interface']` — prefer `interface` for object types.
    - `typescript/consistent-type-imports` — use inline `type` imports (`import { type Foo } from '...'`).
    - `unicorn/filename-case: kebabCase` for `scripts/` and `tests/` (disabled for `src/**` due to MediaWiki `Gadget-*.ts` naming; ES2021+ runtime rules are also disabled for `src/**` since gadgets target `es2017`).
- **Formatting (`oxfmt.config.ts`)**: extends `@saoutax/config/oxfmt` (`tabWidth: 4` for code, `tabWidth: 2` for JSON/YAML, `printWidth: 100`, `singleQuote: true`, `trailingComma: 'all'`, `arrowParens: 'avoid'`, `endOfLine: 'lf'`).

## Verification Checklist

After modifying `scripts/` or build/deploy configuration, run:

```bash
pnpm run fmt
pnpm run typecheck
pnpm run lint
pnpm run test
pnpm run validate
pnpm run build
pnpm run deploy --dry-run
```
