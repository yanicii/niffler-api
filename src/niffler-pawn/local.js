const { createLocalPuppeteer } = require("./util/browser");
const { ScrapeService } = require("./service/scrape-service");

async function main() {
    const browser = await createLocalPuppeteer();
    await new ScrapeService(browser).scrape();
    await browser.close();
}

main().then();