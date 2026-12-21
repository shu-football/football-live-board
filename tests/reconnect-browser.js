// The only account data is synthetic. No network calls reach Supabase.
const { chromium }=require(process.argv[2]||"playwright");
const assert=require("node:assert/strict"), path=require("node:path");
const {randomBytes}=require("node:crypto");
const origin="http://127.0.0.1:8895", root=path.resolve(__dirname,"../dist");
(async()=>{
  const browser=await chromium.launch({channel:"msedge",headless:true});
  try {
    const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:"block"});
    let connected=false, loads=0, previews=0, seasonRequests=0, stall=0, pendingMatch;
    const unexpected=[],errors=[],token=randomBytes(32).toString("hex");
    p.setDefaultTimeout(4500);
    p.on("pageerror",err=>errors.push(err.name));
    await p.route("**/*",route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin===origin){
        if(req.resourceType()==="document") loads++;
        const file=path.resolve(root,url.pathname.slice(1)||"index.html");
        if(file.startsWith(root+path.sep)) return route.fulfill({path:file});
      }
      const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET,OPTIONS,POST","Access-Control-Allow-Headers":req.headers()["access-control-request-headers"]||"*","Access-Control-Expose-Headers":"Content-Range"};
      if(req.method()==="OPTIONS") return route.fulfill({status:204,headers});
      if(req.method()==="GET" && url.pathname==="/rest/v1/season_config" && !url.searchParams.has("season")){
        seasonRequests++;
        // Hold just this request until the page aborts it. Never forward it.
        if(stall>0){stall--;return;}
      }
      if(!connected) return route.fulfill({status:403,headers,json:{message:"simulated offline"}});
      if(req.method()==="GET"&&/^\/rest\/v1\/(season_config|matches|knockout_matches|scorers|cards)$/.test(url.pathname)){
        const reply=()=>route.fulfill({headers:{...headers,"Content-Range":"*/0"},json:[]});
        if(url.pathname==="/rest/v1/matches" && pendingMatch) return pendingMatch.then(reply);
        return reply();
      }
      if(url.pathname==="/rest/v1/rpc/sufa_invite_info" && req.postDataJSON().p_token===token){
        previews++;
        return route.fulfill({headers,json:{status:"open",role:"admin",expires_at:new Date(Date.now()+60000).toISOString()}});
      }
      unexpected.push(req.method());
      return route.abort();
    });
    await p.routeWebSocket("**/*", socket=>socket.close());
    await p.goto(origin+"/?season=2027#invite="+token);
    await p.getByText("暂时无法核实邀请").waitFor();
    assert.equal(new URL(p.url()).hash,"");
    assert.equal(seasonRequests,1,"a permission error must not trigger an automatic retry");
    connected=true;
    await p.locator("#syncMessage button").click();
    await p.locator("#inviteAuth").waitFor();
    assert.equal(loads,1);
    assert.equal(previews,1);
    assert.equal(await p.locator("#heroYear").textContent(),"2027");
    assert.equal(await p.locator("#switchAuth").count(),0);
    assert.ok(!await p.evaluate(value=>JSON.stringify([localStorage,sessionStorage]).includes(value),token));
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    console.log("PASS: offline invitation recovered without reload, registration, private storage or account creation");
    await p.addInitScript(()=>{
      const timer=window.setTimeout.bind(window);
      window.setTimeout=(fn,ms,...args)=>timer(fn,ms===8000?250:ms,...args);
    });
    stall=1; seasonRequests=0;
    let resume;
    pendingMatch=new Promise(resolve=>{resume=resolve;});
    await p.goto(origin+"/?season=2027");
    await p.locator("#syncMessage").filter({hasText:/^正在加载 2027 赛季…$/}).waitFor();
    assert.equal(seasonRequests,2);
    resume();
    pendingMatch=null;
    await p.waitForFunction(()=>state.mode==="cloud" && !state.seasonLoading &&
      document.querySelector("#heroYear").textContent==="2027" && !document.querySelector("#syncMessage button"));
    assert.equal(seasonRequests,2,"recover from a slow first read exactly once");
    stall=3; seasonRequests=0;
    await p.goto(origin+"/?season=2027");
    await p.locator("#syncMessage button:enabled").waitFor();
    await p.waitForFunction(()=>state.mode==="offline" && !state.seasonLoading);
    assert.equal(seasonRequests,2,"a second timeout requires manual reconnection");
    assert.equal(await p.locator("#generateScheduleBtn").isVisible(),false);
    stall=0;
    const recover=async year=>{
      const pageLoads=loads;
      await p.locator("#syncMessage button:enabled").click();
      await p.waitForFunction(y=>state.mode==="cloud" && !state.seasonLoading &&
        document.querySelector("#heroYear").textContent===y && !document.querySelector("#syncMessage button"),year);
      assert.equal(loads,pageLoads);
      assert.equal(await p.locator("#seasonSelector").inputValue(),year);
      assert.equal(new URL(p.url()).searchParams.get("season"),year);
      assert.equal(await p.locator("#generateScheduleBtn").isVisible(),false);
    };
    await recover("2027");
    connected=false;
    await p.locator("#seasonSelector").selectOption("2026");
    await p.locator("#syncMessage button:enabled").waitFor();
    assert.equal(await p.locator("#heroYear").textContent(),"2026");
    connected=true;
    await recover("2026");
    console.log("PASS: manual reconnection after a failed switch keeps the selected season and read-only access");
    assert.equal(previews,1);
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    console.log("PASS: one automatic GET retry on deadline; persistent outage stays read-only; no retry on 403");
  } finally {await browser.close();}
})().catch(e=>{ console.error(e.name,e.message.split("\n").slice(0,3).join(" ").replace(/[0-9a-f]{48,}/gi,"masked"));process.exitCode=1; });
