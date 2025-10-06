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

async function scrapeText(elHandle) {
  const text = await elHandle.evaluate((el) => el.textContent?.trim() || '');
  return text;
}

async function scrapeAttribute(elHandle, attribute) {
  const val = await elHandle.evaluate((el, attr) => el.getAttribute(attr) || '', attribute);
  return val;
}

async function scrapeList(context, listDef) {
  const results = [];
  const elements = await context.$$(listDef.selector);
  for (const el of elements) {
    const nestedItems = await scrapeItemsFromContext(el, listDef.listItems);
    for (const ni of nestedItems) {
      results.push(ni);
    }
  }
  return results;
}

async function scrapeItemsFromContext(context, itemsDef) {
  const out = [];
  for (const item of itemsDef) {
    const { selector, scrapeType, name } = item;
    if (!selector || !scrapeType || !name) continue;

    try {
      if (scrapeType === 'list') {
        const value = await scrapeList(context, item);
        out.push({ name, value });
        continue;
      }

      const el = await context.$(selector);
      if (!el) {
        out.push({ name, value: '' });
        continue;
      }

      if (scrapeType === 'text') {
        const value = await scrapeText(el);
        out.push({ name, value });
      } else if (scrapeType === 'attribute') {
        const attr = item.attribute;
        const value = attr ? await scrapeAttribute(el, attr) : '';
        out.push({ name, value });
      } else {
        out.push({ name, value: '' });
      }
    } catch (err) {
      out.push({ name: item.name, value: '' });
    }
  }
  return out;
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
    return { statusCode: 400, headers, body: JSON.stringify({ status: 'ERROR', scrapeItems: [], error: parseErr }) };
  }

  const url = body.url;
  const scrapeItemsDef = body.scrapeItems || [];
  if (!url) {
    return { statusCode: 400, headers, body: JSON.stringify({ status: 'ERROR', scrapeItems: [], error: 'Missing "url"' }) };
  }

  let browser;
  try {
    browser = await (OFFLINE ? createLocalPuppeteer() : createLambdaPuppeteer());
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'networkidle0' });

    const results = await scrapeItemsFromContext(page, scrapeItemsDef);

    const response = { status: 'SUCCESS', scrapeItems: results, error: '' };
    return { statusCode: 200, headers, body: JSON.stringify(response) };
  } catch (err) {
    const response = { status: 'ERROR', scrapeItems: [], error: String(err && err.message ? err.message : err) };
    return { statusCode: 200, headers, body: JSON.stringify(response) };
  } finally {
    if (browser) {
      try { await browser.close(); } catch (_) {}
    }
  }
};
