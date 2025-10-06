'use strict';
const chromium = require('@sparticuz/chromium');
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
