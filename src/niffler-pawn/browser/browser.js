'use strict';
const chromeLambda = require("chrome-aws-lambda");
const puppeteer = require('puppeteer');

async function createLambdaPuppeteer() {
    return chromeLambda.puppeteer.launch({
        args: chromeLambda.args,
        executablePath: await chromeLambda.executablePath
    });
}

async function createLocalPuppeteer() {
    return puppeteer.launch({ ignoreHTTPSErrors: true });
}

module.exports = {
    createLambdaPuppeteer,
    createLocalPuppeteer
}