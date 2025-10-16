import { convertValue, extractByRegex } from './convert';

// Using loose any types to avoid adding puppeteer types as a dependency right now
export async function scrapeItemsFromContext(context: any, itemsDef: any[]): Promise<Record<string, any>> {
  async function scrapeText(elHandle: any): Promise<string> {
    const text: string = await elHandle.evaluate((el: any) => el.textContent?.trim() || '');
    const normalized = text.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    return normalized;
  }

  async function scrapeAttribute(elHandle: any, attribute: string): Promise<string> {
    const val: string = await elHandle.evaluate((el: any, attr: string) => el.getAttribute(attr) || '', attribute);
    return val;
  }

  async function scrapeList(ctx: any, listDef: any): Promise<any[]> {
    const results: any[] = [];
    const elements = await ctx.$$(listDef.selector);
    for (const el of elements) {
      const nestedItem = await scrapeItemsFromContext(el, listDef.listItems);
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
        let value = await scrapeText(el);
        value = extractByRegex(value, (item as any).regex);
        outItem[name] = convertValue(value, item.dataType);
      } else if (scrapeType === 'attribute') {
        const attr = item.attribute;
        let value = attr ? await scrapeAttribute(el, attr) : '';
        value = extractByRegex(value, (item as any).regex);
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
