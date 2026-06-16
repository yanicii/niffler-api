import puppeteer from 'puppeteer';

// @sparticuz/chromium v149+ is ESM-only, so it must be loaded via a dynamic
// import() (not require()) from this CommonJS bundle. It is kept external
// (CDK bundling.nodeModules), so esbuild preserves this as a real import().
async function loadChromium(): Promise<any> {
  const mod = await import('@sparticuz/chromium');
  return mod.default ?? mod;
}

export async function createLambdaPuppeteer() {
  const chromium = await loadChromium();
  return puppeteer.launch({
    // @sparticuz/chromium exposes puppeteer-compatible args and binary
    args: chromium.args,
    executablePath: await chromium.executablePath(),
    headless: chromium.headless,
  });
}

export async function createLocalPuppeteer() {
  // puppeteer >= 22: `ignoreHTTPSErrors` is now `acceptInsecureCerts`,
  // and `headless: true` is the (formerly "new") headless mode.
  return puppeteer.launch({ acceptInsecureCerts: true, headless: true });
}
