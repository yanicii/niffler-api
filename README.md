# niffler-api

Config-driven web scraping API running on AWS Lambda. Send a URL and a declarative scraping config, get structured JSON back — no per-site scraper code required. Built to be called from other services (e.g. an n8n workflow on a schedule).

- **No code per target site.** A scrape is fully described by a JSON `scrapeItems` config in the request body.
- **Two engines, same contract.** Pick Puppeteer for JS-rendered pages or Cheerio for static HTML — request and response shapes are identical.
- **Stateless HTTP.** One request → one page fetch → structured result.

## Quick start

Both endpoints are private and require an `X-Api-Key` header.

```bash
curl -X POST "https://<api-id>.execute-api.eu-central-1.amazonaws.com/dev/scrape-slim" \
  -H "X-Api-Key: $NIFFLER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://example.com/listings",
    "scrapeItems": [
      { "name": "title", "selector": "h1.title", "scrapeType": "text" }
    ]
  }'
```

The base URL is printed as the `ApiUrl` output of `cdk deploy` (locally, `npm run dev` serves at `http://localhost:3000`). The API key is created by API Gateway under the name `niffler-api-key-<stage>`; the deploy output prints its id, and the value is fetched with `aws apigateway get-api-key --api-key <id> --include-value`.

## Endpoints

