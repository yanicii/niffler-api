import puppeteerBase from 'puppeteer';
import { addExtra } from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';

// Wrap puppeteer with puppeteer-extra and register the stealth plugin once at
// module load. Stealth patches the most common headless tells (navigator.webdriver,
// missing plugins/languages, WebGL vendor, chrome runtime, etc.) so the browser
// fingerprint looks like a real desktop Chrome. This raises the odds against
// fingerprint-based anti-bot (DataDome et al.) but does NOT change the source IP —
// requests still originate from the AWS datacenter range, which DataDome scores as
// high risk on its own. For sites that block on IP reputation, a residential proxy
// or a managed scraping provider is still required (see README).
const puppeteer = addExtra(puppeteerBase as any);
puppeteer.use(StealthPlugin());

// A realistic, current desktop-Chrome UA. Kept in sync (roughly) with the bundled
// Chromium major. German locale because the target sites are .de.
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36';

export async function createLambdaPuppeteer() {
  const chromium = await loadChromium();
  return puppeteer.launch({
    // @sparticuz/chromium exposes puppeteer-compatible args and binary
    args: [...chromium.args, '--lang=de-DE'],
    executablePath: await chromium.executablePath(),
    headless: chromium.headless,
  });
}

export async function createLocalPuppeteer() {
  // puppeteer >= 22: `ignoreHTTPSErrors` is now `acceptInsecureCerts`,
  // and `headless: true` is the (formerly "new") headless mode.
  return puppeteer.launch({
    acceptInsecureCerts: true,
    headless: true,
    args: ['--lang=de-DE'],
  });
}

// @sparticuz/chromium v149+ is ESM-only, so it must be loaded via a dynamic
// import() (not require()) from this CommonJS bundle. It is kept external
// (CDK bundling.nodeModules), so esbuild preserves this as a real import().
async function loadChromium(): Promise<any> {
  const mod = await import('@sparticuz/chromium');
  return mod.default ?? mod;
}

/**
 * Apply per-page hardening that complements the stealth plugin: a real desktop
 * viewport (headless defaults can be a giveaway) and a German Accept-Language /
 * User-Agent so .de sites serve localized, non-challenge responses.
 */
export async function hardenPage(page: any): Promise<void> {
  await page.setUserAgent(USER_AGENT);
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8' });
  await page.setViewport({ width: 1366, height: 900 });
}
