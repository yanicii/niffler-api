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
  return puppeteer.launch({ ignoreHTTPSErrors: true, headless: 'new' as any });
}
