'use strict';

const { convertValue } = require('./convert');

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
  const outItem = {};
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
    } catch (_) {
      outItem[name] = '';
    }
  }
  return outItem;
}

module.exports = { scrapeItemsFromContext };
