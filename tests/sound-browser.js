// Browser test uses the Web Audio signal, not the microphone or the system mixer.
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.argv[2]||"playwright");
(async()=>{
  const browser=await chromium.launch({channel:"msedge",headless:true});
  try{
    const p=await browser.newPage({offline:true,reducedMotion:"no-preference"});
    p.setDefaultTimeout(5400);
    const errors=[];
    p.on("pageerror",e=>errors.push(e.name));
    await p.addInitScript(()=>{
      const original=AudioNode.prototype.connect;
      window.peak=0;
      AudioNode.prototype.connect=function(dst,...rest) {
        if(dst===this.context.destination && this instanceof GainNode){
          const sensor=this.context.createAnalyser();
          sensor.fftSize=2048;
          original.call(this,sensor);
          const data=new Float32Array(2048);
          function sample(){
            sensor.getFloatTimeDomainData(data);
            for(const v of data) window.peak=Math.max(window.peak,Math.abs(v));
            requestAnimationFrame(sample);
          }
          sample();
        }
        return original.call(this,dst,...rest);
      };
    });
    await p.goto(pathToFileURL(path.resolve(process.argv[3])).href);
    const click=s=>p.locator(s).click();
    await click("#trySound");
    await p.waitForFunction(()=>window.peak>.004);
    const audition=await p.evaluate(()=>window.peak);
    await click("#practice");
    await click("#enterCeremony");
    await click("#stageMute");
    assert.equal(await p.locator("#stageMute").innerText(),"开声音");
    await p.waitForTimeout(170);
    await p.evaluate(()=>window.peak=0);
    await click("#openBall");
    await p.locator("#ticket:not(:empty)").waitFor();
    const silent=await p.evaluate(()=>window.peak);
    assert.equal(silent,0);
    await click("#stageMute");
    await click("#stageAction");
    await click("#openBall");
    await p.evaluate(()=>window.peak=0);
    await p.waitForFunction(()=>window.peak>.004);
    await p.locator("#ticket:not(:empty)").waitFor();
    await p.evaluate(()=>window.peak=0);
    await p.waitForFunction(()=>window.peak>.004);
    const reveal=await p.evaluate(()=>window.peak);
    assert.ok(reveal<1);
    assert.deepEqual(errors,[]);
    console.log("Audio peak, silent, reveal:",audition,silent,reveal);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
