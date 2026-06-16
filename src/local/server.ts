/**
 * Local development server.
 *
 * Replaces the old `sls offline` workflow with a dependency-free Node http
 * server that invokes the two Lambda handlers directly. It builds a minimal
 * API Gateway v2 event from each request so the handlers run unchanged.
 *
 *   IS_OFFLINE=true npm run dev
 *
 * Then POST to http://localhost:3000/scrape or /scrape-slim.
 *
 * Note: this harness does NOT enforce the X-Api-Key check that API Gateway
 * applies in AWS — it is for local scraping/logic development only.
 */
import { createServer, IncomingMessage, ServerResponse } from 'http';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';

import { handler as scrapeHandler } from '../niffler-api/lambda';
import { handler as slimScrapeHandler } from '../niffler-api-slim/lambda';

process.env.IS_OFFLINE = process.env.IS_OFFLINE ?? 'true';

const PORT = Number(process.env.PORT ?? 3000);

type Handler = (event: APIGatewayProxyEventV2) => Promise<APIGatewayProxyResultV2>;

const routes: Record<string, Handler> = {
  '/scrape': scrapeHandler,
  '/scrape-slim': slimScrapeHandler,
};

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c as Buffer));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function toEvent(method: string, path: string, body: string): APIGatewayProxyEventV2 {
  // Only the fields the handlers actually read are populated.
  return {
    body,
    requestContext: { http: { method, path } },
  } as unknown as APIGatewayProxyEventV2;
}

const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const method = req.method ?? 'GET';
  const path = (req.url ?? '/').split('?')[0];
  const handler = routes[path];

  if (!handler) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `No route for ${path}`, routes: Object.keys(routes) }));
    return;
  }

  try {
    const body = await readBody(req);
    const result = (await handler(toEvent(method, path, body))) as {
      statusCode?: number;
      headers?: Record<string, string>;
      body?: string;
    };
    res.writeHead(result.statusCode ?? 200, result.headers ?? { 'Content-Type': 'application/json' });
    res.end(result.body ?? '');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ERROR', error: String(err instanceof Error ? err.message : err) }));
  }
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`niffler-api local server on http://localhost:${PORT}  (routes: ${Object.keys(routes).join(', ')})`);
});