The full contract is also described as an OpenAPI 3.0 spec in [`openapi.yaml`](./openapi.yaml) — paste it into [editor.swagger.io](https://editor.swagger.io) or feed it to a client generator.

| Endpoint | Engine | Use it for | Cost / latency |
|---|---|---|---|
| `POST /scrape` | Puppeteer (headless Chrome) | JS-rendered pages, SPAs, content that appears only after scripts run | Slower, more memory (full Chromium) |
| `POST /scrape-slim` | `fetch` + Cheerio | Static or server-rendered HTML | Fast, lightweight |

**Rule of thumb:** try `/scrape-slim` first. If the data you need isn't in the raw HTML (because the site renders it client-side), use `/scrape`.

Both:
- accept the same request body and return the same response shape,
- are **private** (API Gateway `X-Api-Key`),
- support CORS preflight (`OPTIONS` returns `200`),
- run in `eu-central-1`, `nodejs22.x`, 2048 MB, 20 s timeout.

### `/scrape` (Puppeteer)

Launches headless Chrome, navigates to `url`, waits for `networkidle0`, then scrapes. In AWS it uses `@sparticuz/chromium` (bundled into the function, ships its own Chromium binary); falls back to local Puppeteer when `IS_OFFLINE=true` (set automatically by `npm run dev`).

**Anti-bot stealth.** Chrome is driven through `puppeteer-extra` with the
`puppeteer-extra-plugin-stealth` evasions, plus a realistic desktop User-Agent,
`Accept-Language: de-DE`, and a non-default viewport (`util/browser.ts` →
`hardenPage`). This defeats fingerprint-based detection (e.g. DataDome) well enough
that protected `.de` sites scrape cleanly **from a residential IP**. If a known
anti-bot wall is still served, the handler returns `status: "ERROR"` with a
`blocked by anti-bot (DataDome CAPTCHA) …` message instead of an empty success.

> **Caveat — datacenter IP.** Stealth fixes the browser fingerprint but not the
> source IP. DataDome scores AWS/datacenter IP ranges as high-risk on their own, so
> a Lambda request may still be challenged even with stealth (it works locally
> because your machine has a residential IP). Getting consistently past such sites
> from Lambda needs a **residential proxy** or a **managed scraping provider**
> (ScrapingBee / ZenRows / Scrapfly). The intended extension is a pluggable
> "render-via-provider" path selected by env var — not yet implemented.

### `/scrape-slim` (Cheerio)

Fetches the URL with a desktop-Chrome `User-Agent`, parses the returned HTML with Cheerio, then scrapes. Does **not** execute JavaScript. If the upstream responds non-2xx, returns `status: "ERROR"` with `HTTP <code> when fetching URL`.

## Request body

```jsonc
{
  "url": "https://example.com/listings",      // required — page to scrape
  "scrapeItems": [ /* see below */ ],          // what to extract
  "meta": { "id": "my-search", "title": "Example" }  // optional, echoed back verbatim
}
```

### `scrapeItems` fields

Each entry describes one value to extract. `scrapeItems` is processed in order; the result is an object keyed by each item's `name`.

| Field | Required | Description |
|---|---|---|
| `name` | yes | Key in the output object |
| `selector` | yes | CSS selector (evaluated within the current context — see `list`) |
| `scrapeType` | yes | `"text"`, `"attribute"`, or `"list"` |
| `attribute` | for `attribute` | HTML attribute to read (e.g. `"href"`, `"data-href"`) |
| `regex` | no | Extracts from the value: returns **capture group 1** if present, else the full match. Falls back to the raw value if the pattern doesn't match or is invalid |
| `dataType` | no | Post-processes the (regex-extracted) value: `"number"` or `"boolean"` |
| `listItems` | for `list` | Array of nested `scrapeItem` defs, applied to **each** matched element |

Notes on behavior (both engines):

- **Only the first match** is used for `text`/`attribute` (`selector` resolves to one element). Use `list` to get many.
- **Whitespace is normalized** for `text`: `\r\n` and runs of spaces collapse to a single space, then trimmed.
- **Missing element** → the field is set to `""` (empty string), never omitted. A failed extraction is also swallowed to `""`, so the output keys are stable.
- **`number` parsing handles German format**: `"1.234,56 €"` → strips `.`, swaps `,`→`.` → `1234.56`. Non-numeric → `null`. Pair with `regex` to strip the currency symbol first.
- **`boolean`**: `true/1/yes` → `true`, `false/0/no` → `false`, otherwise truthiness of the string.
- **`list` nests**: each element matched by the list `selector` becomes the context for its `listItems` (selectors inside run *relative* to that element). Lists can nest arbitrarily.

### Example — list of apartments

```jsonc
{
  "url": "https://www.example.de/s-wohnung-mieten",
  "scrapeItems": [
    {
      "name": "apartments",
      "selector": ".ad-listitem",
      "scrapeType": "list",
      "listItems": [
        { "name": "link",  "selector": ".aditem", "scrapeType": "attribute", "attribute": "data-href" },
        { "name": "title", "selector": ".text-module-begin", "scrapeType": "text" },
        { "name": "rooms", "selector": ".tags", "scrapeType": "text", "regex": "(\\d+)\\s*Zi\\.", "dataType": "number" },
        { "name": "area",  "selector": ".tags", "scrapeType": "text", "regex": "(\\d+)\\s*m²",   "dataType": "number" }
      ]
    }
  ],
  "meta": { "id": "example", "title": "Example", "linkPrefix": "https://www.example.de" }
}
```

The `meta` object is opaque to the API and returned unchanged. By convention callers (e.g. the n8n workflow) put a stable `id`, a display `title`, and a `linkPrefix` to resolve relative `href`s downstream.

See [`examples/`](./examples) for real, working configs (Kleinanzeigen, Wentzel).

## Response

Same shape for success and error. **HTTP status is `200` even on scrape errors** — check the `status` field, not the HTTP code. (A malformed JSON body or a missing `url` returns `400`.)

```jsonc
{
  "status": "SUCCESS",            // or "ERROR"
  "results": { /* keyed by scrapeItems[].name */ },
  "error": "",                    // populated when status === "ERROR"
  "meta": { "id": "example" }     // echoed from the request
}
```

Success example for the config above:

```json
{
  "status": "SUCCESS",
  "results": {
    "apartments": [
      { "link": "/anzeige/1", "title": "2-Zimmer Altbau", "rooms": 2, "area": 58 },
      { "link": "/anzeige/2", "title": "Helle 3-Zimmer", "rooms": 3, "area": 74 }
    ]
  },
  "error": "",
  "meta": { "id": "example", "title": "Example", "linkPrefix": "https://www.example.de" }
}
```

| `status` | HTTP | When |
|---|---|---|
| `SUCCESS` | 200 | Page fetched and scraped (individual missing fields are `""`, still success) |
| `ERROR` | 200 | Navigation/fetch failed, upstream non-2xx, or scraping threw |
| `ERROR` | 400 | Invalid JSON body, or missing `url` |

## Calling it from another project

1. Get the deployed base URL (`ApiUrl` deploy output) and the API key `niffler-api-key-<stage>` (AWS console → API Gateway → API Keys, or `aws apigateway get-api-key --api-key <id> --include-value`).
2. `POST` your config to `/scrape-slim` (static) or `/scrape` (JS) with the `X-Api-Key` header.
3. Read `status` first; on `SUCCESS`, read `results` keyed by your `scrapeItems[].name`.

Minimal client (TypeScript/`fetch`):

```ts
async function niffle(url: string, scrapeItems: unknown[], meta = {}) {
  const res = await fetch(`${BASE_URL}/scrape-slim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Api-Key': API_KEY },
    body: JSON.stringify({ url, scrapeItems, meta }),
  });
  const data = await res.json();
  if (data.status !== 'SUCCESS') throw new Error(data.error || 'scrape failed');
  return data.results;
}
```

A typical scheduled caller is an n8n workflow that holds an array of `{ url, scrapeItems, meta }` entries and `POST`s each to the API on a timer.

## Development

```bash
# Install dependencies (three separate package.json locations)
npm ci && cd src/niffler-api && npm ci && cd ../niffler-api-slim && npm install && cd ../..

