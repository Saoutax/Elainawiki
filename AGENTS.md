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
pnpm run deploy -- --dry-run   # Build + preview deployment plan without modifying the wiki
pnpm run deploy -- --no-build  # Deploy existing dist/ without rebuilding
pnpm run deploy -- --no-delete # Deploy without deleting removed/disabled pages on the wiki
pnpm run test                  # Run unit tests in scripts/__tests__/ (node:test via tsx)
pnpm run typecheck             # Run TypeScript type check (tsc --noEmit)
pnpm run lint:dev              # Lint scripts/ with ESLint
pnpm run fmt                   # Format repository with oxfmt
```

## Directory Structure

```text
scripts/                       # Build & deploy CLI toolchain (TypeScript, Node.js ESM)
  cli.ts                       # CLI entry (citty + consola): validate | build | deploy
  config/
    constants.ts               # Centralized paths, MediaWiki page titles, banner, bot config
    schemas.ts                 # Zod schemas & inferred types (GadgetDefinition, GadgetList, DeployEnv)
  gadgets/
    loader.ts                  # Load & validate definition.yaml + Gadgets-definition-list.yaml
    formatter.ts               # Render MediaWiki:Gadgets-definition content
  bundler/
    index.ts                   # Orchestrate build into dist/ & return in-memory BuildResult
    script.ts                  # Single-file JS/TS bundling (Rolldown: ES2017/CJS, minified)
    style.ts                   # CSS bundling & minification (LightningCSS bundleAsync)
    wrap.ts                    # Banner + /* <nowiki> */ wrapper
  wiki/
    client.ts                  # Authenticated mwn bot wrapper (read, batch save/delete, state update)
    diff.ts                    # node:crypto SHA-256 hashing & deployment diffing (create/update/delete)
    git.ts                     # simple-git per-path commit & Co-authored-by summary resolver
    deploy.ts                  # Deployment orchestrator (build/load -> diff -> git summary -> preview/push)
  __tests__/                   # Unit tests for pure modules (formatter, diff, git)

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
- **Per-Page Git Summaries**: `scripts/wiki/git.ts` uses `simple-git` to resolve the latest commit (hash, subject, author, and `Co-authored-by` trailers) for each page's source path(s): `src/gadgets/{Name}/` plus any bundled `src/` modules for gadgets, `src/global/{File}` for global pages, and `Gadgets-definition-list.yaml` + `src/gadgets/*/definition.yaml` for `MediaWiki:Gadgets-definition`. CI checks out full history (`fetch-depth: 0`).
- **Credentials**: Validated via `DeployEnvSchema` (`USERAGENT`, `PASSWORD` in `.env` or GitHub Secrets in CI). `--dry-run` works without credentials by skipping the remote diff and listing built pages.

### Code Style & TypeScript Rules

- **TypeScript (`tsconfig.json`)**: `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `noPropertyAccessFromIndexSignature: true`, `verbatimModuleSyntax: true`.
- **ESLint (`eslint.config.js`)**:
    - 4-space indentation, single quotes, semicolons, `curly`, `eqeqeq`.
    - `func-style: 'error'` — use `const fn = () => ...` expressions rather than `function` declarations.
    - `@typescript-eslint/array-type: 'generic'` — write `Array<T>`, not `T[]`.
    - `@typescript-eslint/consistent-type-definitions` — prefer `interface` for object types.
    - `@typescript-eslint/consistent-type-imports` — use `import type`.
    - `@typescript-eslint/consistent-generic-constructors: 'type-annotation'` — e.g. `const s: Set<string> = new Set();`.
- **Formatting (`.oxfmtrc.json`)**: `oxfmt` with `tabWidth: 4`, `printWidth: 100`, `singleQuote: true`, `trailingComma: 'all'`, `arrowParens: 'avoid'`, `endOfLine: 'lf'`.

## Verification Checklist

After modifying `scripts/` or build/deploy configuration, run:

```bash
pnpm run fmt
pnpm run typecheck
pnpm run lint:dev
pnpm run test
pnpm run validate
pnpm run build
pnpm run deploy -- --dry-run
```
