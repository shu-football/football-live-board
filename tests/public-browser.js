// Browser smoke test: no profile, no login or mutations. Only aggregate diagnostics.
const { chromium } = require(process.argv[2] || "playwright");
const fs = require("node:fs");
const path = require("node:path");
const target = process.argv[3] === "online" ? "https://sufafootball.netlify.app/" : "http://localhost:8823/";
const root = path.resolve(__dirname, "../dist");
(async()=>{
  const browser = await chromium.launch({channel:"msedge",headless:true});
  try {
    const p = await browser.newPage({viewport:{width:1440,height:935}});
    const results = new Map();
    p.on("pageerror",e=>console.log("JS error",e.name));
    p.on("response",r=>{
      const u=new URL(r.url());
      if (u.pathname.includes("/rest/") || u.pathname.includes("scoreboard")) results.set(u.pathname.split("/").at(-1),r.status());
    });
    p.on("requestfailed",r=>{
      const u=new URL(r.url());
      console.log("request failed",u.pathname.split("/").at(-1),r.failure()?.errorText);
    });
    await p.route("**/*",async r=>{
      const url = new URL(r.request().url());
      if (!["GET","HEAD","OPTIONS"].includes(r.request().method())) return r.abort();
      if (url.origin === "http://localhost:8823") {
        const file = path.join(root,url.pathname === "/"?"index.html":url.pathname);
        if (!file.startsWith(root+path.sep) || !fs.existsSync(file)) return r.fulfill({status:404,body:""});
        return r.fulfill({path:file});
      }
      if (url.origin === "https://sufafootball.netlify.app" || url.hostname.endsWith(".supabase.co") && url.pathname.startsWith("/rest/v1/")) return r.continue();
      return r.abort();
    });
    const res=await p.goto(target,{waitUntil:"domcontentloaded",timeout:32000});
    console.log("HTTP",res.status(),await p.title());
    await p.waitForSelector("#heroYear:not(:empty)",{ timeout:17000 });
    console.log("version",await p.locator("#heroYear").textContent(),"rows",await p.locator(".team-link").count(),"source",await p.locator("#backendStatus").textContent(),"HTTP",Object.fromEntries(results));

    for (const width of [1440,390]) {
      await p.setViewportSize({width,height:900});
      if (process.argv[4]) await p.screenshot({path:path.join(process.argv[4],process.argv[3]+width+".png"),fullPage:true});
      if (!await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)) throw Error("overflow");
    }
    const download = p.waitForEvent('download',{timeout:9000});
    await p.locator("#exportStandingsBtn").click();
    console.log("Image export",fs.statSync(await (await download).path()).size);
    await p.locator(".team-link").first().click({timeout:3000});
    console.log("Fixtures",await p.locator("#fixtureCount").textContent());
  } finally { await browser.close(); }
})().catch(e=>{console.log(e.message.split("\n")[0].slice(0,120));process.exitCode=1});
