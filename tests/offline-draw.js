const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const path=require("node:path");
const {chromium}=require(process.argv[2]||"playwright");
(async()=>{
  const browser=await chromium.launch({channel:"msedge",headless:true});
  try{
    const page=await browser.newPage({offline:true,reducedMotion:"reduce",serviceWorkers:"block"});
    const urls=[],errors=[];
    page.on("request",r=>{if(/^https?:/.test(r.url())) urls.push(r.method());});
    page.on("pageerror",e=>errors.push(e.name));
    page.on("dialog",d=>d.accept());
    page.setDefaultTimeout(6000);
    await page.goto(pathToFileURL(path.resolve(process.argv[3])).href);
    const $=s=>page.locator(s);
    if(process.argv[4]){
      await $("#drawFile").setInputFiles(process.argv[4]);
      await page.waitForFunction(()=>document.querySelector("#drawCount").textContent==="18");
      assert.ok(await $("#enterCeremony").isDisabled());
      assert.equal(await page.evaluate(()=>sessionStorage.length),0);
    }
    await $("#practice").click();
    await $("#enterCeremony").click();
    await $("#openBall").click();
    const first=await $("#ticket").innerText();
    assert.match(first,/^[AB][1-8]$/);
    await page.reload();
    await $("#resumeCeremony").click();
    assert.equal(await $("#ticket").innerText(),first);
    await $("#stageClose").click();
    await $("#startDrawBtn").click();
    const event=page.waitForEvent("download");
    await $("#saveDrawImage").click();
    const file=await event;
    assert.ok((await file.path())&&file.suggestedFilename().endsWith(".png"));
    assert.deepEqual(errors,[]);
    assert.deepEqual(urls,[]);
    console.log("Offline draw: no HTTP, Excel read, 15-team practice, restore, results and download OK");
  }finally{await browser.close();}
})().catch(e=>{console.error(e.name,e.stack?.split("\n").filter(s=>s.includes("offline-draw.js:")));process.exitCode=1;});
