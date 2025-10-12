'use strict';

const { createLambdaPuppeteer, createLocalPuppeteer } = require('./util/browser');
const OFFLINE = process.env.IS_OFFLINE === 'true';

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

async function scrapeText(elHandle) {
  const text = await elHandle.evaluate((el) => el.textContent?.trim() || '');
  const normalized = text.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return normalized;
}

async function scrapeAttribute(elHandle, attribute) {
  const val = await elHandle.evaluate((el, attr) => el.getAttribute(attr) || '', attribute);
  return val;
}

async function scrapeList(context, listDef) {
  const results = [];
  const elements = await context.$$(listDef.selector);
  for (const el of elements) {
    const nestedItem = await scrapeItemsFromContext(el, listDef.listItems);
    results.push(nestedItem);
  }
  
  return results;
}

async function scrapeItemsFromContext(context, itemsDef) {
  const outItem = {}
  for (const item of itemsDef) {
    const { selector, scrapeType, name } = item;
    if (!selector || !scrapeType || !name) continue;

    try {
      if (scrapeType === 'list') {
        const value = await scrapeList(context, item);
        outItem[name] = value;
        continue;
      }

      const el = await context.$(selector);
      if (!el) {
        outItem[name] = '';
        continue;
      }

      if (scrapeType === 'text') {
        const value = await scrapeText(el);
        outItem[name] = convertValue(value, item.dataType);
      } else if (scrapeType === 'attribute') {
        const attr = item.attribute;
        const value = attr ? await scrapeAttribute(el, attr) : '';
        outItem[name] = convertValue(value, item.dataType);
      } else {
        outItem[name] = '';
      }
    } catch (err) {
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
