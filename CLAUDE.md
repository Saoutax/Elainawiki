# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

MediaWiki gadget management for elaina.miraheze.org. Manages custom CSS/JS (gadgets and global styles) via a build pipeline that bundles TypeScript/JavaScript, minifies CSS, and deploys to the wiki using a bot account through the MediaWiki API.

## Commands

```bash
pnpm run validate              # Validate gadget definitions and source files
pnpm run build                 # Build: bundle TS/JS (Rolldown, ES2017/CJS) & CSS (LightningCSS), output to dist/
pnpm run deploy                # Build + deploy to wiki via MediaWiki API (requires .env credentials)
pnpm run deploy --dry-run      # Preview deployment changes without modifying the wiki
pnpm run test                  # Run unit tests in tests/ (Vitest)
pnpm run typecheck             # Type-check with TypeScript (tsc --noEmit)
pnpm run fmt                   # Format code with oxfmt
pnpm run lint:dev              # Lint scripts/ and tests/ with ESLint
```

Deployment runs automatically via GitHub Actions on push to `main`.

## Directory Structure

```
scripts/              # Build & deploy toolchain (TypeScript, Node.js ESM; entry: cli.ts)
  cli.ts              # CLI entry (citty + consola): validate | build | deploy
  config/             # Constants & Zod schemas (constants.ts, schemas.ts)
  gadgets/            # Definition loader & MediaWiki:Gadgets-definition formatter
  bundler/            # Rolldown JS/TS bundler, LightningCSS style bundler, <nowiki> wrapper
  wiki/               # mwn client, SHA-256 diffing, simple-git summary resolver, deploy orchestrator
tests/                # Vitest unit tests

src/                  # Source code
  gadgets/            # Individual gadget directories
    {GadgetName}/
      definition.yaml # Gadget metadata (RL, rights, deps, files list, enabled flag)
      Gadget-*.js|ts  # Gadget source code
      Gadget-*.css    # Gadget stylesheets
    Gadgets-definition-list.yaml  # Section ordering for the gadget definition page
  global/             # Site-wide CSS/JS (Common.css, Citizen.css, group-specific styles)
  types/              # Type augmentations (mediawiki.d.ts imports types-mediawiki)

dist/                 # Build output (generated, not committed)
.github/workflows/    # CI: GitHub Actions deploy workflow
```
