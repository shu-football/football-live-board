// Serve the production build to one isolated test browser only. Never contact external services.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.argv[2] || "playwright");
const root = path.resolve(__dirname, "..", "dist");
const site = "http://127.0.0.1";
module.exports = async function run(test) {
  const browser = await chromium.launch({ channel:"msedge", headless:true });
  try {
    const context = await browser.newContext({serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"Asia/Shanghai"});
    const page = await context.newPage();
    const errors = [], dialogs = [], remote = [];
    page.on("pageerror", e=>errors.push(e.name));
    page.on("console", msg=>{
      if (["error","warning"].includes(msg.type())) errors.push(msg.type()+": "+msg.text().slice(0,120));
    });
    await page.context().routeWebSocket("**/*",socket=>{ remote.push("websocket"); socket.close(); });
    page.on("dialog", async d=>{ dialogs.push(d.message()); await d.accept(); });
    page.setDefaultTimeout(6000);
    await page.context().route("**/*", route=>{
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== site || req.method() !== "GET") {
        remote.push(req.method());
        return route.abort();
      }
      const file = path.resolve(root,url.pathname.slice(1)||"index.html");
      if (!file.startsWith(root+path.sep)) return route.abort();
      return route.fulfill({path:file});
    });
    await page.goto(site+"/?demo=1&season=2027");
    assert.equal(new URL(page.url()).origin,site);
    assert.equal(await page.title(),"学院杯 · 上海大学足球协会");
    assert.ok(await page.locator(".masthead").isVisible());
    await page.locator("#adminToggle").click();
    await test(page, s=>page.locator(s), dialogs);
    assert.equal(await page.locator("vite-error-overlay, nextjs-portal, #webpack-dev-server-client-overlay").count(),0);
    assert.deepEqual(errors,[]);
    assert.deepEqual(remote,[]);
  } finally {
    await browser.close();
  }
};
