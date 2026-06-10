# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**niffler-api** is a config-driven web scraping API deployed as AWS Lambda functions via AWS CDK (app in `cdk/`). It exposes two POST endpoints that accept a URL and a declarative scraping config, returning structured data. An external n8n workflow calls these endpoints on a schedule (config in `config/n8n-config.json`). The Serverless Framework config (`serverless.yml`) remains only for `sls offline` local development.

## Commands

```bash
# Install all dependencies (three separate package.json locations)
npm ci && cd src/niffler-api && npm ci && cd ../niffler-api-slim && npm install && cd ../..

# Run locally (starts API Gateway emulation on localhost)
IS_OFFLINE=true npx sls offline

# CDK (infrastructure lives in cdk/)
npm run cdk:install      # npm ci inside cdk/
npm run cdk:test         # jest assertion tests against the synthesized stack
npm run cdk:synth        # cdk synth -c stage=dev

# Deploy
npm run cdk:deploy:dev   # cdk deploy -c stage=dev
npm run cdk:deploy:prod  # cdk deploy -c stage=prod
```

No build step — esbuild bundles TypeScript at deploy time (NodejsFunction bundling; function `node_modules` must be installed first). Only tests are the CDK stack assertions in `cdk/test/`; no linter configured.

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

- **Puppeteer in Lambda**: Uses `@sparticuz/chromium` via Lambda layer (`chrome-aws-lambda`). Both are marked external in the esbuild bundling config (CDK stack and serverless.yml) — not bundled. The browser factory in `util/browser.ts` conditionally `require()`s chromium (not import) to avoid errors when running locally.
- **Local mode**: Set `IS_OFFLINE=true` to use standard Puppeteer instead of the Lambda Chromium layer.
- **Both scrapers normalize whitespace**: Collapse `\r\n` and multi-spaces to single spaces before returning text.
- **Error handling**: Both handlers catch all errors and return `statusCode: 200` with `status: "ERROR"` — the caller checks the `status` field, not HTTP status.
- **CI/CD**: GitHub Actions deploys to `dev` stage on push to `main` (`main.yml`). Production deploys via the manual `prod` workflow (workflow_dispatch) or locally with `npm run cdk:deploy:prod`. Both run the CDK tests first.
- **API key**: Endpoints require `X-Api-Key`. The CDK stack creates the key `niffler-api-key-<stage>`; fetch its value with `aws apigateway get-api-key --api-key <id> --include-value` (the id is a deploy output).
