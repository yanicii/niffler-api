'use strict';

const cheerio = require('cheerio');
const { scrapeItemsFromContext } = require('../services/scraping/cheerioScraper');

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

  try {
    const res = await fetch(url, {
      headers: {
        // Some sites gate responses based on UA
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
    const $ = cheerio.load(html);

    const results = scrapeItemsFromContext($, $.root(), scrapeItemsDef);

    const response = { status: 'SUCCESS', results: results, error: '', meta };
    return { statusCode: 200, headers, body: JSON.stringify(response) };
  } catch (err) {
    const response = { status: 'ERROR', results: [], error: String(err && err.message ? err.message : err), meta };
    return { statusCode: 200, headers, body: JSON.stringify(response) };
  }
};

