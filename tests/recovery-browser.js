// In-memory account verification, no outbound email, no mutation of a real session.
const {chromium}=require(process.argv[2]||"playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const {randomBytes}=require("node:crypto");
const area=process.argv[3],site="http://127.0.0.1",root=path.resolve(__dirname,"../dist");
(async()=>{
  const browser=await chromium.launch({channel:"msedge",headless:true});
  const p=await browser.newPage({serviceWorkers:"block",viewport:{width:375,height:800}});
  const $=s=>p.locator(s);
  const errors=[],remote=[];
  let sent=0;
  try{
    p.setDefaultTimeout(6000);
    p.on("pageerror",e=>errors.push(e.name));
    p.on("console",e=>{if(["warning","error"].includes(e.type())) errors.push(e.type());});
    await p.routeWebSocket("**/*",s=>s.close());
    await p.route("**/*",route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin===site && req.method()==="GET"){
        const file=path.resolve(root,url.pathname.slice(1)||"index.html");
        if(!file.startsWith(root+path.sep)) return route.abort();
        if(url.pathname==="/app.js") {
          // Keep the vendor SDK for the board and for requesting mail. Replace
          // only the isolated callback client with a synthetic session.
          const hook='const originalClient=window.supabase.createClient;'+
          'window.supabase.createClient=(...args)=>args[2]?.auth?.storageKey==="sufa-recovery"?{auth:window.testRecovery(args[2].auth)}:originalClient(...args);\n';
          return route.fulfill({contentType:"text/javascript",body:hook+fs.readFileSync(file,"utf8")});
        }
        return route.fulfill({path:file});
      }
      const headers={"Access-Control-Allow-Origin":site,"Access-Control-Allow-Methods":"GET,OPTIONS,POST",
        "Access-Control-Allow-Headers":req.headers()["access-control-request-headers"]||"*","Access-Control-Expose-Headers":"Content-Range"};
      if(req.method()==="OPTIONS") return route.fulfill({status:204,headers});
      if(req.method()==="GET"&&/^\/rest\/v1\/(season_config|matches|knockout_matches|scorers|cards)$/.test(url.pathname))
        return route.fulfill({headers:{...headers,"Content-Range":"*/0"},json:[]});
      if(req.method()==="POST"&&url.pathname==="/auth/v1/recover"&&url.searchParams.get("redirect_to")===site+"/"
        &&req.postDataJSON().email==="demo@example.invalid") {
        sent++;
        return route.fulfill({headers,json:{}});
      }
      remote.push(req.method());
      return route.abort();
    });
    await p.addInitScript(()=>{
      window.testRecovery=options=>{
        if(options.persistSession || options.detectSessionInUrl || options.autoRefreshToken) throw Error("shared session");
        window.saved=0;
        const user={id:"local-test",email:"demo@example.invalid"};
        return {
          async resetPasswordForEmail(...args) {
            // Use the bundled SDK to exercise the real request shape, under
            // Playwright interception only.
            return originalClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:options}).auth.resetPasswordForEmail(...args);
          },
          async setSession(input){
            if(!input.access_token||!input.refresh_token||location.hash) return {error:true};
            return {data:{session:{user}}};
          },
          async getUser(){return {data:{user:location.search.includes("mismatch")?{...user,id:"wrong-user"}:user}};},
          async updateUser({password}) {
            if(!password || password.length<8) throw Error();
            window.saved++;
            return {data:{user}};
          }
        };
      };
    });
    await p.goto(site+"/?season=2027");
    await p.waitForFunction(()=>state.mode==="cloud" && !state.seasonLoading);
    assert.equal(await p.title(),"学院杯 · 上海大学足球协会");
    await $("#adminToggle").click();
    await $("#adminEmail").fill("demo@example.invalid");
    await $("#forgotPassword").click();
    assert.equal(await $("#recoveryEmail").inputValue(),"demo@example.invalid");
    await $("#requestRecovery button").click();
    await $("#recoveryStatus").filter({hasText:/查收|不可用/}).waitFor();
    assert.match(await $("#recoveryStatus").innerText(),/查收/);
    assert.equal(await $("#requestRecovery button").isDisabled(),true);
    assert.equal(sent,1);
    const token=randomBytes(20).toString("hex");
    const link="#type=recovery&access_token="+token+"&refresh_token="+randomBytes(18).toString("hex");
    await p.goto(site+"/?season=2027&mismatch=1"+link);
    await $("#retryRecovery").waitFor();
    assert.equal(await $("#setRecovery").isVisible(),false);
    await p.goto(site+"/?season=2027"+link);
    await $("#setRecovery").waitFor();
    assert.equal(new URL(p.url()).hash,"");
    assert.equal(await p.evaluate(v=>JSON.stringify([localStorage,sessionStorage,document.body.innerText]).includes(v),token),false);
    if(area) await p.screenshot({path:path.join(area,"reset-mobile.png"),animations:"disabled"});
    const value=randomBytes(15).toString("hex");
    await $("#recoveryPassword").fill(value);
    await $("#recoveryRepeat").fill(value+"2");
    await $("#setRecovery button").click();
    assert.match(await $("#recoveryStatus").innerText(),/不一致/);
    assert.equal(await p.evaluate(()=>window.saved),0);
    await $("#recoveryRepeat").fill(value);
    await $("#setRecovery button").click();
    await $("#recoveryTitle").filter({hasText:"已更新"}).waitFor();
    assert.equal(await p.evaluate(()=>!state.canEdit && !state.currentUserEmail && window.saved===1),true);
    assert.equal(await $("#recoveryPassword").inputValue(),"");
    await $("#closeRecovery").click();
    assert.equal(await $("#recoveryDialog").isVisible(),false);
    await p.goto(site+"/?season=2027&expired=1#error=access_denied&error_code=otp_expired");
    await $("#retryRecovery").waitFor();
    assert.equal(await $("#setRecovery").isVisible(),false);
    assert.equal(new URL(p.url()).hash,"");
    assert.equal(sent,1);
    assert.deepEqual(remote,[]);
    assert.deepEqual(errors,[]);
    console.log("PASS: request, throttle, clean callback, mismatch refusal, password confirmation, expired link, isolated account.");
  } catch (err) {
    console.error("Mock counters:", {sent,remote,errors});
    throw err;
  } finally {await browser.close();}
})().catch(e=>{console.error(e.name,e.stack.split("\n").filter(l=>l.includes("at ")&&l.includes("recovery-browser.js")).join(" "));process.exitCode=1;});
