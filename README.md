# niffler-swarm

Config-driven web scraping API running on AWS Lambda. Send a URL and a declarative scraping config, get structured data back.

## Endpoints

| Endpoint | Engine | Use case |
|---|---|---|
| `POST /scrape` | Puppeteer (headless Chrome) | JS-rendered pages / SPAs |
| `POST /scrape-slim` | fetch + Cheerio | Static / server-rendered HTML |

Both endpoints are private and require an `X-Api-Key` header.

## Request

```json
{
  "url": "https://example.com/listings",
  "scrapeItems": [
    { "name": "title", "selector": "h1.title", "scrapeType": "text" },
    { "name": "price", "selector": ".price", "scrapeType": "text", "regex": "([\\d.,]+)\\s*€", "dataType": "number" },
    { "name": "link", "selector": "a.detail", "scrapeType": "attribute", "attribute": "href" },
    {
      "name": "items", "selector": ".card", "scrapeType": "list",
      "listItems": [
        { "name": "name", "selector": ".card-title", "scrapeType": "text" }
      ]
    }
  ],
  "meta": { "id": "my-search", "title": "Example" }
}
```

### scrapeItems fields

| Field | Required | Description |
|---|---|---|
| `name` | yes | Key in the output object |
| `selector` | yes | CSS selector |
| `scrapeType` | yes | `"text"`, `"attribute"`, or `"list"` |
| `attribute` | for `attribute` type | HTML attribute to read (e.g. `"href"`) |
| `dataType` | no | `"number"` (handles German `1.234,56` format) or `"boolean"` |
| `regex` | no | Regex to extract from the value (returns capture group 1, or full match) |
| `listItems` | for `list` type | Nested array of scrapeItem definitions |

## Response

```json
{
  "status": "SUCCESS",
  "results": { "title": "Example Listing", "price": 1234.56, "link": "/detail/1", "items": [...] },
  "error": "",
  "meta": { "id": "my-search", "title": "Example" }
}
```

## Setup

```bash
# Install dependencies
npm ci && cd src/niffler-api && npm ci && cd ../niffler-api-slim && npm install && cd ../..

# Run locally
IS_OFFLINE=true npx sls offline

# Deploy
npm run deploy:dev
npm run deploy:prod
```

See `exmaples/` for real scraping configs (Kleinanzeigen, Saga, Wentzel).