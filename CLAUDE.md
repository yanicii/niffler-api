# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**niffler-api** is a config-driven web scraping API deployed as AWS Lambda functions via AWS CDK (app in `cdk/`). It exposes two POST endpoints that accept a URL and a declarative scraping config, returning structured data. It is typically called on a schedule by an external workflow (e.g. n8n) that holds an array of `{ url, scrapeItems, meta }` entries. Local development uses a small dependency-free http server (`src/local/server.ts`, `npm run dev`) that invokes the handlers directly.

## Commands

```bash
# Install all dependencies (three separate package.json locations)
npm ci && cd src/niffler-api && npm ci && cd ../niffler-api-slim && npm install && cd ../..

# Run locally (http server on localhost:3000, IS_OFFLINE=true)
npm run dev

# Test the scraping logic (jest over src/)
npm test

# CDK (infrastructure lives in cdk/)
npm run cdk:install      # npm ci inside cdk/
npm run cdk:test         # jest assertion tests against the synthesized stack
npm run cdk:synth        # cdk synth -c stage=dev

# Deploy
npm run cdk:deploy:dev   # cdk deploy -c stage=dev
npm run cdk:deploy:prod  # cdk deploy -c stage=prod
```

No build step — esbuild bundles TypeScript at deploy time (NodejsFunction bundling; function `node_modules` must be installed first). Two test suites: `npm test` (scraping logic in `src/`) and `npm run cdk:test` (synthesized stack in `cdk/test/`). No linter configured.

## Architecture

### Two Lambda Functions, Shared Scraping Logic

```
POST /scrape      → niffler-api      (Puppeteer + headless Chrome)  → for JS-rendered SPAs
POST /scrape-slim → niffler-api-slim (fetch + Cheerio)              → for static HTML pages
```

Both endpoints are **private** (require `X-Api-Key` header via API Gateway). Both return the same response shape: `{ status, results, error, meta }`.

### Source Layout

```
src/
├── niffler-api/              # Puppeteer function
│   ├── lambda.ts             # Handler: launches browser, navigates, scrapes
│   └── util/browser.ts       # Browser factory (bundled @sparticuz/chromium vs local Puppeteer)
├── niffler-api-slim/         # Cheerio function
│   └── lambda.ts             # Handler: fetch HTML, parse with Cheerio, scrape
└── services/scraping/        # Shared by both functions (bundled into each by esbuild)
│   ├── puppeteerScraper.ts   # scrapeItemsFromContext() — Puppeteer implementation
│   ├── cheerioScraper.ts     # scrapeItemsFromContext() — Cheerio implementation
│   └── convert.ts            # convertValue() (German number format) + extractByRegex()
└── local/server.ts          # dev-only http server (npm run dev), invokes the handlers
```

Each function has its own `package.json` with runtime deps. The root `package.json` only has dev/test/deploy tooling (esbuild, typescript, tsx, jest).

### Scraping Config Model

Scraping is fully driven by the `scrapeItems` array in the request body. Each item has:
- `name` — output key
- `selector` — CSS selector
- `scrapeType` — `"text"` | `"attribute"` | `"list"`
- `attribute` — HTML attribute name (when scrapeType is `"attribute"`)
- `dataType` — `"number"` | `"boolean"` for post-processing (number conversion handles German format: `1.234,56` → `1234.56`)
- `regex` — extract via capture group 1 (or full match if no group)
- `listItems` — nested scrape item defs (when scrapeType is `"list"`, recursively scrapes each matched element)

See `examples/` for real request bodies (Kleinanzeigen, Wentzel).

### Key Details

- **Anti-bot stealth**: The Puppeteer engine drives Chrome via `puppeteer-extra` + `puppeteer-extra-plugin-stealth` (registered once in `util/browser.ts`), with a realistic UA / `Accept-Language: de-DE` / viewport applied per page by `hardenPage()`. The stealth plugin lazy-loads its evasions via dynamic `require()`, which esbuild cannot statically bundle — so both `puppeteer-extra` and `puppeteer-extra-plugin-stealth` are kept **external** via CDK `bundling.nodeModules` (alongside `@sparticuz/chromium`) and installed into the function package. This beats fingerprint detection (DataDome) from a **residential** IP, but NOT the AWS datacenter IP reputation — Lambda requests to such sites may still be challenged; the handler's `detectAntiBot()` then returns `status: "ERROR"` with a DataDome message rather than an empty success. Next step for those sites is a pluggable residential-proxy / managed-provider fetch path (not yet built).
- **Puppeteer in Lambda**: Uses `@sparticuz/chromium` (a runtime dependency of the `niffler-api` function), which ships its own headless Chromium binary. CDK bundles it via `bundling.nodeModules: ['@sparticuz/chromium']` so esbuild leaves it external and installs it into the function package (the `.br` binary resolves by relative path and must not be bundled). The major version of `@sparticuz/chromium` must match the Chromium that the installed `puppeteer` drives (currently puppeteer 25 → Chromium 149 → `@sparticuz/chromium@^149`). The browser factory in `util/browser.ts` conditionally `require()`s chromium (not import) to avoid errors when running locally.
- **Local mode**: `npm run dev` sets `IS_OFFLINE=true`, which makes the Puppeteer function use standard bundled Puppeteer's Chromium instead of `@sparticuz/chromium`. The local server does not enforce the `X-Api-Key` check.
- **Both scrapers normalize whitespace**: Collapse `\r\n` and multi-spaces to single spaces before returning text.
- **Error handling**: Both handlers catch all errors and return `statusCode: 200` with `status: "ERROR"` — the caller checks the `status` field, not HTTP status.
- **CI/CD**: Two workflows. `main.yml` = continuous checks (typecheck + tests for root and cdk), on push to `main` + pull_request + manual dispatch; no deploy. `deploy.yml` = manual `workflow_dispatch` only, with boolean inputs `deploy_dev` / `deploy_prod`; it re-runs `check`, then `deploy-dev`/`deploy-prod` `need: check` and gate on `if: inputs.deploy_xxx`. (Required-reviewer environment gates were dropped: they need a public repo or paid plan; this repo is private.) Local deploys: `npm run cdk:deploy:dev` / `:prod`.
- **API key**: Endpoints require `X-Api-Key`. The CDK stack creates the key `niffler-api-key-<stage>`; fetch its value with `aws apigateway get-api-key --api-key <id> --include-value` (the id is a deploy output).
