import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { handler } from './lambda';

function event(partial: Partial<APIGatewayProxyEventV2> & { httpMethod?: string }): APIGatewayProxyEventV2 {
  return partial as unknown as APIGatewayProxyEventV2;
}

function bodyOf(result: any): any {
  return JSON.parse(result.body);
}

function mockFetch(impl: (url: string) => Partial<Response>) {
  (globalThis as any).fetch = jest.fn(async (url: string) => impl(url));
}

describe('niffler-api-slim handler', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    delete (globalThis as any).fetch;
  });

  it('answers CORS preflight (OPTIONS) with 200', async () => {
    const res: any = await handler(event({ httpMethod: 'OPTIONS' }));
    expect(res.statusCode).toBe(200);
    expect(bodyOf(res)).toEqual({ ok: true });
  });

  it('returns 400 for invalid JSON', async () => {
    const res: any = await handler(event({ body: '{ not json' }));
    expect(res.statusCode).toBe(400);
    const b = bodyOf(res);
    expect(b.status).toBe('ERROR');
    expect(b.error).toMatch(/Invalid JSON body/);
  });

  it('returns 400 when url is missing', async () => {
    const res: any = await handler(event({ body: JSON.stringify({ scrapeItems: [] }) }));
    expect(res.statusCode).toBe(400);
    expect(bodyOf(res).error).toBe('Missing "url"');
  });

  it('scrapes and returns SUCCESS with results keyed by name, echoing meta', async () => {
    mockFetch(() => ({ ok: true, status: 200, text: async () => '<h1 class="t">Hi</h1>' }));
    const res: any = await handler(
      event({
        body: JSON.stringify({
          url: 'https://example.com',
          scrapeItems: [{ name: 'title', selector: 'h1.t', scrapeType: 'text' }],
          meta: { id: 'x' },
        }),
      }),
    );
    expect(res.statusCode).toBe(200);
    const b = bodyOf(res);
    expect(b.status).toBe('SUCCESS');
    expect(b.results).toEqual({ title: 'Hi' });
    expect(b.error).toBe('');
    expect(b.meta).toEqual({ id: 'x' });
  });

  it('returns status ERROR (HTTP 200) when the upstream responds non-2xx', async () => {
    mockFetch(() => ({ ok: false, status: 503, text: async () => '' }));
    const res: any = await handler(
      event({ body: JSON.stringify({ url: 'https://example.com', scrapeItems: [] }) }),
    );
    expect(res.statusCode).toBe(200);
    const b = bodyOf(res);
    expect(b.status).toBe('ERROR');
    expect(b.error).toBe('HTTP 503 when fetching URL');
  });

  it('returns status ERROR (HTTP 200) when fetch throws', async () => {
    (globalThis as any).fetch = jest.fn(async () => {
      throw new Error('network down');
    });
    const res: any = await handler(
      event({ body: JSON.stringify({ url: 'https://example.com', scrapeItems: [] }) }),
    );
    expect(res.statusCode).toBe(200);
    const b = bodyOf(res);
    expect(b.status).toBe('ERROR');
    expect(b.error).toBe('network down');
  });
});
