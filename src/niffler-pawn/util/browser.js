'use strict';
const chromeLambda = require("chrome-aws-lambda");
const puppeteer = require('puppeteer');

async function createLambdaPuppeteer() {
    return chromeLambda.puppeteer.launch({
        args: chromeLambda.args,
        executablePath: await chromeLambda.executablePath,
        headless: "new"
    });
}

async function createLocalPuppeteer() {
    return puppeteer.launch({ ignoreHTTPSErrors: true, headless: "new" });
}

module.exports = {
    createLambdaPuppeteer,
    createLocalPuppeteer
}