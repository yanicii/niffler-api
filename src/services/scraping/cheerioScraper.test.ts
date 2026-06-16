import { load } from 'cheerio';
import { scrapeItemsFromContext } from './cheerioScraper';

function scrape(html: string, itemsDef: any[]) {
  const $ = load(html);
  return scrapeItemsFromContext($, $.root(), itemsDef);
}

describe('cheerioScraper.scrapeItemsFromContext', () => {
  it('extracts text from the first matching element', () => {
    const out = scrape('<h1 class="title">Hello</h1>', [
      { name: 'title', selector: 'h1.title', scrapeType: 'text' },
    ]);
    expect(out).toEqual({ title: 'Hello' });
  });

  it('normalizes whitespace in text (newlines and runs of spaces collapse)', () => {
    const out = scrape('<p class="x">  foo\r\n   bar    baz  </p>', [
      { name: 'x', selector: '.x', scrapeType: 'text' },
    ]);
    expect(out).toEqual({ x: 'foo bar baz' });
  });

  it('reads an attribute', () => {
    const out = scrape('<a class="l" href="/anzeige/1">link</a>', [
      { name: 'link', selector: 'a.l', scrapeType: 'attribute', attribute: 'href' },
    ]);
    expect(out).toEqual({ link: '/anzeige/1' });
  });

  it('uses only the first match for text/attribute', () => {
    const out = scrape('<p class="x">first</p><p class="x">second</p>', [
      { name: 'x', selector: '.x', scrapeType: 'text' },
    ]);
    expect(out).toEqual({ x: 'first' });
  });

  it('sets missing elements to empty string (never omits the key)', () => {
    const out = scrape('<div></div>', [
      { name: 'missing', selector: '.nope', scrapeType: 'text' },
    ]);
    expect(out).toEqual({ missing: '' });
  });

  it('returns empty string for an attribute that is absent on the element', () => {
    const out = scrape('<a class="l">no href</a>', [
      { name: 'link', selector: 'a.l', scrapeType: 'attribute', attribute: 'href' },
    ]);
    expect(out).toEqual({ link: '' });
  });

  it('applies regex then dataType (number, German format)', () => {
    const out = scrape('<span class="tags">2 Zi. · 58 m²</span>', [
      { name: 'rooms', selector: '.tags', scrapeType: 'text', regex: '(\\d+)\\s*Zi\\.', dataType: 'number' },
    ]);
    expect(out).toEqual({ rooms: 2 });
  });

  it('skips items missing name, selector, or scrapeType', () => {
    const out = scrape('<p class="x">keep</p>', [
      { name: 'x', selector: '.x', scrapeType: 'text' },
      { selector: '.x', scrapeType: 'text' }, // no name
      {},
    ]);
    expect(out).toEqual({ x: 'keep' });
  });

  describe('list', () => {
    const html = `
      <ul>
        <li class="item"><a class="l" data-href="/1">Apartment A</a><span class="price">1.200 €</span></li>
        <li class="item"><a class="l" data-href="/2">Apartment B</a><span class="price">950 €</span></li>
      </ul>`;

    it('scrapes each matched element with relative selectors', () => {
      const out = scrape(html, [
        {
          name: 'apartments',
          selector: 'li.item',
          scrapeType: 'list',
          listItems: [
            { name: 'link', selector: 'a.l', scrapeType: 'attribute', attribute: 'data-href' },
            { name: 'title', selector: 'a.l', scrapeType: 'text' },
            { name: 'price', selector: '.price', scrapeType: 'text', regex: '([\\d\\.]+)', dataType: 'number' },
          ],
        },
      ]);
      expect(out).toEqual({
        apartments: [
          { link: '/1', title: 'Apartment A', price: 1200 },
          { link: '/2', title: 'Apartment B', price: 950 },
        ],
      });
    });

    it('returns an empty array when the list selector matches nothing', () => {
      const out = scrape('<div></div>', [
        { name: 'apartments', selector: 'li.item', scrapeType: 'list', listItems: [] },
      ]);
      expect(out).toEqual({ apartments: [] });
    });

    it('nests lists arbitrarily', () => {
      const nested = `
        <div class="group">
          <h2 class="g">Group 1</h2>
          <div class="row"><span class="v">a</span></div>
          <div class="row"><span class="v">b</span></div>
        </div>`;
      const out = scrape(nested, [
        {
          name: 'groups',
          selector: '.group',
          scrapeType: 'list',
          listItems: [
            { name: 'label', selector: '.g', scrapeType: 'text' },
            {
              name: 'rows',
              selector: '.row',
              scrapeType: 'list',
              listItems: [{ name: 'value', selector: '.v', scrapeType: 'text' }],
            },
          ],
        },
      ]);
      expect(out).toEqual({
        groups: [
          { label: 'Group 1', rows: [{ value: 'a' }, { value: 'b' }] },
        ],
      });
    });
  });
});
