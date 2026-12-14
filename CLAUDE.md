# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

MediaWiki gadget management for elaina.miraheze.org. Manages custom CSS/JS (gadgets and global styles) via a build pipeline that transpiles TypeScript, minifies CSS, and deploys to the wiki using a bot account through the MediaWiki API.

## Commands

```bash
pnpm run build                 # Build: bundle TS/JS (Rolldown, ES2017/CJS) & CSS (LightningCSS), output to dist/
pnpm run deploy                # Build + deploy to wiki via MediaWiki API (requires .env credentials)
pnpm run deploy -- --dry-run   # Preview deployment changes without modifying the wiki
pnpm run typecheck             # Type-check with TypeScript (tsc --noEmit)
pnpm run fmt                   # Format code with oxfmt
pnpm run lint:dev              # Lint scripts/ directory with ESLint
```

Deployment runs automatically via GitHub Actions on push to `main` touching `src/`.

## Directory Structure

```
scripts/              # Build & deploy toolchain (TypeScript, Node.js)
  run.ts              # CLI entry (citty + consola): build | deploy [--dry-run] [--no-build]
  build/
    build.ts          # Bundle JS/TS (Rolldown) + CSS (LightningCSS bundleAsync), wrap in <nowiki>
    definition.ts     # Parse & validate gadget definitions → generate MediaWiki:Gadgets-definition
    schema.ts         # Zod schemas & inferred types for gadget definitions and lists
  deploy/
    deploy.ts         # mwn bot: push dist/ files & delete removed pages, update MediaWiki:Deployment.json
    utils.ts          # node:crypto SHA-256 hashing & deployment diffing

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

## Key Architecture

- **Gadgets**: Each gadget lives in `src/gadgets/{Name}/` with a `definition.yaml` configuring ResourceLoader settings (rights, dependencies, skins, type) plus an `enable` flag and `files` list. Source files follow the `Gadget-*` naming convention.
- **Build pipeline**: Reads and validates all gadget definitions with Zod, resolves enabled gadgets, generates the `MediaWiki:Gadgets-definition` page content. Bundles TS/JS→ES2017/CommonJS single files via Rolldown, and bundles/minifies CSS via LightningCSS. All output is wrapped in `/* <nowiki> */` blocks per MediaWiki convention.
- **Deploy**: Uses `mwn` bot to push `dist/` files to the wiki and remove deleted/disabled pages. Tracks deployed state in `MediaWiki:Deployment.json` (SHA-256 hashes) for incremental updates — only changed files are re-uploaded.
- **Config files**: `.env` holds bot credentials (USERAGENT, PASSWORD).
- **Global styles**: `src/global/` contains site-wide CSS (Common.css, Citizen.css theme) and group-specific styles (interface-admin, sysop, patroller).
