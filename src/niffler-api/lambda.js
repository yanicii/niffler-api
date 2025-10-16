'use strict';

const { createLambdaPuppeteer, createLocalPuppeteer } = require('./util/browser');
const { scrapeItemsFromContext } = require('../services/scraping/puppeteerScraper');
const OFFLINE = process.env.IS_OFFLINE === 'true';

function parseBody(event) {
  try {
    const body = typeof event.body === 'string' ? JSON.parse(event.body) : (event.body || {});
    return [body, null];
  } catch (e) {
    return [null, `Invalid JSON body: ${e.message}`];
  }
}

module.exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };

  // Handle CORS preflight
  if (event?.requestContext?.http?.method === 'OPTIONS' || event?.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  }

  const [body, parseErr] = parseBody(event || {});
  if (parseErr) {
    return { statusCode: 400, headers, body: JSON.stringify({ status: 'ERROR', results: [], error: parseErr, meta: {} }) };
  }

  const url = body.url;
  const scrapeItemsDef = body.scrapeItems || [];
  const meta = body.meta || {};
  if (!url) {
    return { statusCode: 400, headers, body: JSON.stringify({ status: 'ERROR', results: [], error: 'Missing "url"', meta }) };
  }

  let browser;
  try {
    browser = await (OFFLINE ? createLocalPuppeteer() : createLambdaPuppeteer());
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'networkidle0' });

    const results = await scrapeItemsFromContext(page, scrapeItemsDef);

    const response = { status: 'SUCCESS', results: results, error: '', meta };
    return { statusCode: 200, headers, body: JSON.stringify(response) };
  } catch (err) {
    const response = { status: 'ERROR', results: [], error: String(err && err.message ? err.message : err), meta };
    return { statusCode: 200, headers, body: JSON.stringify(response) };
  } finally {
    if (browser) {
      try { await browser.close(); } catch (_) {}
    }
  }
};

