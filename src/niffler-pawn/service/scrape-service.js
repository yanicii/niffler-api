class ScrapeService {
  browser;

  constructor(browser) {
    this.browser = browser;
  }

  async scrape() {
    console.log("New page");
    const page = await this.browser.newPage();
    console.log("Go to page");
    await page.goto(
      "https://www.immonet.de/immobiliensuche/beta?objecttype=1&locationIds=441393&locationIds=441424&locationIds=441421&locationIds=441493&locationIds=441395&toprice=1000&fromrooms=2&fromarea=30&parentcat=1&marketingtype=2&page=1&radius=0",
      {
        waitUntil: "networkidle0",
      }
    );
    console.log("Page loaded");
  }
}

module.exports = {
    ScrapeService
}