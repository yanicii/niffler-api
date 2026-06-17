import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { createLambdaPuppeteer, createLocalPuppeteer, hardenPage } from './util/browser';
import { scrapeItemsFromContext } from '../services/scraping/puppeteerScraper';

const OFFLINE = process.env.IS_OFFLINE === 'true';

function parseBody(event: Partial<APIGatewayProxyEventV2>): [any, string | null] {
  try {
    const body = typeof event.body === 'string' ? JSON.parse(event.body) : (event.body || {});
    return [body, null];
  } catch (e: any) {
    return [null, `Invalid JSON body: ${e.message}`];
  }
}

/**
 * Detect a known anti-bot interstitial so we fail loudly instead of returning an
 * empty-but-SUCCESS result (which reads as "no listings" downstream). Returns a
 * human-readable reason string when the page is a challenge wall, else null.
 *
 * DataDome serves a CAPTCHA page whose body defines `var dd = {...}` referencing
 * `geo.captcha-delivery.com`; the document title collapses to the bare host
 * (e.g. "immowelt.de"). Stealth raises the odds of getting the real page, but the
 * AWS source IP can still trip DataDome's reputation scoring — when it does, this
 * surfaces it clearly.
 */
async function detectAntiBot(page: any): Promise<string | null> {
  try {
    const html: string = await page.content();
    if (html.includes('geo.captcha-delivery.com') || /\bvar\s+dd\s*=\s*\{/.test(html)) {
      return 'blocked by anti-bot (DataDome CAPTCHA) — needs a residential proxy or managed scraping provider';
    }
  } catch (_) {
    // content() can throw on a navigation race; treat as "not detected".
  }
  return null;
}

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };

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

  let browser: any;
  try {
    browser = await (OFFLINE ? createLocalPuppeteer() : createLambdaPuppeteer());
    const page = await browser.newPage();
    await hardenPage(page);
    await page.goto(url, { waitUntil: 'networkidle0' });

    const block = await detectAntiBot(page);
    if (block) {
      const response = { status: 'ERROR', results: [], error: block, meta };
      return { statusCode: 200, headers, body: JSON.stringify(response) };
    }

    const results = await scrapeItemsFromContext(page, scrapeItemsDef);

    const response = { status: 'SUCCESS', results: results, error: '', meta };
    return { statusCode: 200, headers, body: JSON.stringify(response) };
  } catch (err: any) {
    const response = { status: 'ERROR', results: [], error: String(err && err.message ? err.message : err), meta };
    return { statusCode: 200, headers, body: JSON.stringify(response) };
  } finally {
    if (browser) {
      try { await browser.close(); } catch (_) {}
    }
  }
};
