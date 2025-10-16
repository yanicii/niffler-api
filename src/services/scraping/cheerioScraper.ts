import { convertValue, extractByRegex } from './convert';

// Minimal typing to avoid adding external types, cheerio provides types but keep it loose here
export function scrapeItemsFromContext($: any, context: any, itemsDef: any[]): Record<string, any> {
  function scrapeText($local: any, el: any): string {
    const text: string = $local(el).text().trim();
    return text.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  function scrapeAttribute($local: any, el: any, attribute: string): string {
    const val = $local(el).attr(attribute);
    return (val == null ? '' : String(val));
  }

  function scrapeList($local: any, ctx: any, listDef: any): any[] {
    const results: any[] = [];
    const elements = $local(ctx).find(listDef.selector).toArray();
    for (const el of elements) {
      const nestedItem = scrapeItemsFromContext($local, el, listDef.listItems);
      results.push(nestedItem);
    }
    return results;
  }

  const outItem: Record<string, any> = {};
  for (const item of itemsDef) {
    const { selector, scrapeType, name } = item || {};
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
        let value = scrapeText($, el);
        value = extractByRegex(value, (item as any).regex);
        outItem[name] = convertValue(value, (item as any).dataType);
      } else if (scrapeType === 'attribute') {
        const attr = (item as any).attribute as string | undefined;
        let value = attr ? scrapeAttribute($, el, attr) : '';
        value = extractByRegex(value, (item as any).regex);
        outItem[name] = convertValue(value, (item as any).dataType);
      } else {
        outItem[name] = '';
      }
    } catch (_) {
      outItem[name] = '';
    }
  }
  return outItem;
}
