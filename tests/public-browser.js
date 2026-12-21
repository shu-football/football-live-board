// Browser smoke test: no profile, no login or mutations. Only aggregate diagnostics.
const { chromium } = require(process.argv[2] || "playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const target = process.argv[3] === "online" ? "https://sufafootball.netlify.app/" : "http://localhost:8823/";
const root = path.resolve(__dirname, "../dist");
(async()=>{
  const browser = await chromium.launch({channel:"msedge",headless:true});
  try {
    const p = await browser.newPage({viewport:{width:1440,height:935}});
    const results = new Map(), errors=[], denied=[];
    p.on("pageerror",e=>errors.push(e.name));
    p.on("console",m=>{
      if(m.type()==="error" && !/Failed to load resource/.test(m.text())) errors.push("console error");
    });
    p.on("response",r=>{
      const u=new URL(r.url());
      if (r.request().method()==="GET" && u.pathname.startsWith("/rest/v1/")) results.set(u.pathname.split("/").at(-1),r.status());
    });
    p.on("requestfailed",r=>{
      const u=new URL(r.url());
      console.log("request failed",u.pathname.split("/").at(-1),r.failure()?.errorText);
    });
    await p.route("**/*",async r=>{
      const url = new URL(r.request().url());
      if (!["GET","HEAD","OPTIONS"].includes(r.request().method())) {denied.push("write");return r.abort();}
      if (url.origin === "http://localhost:8823") {
        const file = path.join(root,url.pathname === "/"?"index.html":url.pathname);
        if (!file.startsWith(root+path.sep) || !fs.existsSync(file)) return r.fulfill({status:404,body:""});
        return r.fulfill({path:file});
      }
      if (url.origin === "https://sufafootball.netlify.app" || url.hostname.endsWith(".supabase.co") &&
        /^\/rest\/v1\/(season_config|matches|knockout_matches|scorers|cards)$/.test(url.pathname)) return r.continue();
      if(url.hostname.endsWith(".supabase.co")) denied.push("private resource");
      return r.abort();
    });
    const res=await p.goto(target,{waitUntil:"domcontentloaded",timeout:32000});
    console.log("HTTP",res.status(),await p.title());
    assert.equal(res.status(),200);
    await p.waitForSelector("#heroYear:not(:empty)",{ timeout:26000 });
    await p.waitForFunction(()=>!state.seasonLoading && !document.querySelector("#seasonSelector").disabled,null,{timeout:27000});
    console.log("version",await p.locator("#heroYear").textContent(),"rows",await p.locator(".team-link").count(),"source",await p.locator("#backendStatus").textContent(),"HTTP",Object.fromEntries(results));

    for(const resource of ["season_config","matches","knockout_matches","scorers","cards"]){
      assert.equal(results.get(resource),200,"missing cloud response: "+resource);
    }
    assert.equal(await p.evaluate(()=>state.mode),"cloud");
    assert.ok((await p.title()).includes("学院杯"));
    assert.equal(await p.locator("vite-error-overlay, nextjs-portal, webpack-dev-server-client-overlay").count(),0);
    const year=(await p.locator("#heroYear").textContent()).trim();
    const rows=await p.locator(".team-link").count();
    for (const width of [1440,390]) {
      await p.setViewportSize({width,height:900});
      if (process.argv[4]) await p.screenshot({path:path.join(process.argv[4],process.argv[3]+"-top-"+width+".png")});
      if (process.argv[4]) await p.screenshot({path:path.join(process.argv[4],process.argv[3]+width+".png"),fullPage:true});
      if (!await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)) throw Error("overflow");
    }
    const download = p.waitForEvent('download',{timeout:9000});
    await p.locator("#exportStandingsBtn").click();
    console.log("Image export",fs.statSync(await (await download).path()).size);
    await p.locator(".team-link").first().click({timeout:3000});
    console.log("Fixtures",await p.locator("#fixtureCount").textContent());
    if (await p.locator("#refreshScores").isVisible()) {
      const team=await p.locator("#teamFilter").inputValue();
      const count=await p.locator("#fixtureCount").textContent();
      await p.locator("#refreshScores").click();
      await p.locator("#refreshScores:enabled").waitFor({timeout:17000});
      assert.equal(await p.locator("#teamFilter").inputValue(),team);
      assert.equal(await p.locator("#fixtureCount").textContent(),count);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      console.log("Viewer refresh",await p.locator("#cupNotice").textContent());
      if(process.argv[4]) await p.screenshot({path:path.join(process.argv[4],"viewer-refresh.png")});
    }
    if(year==="2026" && await p.locator("#headline").count()){
      await p.locator('[data-tab="standings"]').click();
      await p.locator("#seasonSelector").selectOption("2027");
      assert.equal(await p.locator("#cupNotice").isVisible(),false,"a refresh notice belongs to its original season");
      await p.waitForFunction(()=>document.querySelector("#heroYear").textContent==="2027" && !state.seasonLoading,null,{timeout:18000});
      assert.ok(await p.evaluate(()=>state.mode==="cloud" && !state.canEdit));
      if(await p.evaluate(()=>!state.groupATeams.length && !state.groupBTeams.length)){
        assert.ok(await p.locator("#preseason").isVisible());
        assert.equal(await p.locator(".team-link").count(),0);
        assert.equal(await p.locator("#headline").textContent(),"等待分组");
        await p.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
        await p.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))));
        if(process.argv[4]) await p.screenshot({path:path.join(process.argv[4],process.argv[3]+"-preseason-390.png")});
        await p.locator("#billboard [data-archive]").click();
        console.log("2027 waiting for draw → previous season button");
      } else await p.locator("#seasonSelector").selectOption(year);
      await p.waitForFunction(()=>document.querySelector("#heroYear").textContent==="2026" && !state.seasonLoading,null,{timeout:18000});
      assert.equal(await p.evaluate(()=>state.mode),"cloud");
      assert.equal(await p.locator(".team-link").count(),rows);
      console.log("Season switch 2026 → 2027 → 2026 restored",rows,"teams");
    }
    assert.deepEqual(denied,[]);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{console.log(e.message.split("\n")[0].slice(0,120));process.exitCode=1});
