# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**niffler-swarm** is a config-driven web scraping API deployed as AWS Lambda functions via Serverless Framework v3. It exposes two POST endpoints that accept a URL and a declarative scraping config, returning structured data. An external n8n workflow calls these endpoints on a schedule (config in `config/n8n-config.json`).

## Commands

```bash
# Install all dependencies (three separate package.json locations)
npm ci && cd src/niffler-api && npm ci && cd ../niffler-api-slim && npm install && cd ../..

# Run locally (starts API Gateway emulation on localhost)
IS_OFFLINE=true npx sls offline

# Deploy
npm run deploy:dev    # sls deploy --stage dev
npm run deploy:prod   # sls deploy --stage prod
```

No build step — esbuild bundles TypeScript at deploy time. No tests or linter configured.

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
│   └── util/browser.ts       # Browser factory (Lambda Chromium layer vs local Puppeteer)
├── niffler-api-slim/         # Cheerio function
│   └── lambda.ts             # Handler: fetch HTML, parse with Cheerio, scrape
└── services/scraping/        # Shared by both functions (bundled into each by esbuild)
    ├── puppeteerScraper.ts   # scrapeItemsFromContext() — Puppeteer implementation
    ├── cheerioScraper.ts     # scrapeItemsFromContext() — Cheerio implementation
    └── convert.ts            # convertValue() (German number format) + extractByRegex()
```

Each function has its own `package.json` with runtime deps. The root `package.json` only has dev/deploy tooling (serverless, esbuild, typescript).

### Scraping Config Model

Scraping is fully driven by the `scrapeItems` array in the request body. Each item has:
- `name` — output key
- `selector` — CSS selector
- `scrapeType` — `"text"` | `"attribute"` | `"list"`
- `attribute` — HTML attribute name (when scrapeType is `"attribute"`)
- `dataType` — `"number"` | `"boolean"` for post-processing (number conversion handles German format: `1.234,56` → `1234.56`)
- `regex` — extract via capture group 1 (or full match if no group)
- `listItems` — nested scrape item defs (when scrapeType is `"list"`, recursively scrapes each matched element)

See `exmaples/` for real request bodies (Kleinanzeigen, Saga, Wentzel).

### Key Details

- **Puppeteer in Lambda**: Uses `@sparticuz/chromium` via Lambda layer (`chrome-aws-lambda`). Both are marked `external` in esbuild config — not bundled. The browser factory in `util/browser.ts` conditionally `require()`s chromium (not import) to avoid errors when running locally.
- **Local mode**: Set `IS_OFFLINE=true` to use standard Puppeteer instead of the Lambda Chromium layer.
- **Both scrapers normalize whitespace**: Collapse `\r\n` and multi-spaces to single spaces before returning text.
- **Error handling**: Both handlers catch all errors and return `statusCode: 200` with `status: "ERROR"` — the caller checks the `status` field, not HTTP status.
- **CI/CD**: GitHub Actions deploys to `dev` stage on push to `main`. Production deploy is manual (`npm run deploy:prod`).