# Run locally — http server invoking the handlers directly on http://localhost:3000
npm run dev              # sets IS_OFFLINE=true and serves /scrape and /scrape-slim

# Test the scraping logic (convert, Cheerio scraper, slim handler)
npm test                 # jest over src/

# Infrastructure (AWS CDK app in cdk/)
npm run cdk:install      # npm ci inside cdk/
npm run cdk:test         # CDK stack assertion tests (jest)
npm run cdk:synth        # synthesize CloudFormation for stage dev

# Deploy
npm run cdk:deploy:dev   # cdk deploy -c stage=dev
npm run cdk:deploy:prod  # cdk deploy -c stage=prod
```

No build step (esbuild bundles TypeScript at deploy time). Two test suites: `npm test` covers the scraping logic in `src/`; `npm run cdk:test` covers the synthesized infrastructure. The local server (`src/local/server.ts`) does **not** enforce the `X-Api-Key` check that API Gateway applies in AWS — it is for logic development only. No linter is configured.

**CI/CD:** Two GitHub Actions workflows.

- **`main.yml`** — continuous checks (typecheck + tests for both `src/` and `cdk/`). Runs automatically on every push to `main` and on pull requests.
- **`deploy.yml`** — manual deploy, from **Actions → "deploy" → "Run workflow"**. The form has two checkboxes, **Deploy to dev** and **Deploy to prod**. It re-runs the `check` job, then `deploy-dev` / `deploy-prod` run only if their box is ticked **and** `check` passed. Nothing deploys on a plain `git push`.

You can also deploy locally with `npm run cdk:deploy:dev` / `:prod`.

## Project layout

```
src/
├── niffler-api/              # POST /scrape   — Puppeteer function
│   ├── lambda.ts             # launches browser, navigates, scrapes
│   └── util/browser.ts       # puppeteer-extra + stealth; @sparticuz/chromium vs local; hardenPage()
├── niffler-api-slim/         # POST /scrape-slim — Cheerio function
│   └── lambda.ts             # fetch HTML, parse, scrape
├── services/scraping/        # shared, bundled into both functions
│   ├── puppeteerScraper.ts   # scrapeItemsFromContext() — Puppeteer
│   ├── cheerioScraper.ts     # scrapeItemsFromContext() — Cheerio
│   └── convert.ts            # convertValue() (German numbers) + extractByRegex()
└── local/server.ts           # dev-only http server (npm run dev), invokes the handlers
```

See [`CLAUDE.md`](./CLAUDE.md) for architecture details aimed at code assistants.

## Responsible use

This is a general-purpose scraping tool. You are responsible for how you use it:

- Respect each target site's Terms of Service and `robots.txt`.
- Don't scrape personal data unlawfully, and don't hammer sites — schedule conservatively and cache.
- The example configs target public real-estate listing pages and are provided to illustrate the config model, not as an endorsement of scraping any particular site.

## License

[MIT](./LICENSE).
