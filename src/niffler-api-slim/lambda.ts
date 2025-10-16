import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { load } from 'cheerio';
import { scrapeItemsFromContext } from '../services/scraping/cheerioScraper';

function parseBody(event: Partial<APIGatewayProxyEventV2>): [any, string | null] {
  try {
    const body = typeof event.body === 'string' ? JSON.parse(event.body) : (event.body || {});
    return [body, null];
  } catch (e: any) {
    return [null, `Invalid JSON body: ${e.message}`];
  }
}

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  } as const;

  if (event?.requestContext?.http?.method === 'OPTIONS' || (event as any)?.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  }

  const [body, parseErr] = parseBody(event || {});
  if (parseErr) {
    return { statusCode: 400, headers, body: JSON.stringify({ status: 'ERROR', results: [], error: parseErr, meta: {} }) };
  }

  const url: string | undefined = body.url;
  const scrapeItemsDef: any[] = body.scrapeItems || [];
  const meta: Record<string, any> = body.meta || {};
  if (!url) {
    return { statusCode: 400, headers, body: JSON.stringify({ status: 'ERROR', results: [], error: 'Missing "url"', meta }) };
  }

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
      },
    });

    if (!res.ok) {
      const msg = `HTTP ${res.status} when fetching URL`;
      const response = { status: 'ERROR', results: [], error: msg, meta };
      return { statusCode: 200, headers, body: JSON.stringify(response) };
    }

    const html = await res.text();
    const $ = load(html);

    const results = scrapeItemsFromContext($, $.root(), scrapeItemsDef);

    const response = { status: 'SUCCESS', results: results, error: '', meta };
    return { statusCode: 200, headers, body: JSON.stringify(response) };
  } catch (err: any) {
    const response = { status: 'ERROR', results: [], error: String(err && err.message ? err.message : err), meta };
    return { statusCode: 200, headers, body: JSON.stringify(response) };
  }
};
