const { createLambdaPuppeteer } = require("./util/browser");
const { ScrapeService } = require("./service/scrape-service");

module.exports.handler = async () => {
  console.log("Create browser");
  const browser = await createLambdaPuppeteer();
  new ScrapeService(browser).scrape();
  return {
    statusCode: 200,
    body: "Run successful",
  };
};
