const OFFLINE = process.env.IS_OFFLINE === 'true';
// Load chromium only when not offline to match previous behavior
// eslint-disable-next-line @typescript-eslint/no-var-requires
const chromium: any = !OFFLINE ? require('@sparticuz/chromium') : null;

import puppeteer from 'puppeteer';

export async function createLambdaPuppeteer() {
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
