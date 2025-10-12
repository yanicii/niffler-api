'use strict';

const cheerio = require('cheerio');

function parseBody(event) {
  try {
    const body = typeof event.body === 'string' ? JSON.parse(event.body) : (event.body || {});
    return [body, null];
  } catch (e) {
    return [null, `Invalid JSON body: ${e.message}`];
  }
}

function convertValue(raw, dataType) {
  if (!dataType) return raw;
  if (dataType === 'number') {
    const num = Number(String(raw).replace(/,/g, '.').trim());
    return Number.isFinite(num) ? num : null;
  }
  if (dataType === 'boolean') {
    const s = String(raw).trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'yes') return true;
    if (s === 'false' || s === '0' || s === 'no') return false;
    return Boolean(s);
  }
  return raw;
}

function scrapeText($, el) {
  const text = $(el).text().trim();
  return text.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

function scrapeAttribute($, el, attribute) {
  const val = $(el).attr(attribute);
  return (val == null ? '' : String(val));
}

function scrapeList($, context, listDef) {
  const results = [];
  const elements = $(context).find(listDef.selector).toArray();
  for (const el of elements) {
    const nestedItem = scrapeItemsFromContext($, el, listDef.listItems);
    results.push(nestedItem);
  }
  return results;
}

function scrapeItemsFromContext($, context, itemsDef) {
  const outItem = {};
  for (const item of itemsDef) {
    const { selector, scrapeType, name } = item;
    if (!selector || !scrapeType || !name) continue;

    try {
      if (scrapeType === 'list') {
        const value = scrapeList($, context, item);
        outItem[name] = value;
        continue;
      }

      const el = $(context).find(selector).get(0);
      if (!el) {
        outItem[name] = '';
        continue;
      }

      if (scrapeType === 'text') {
        const value = scrapeText($, el);
        outItem[name] = convertValue(value, item.dataType);
      } else if (scrapeType === 'attribute') {
        const attr = item.attribute;
        const value = attr ? scrapeAttribute($, el, attr) : '';
        outItem[name] = convertValue(value, item.dataType);
      } else {
        outItem[name] = '';
      }
    } catch (_) {
      outItem[name] = '';
    }
  }
  return outItem;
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
