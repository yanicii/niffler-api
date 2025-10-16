'use strict';

const { convertValue } = require('./convert');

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

module.exports = { scrapeItemsFromContext };
