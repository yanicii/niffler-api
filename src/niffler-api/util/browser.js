'use strict';
const chromium = process.env.IS_OFFLINE !== 'true' ? require('@sparticuz/chromium') : null;
const puppeteer = require('puppeteer');

async function createLambdaPuppeteer() {
  return puppeteer.launch({
    args: chromium.args,
    executablePath: await chromium.executablePath(),
    headless: chromium.headless,
  });
}

async function createLocalPuppeteer() {
  return puppeteer.launch({ ignoreHTTPSErrors: true, headless: 'new' });
}

module.exports = {
  createLambdaPuppeteer,
  createLocalPuppeteer,
};
