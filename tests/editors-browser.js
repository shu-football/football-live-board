// Two separate browser pages, sharing only an in-memory season. No real login or API.
const assert=require("node:assert/strict");
const run=require("./local-site");
run(async (p,$,alerts)=>{
  const q=await p.context().newPage(),errors=[];
  q.on("dialog",async d=>{alerts.push(d.message());await d.accept();});
  q.on("pageerror",e=>errors.push(e.name));
  q.on("console",m=>{if(["error","warning"].includes(m.type())) errors.push(m.type());});
  q.setDefaultTimeout(6000);
  await q.goto(p.url());
  await q.locator("#adminToggle").click();
  const db=await p.evaluate(()=>{
    const data=ScheduleUtils.generateSeasonConfig(["东一","东二","东三","东四","西一","西二","西三","西四"],"2027","2027-03-22");
    return CloudSync.buildSeasonSnapshot({...data,currentSeason:"2027",players:[],scorers:[],cards:[],
      cardRules:{yellowThreshold:3,fixtures:{}}});
  });
  const ids=db.tables.matches.map(m=>m.id);
  async function connect(page) {
    await page.exposeFunction("testStore",(name,op,patch,stamp)=>{
      if(name==="season_config"){
        if(op==="update"){
          if(stamp!==db.seasonConfig.updated_at) return {data:null};
          db.seasonConfig=patch;
        }
        return {data:structuredClone(db.seasonConfig)};
      }
      if(op==="upsert") {
        for (const r of patch) Object.assign(db.tables[name].find(old=>old.id===r.id),r);
        return {error:null};
      }
      return {data:structuredClone(db.tables[name]),count:db.tables[name].length};
    });
    await page.evaluate(snapshot=>{
      const supabase={from(name){
        let patch,stamp;
        const q={
          select(){return q;},eq(k,v){if(k==="updated_at")stamp=v;return q;},
          update(v){patch=v;return q;},
          maybeSingle(){return testStore(name,patch?"update":"select",patch,stamp);},
          upsert(rows){return testStore(name,"upsert",rows);},
          then(ok,fail){return testStore(name,"select").then(ok,fail);}
        };
        return q;
      }};
      cloudBaseline=snapshot;
      Object.assign(state,{mode:"cloud",supabase,canEdit:true,adminRole:"admin",canManageAdmins:false,syncStatus:""});
      adoptRemoteResults(snapshot);
      renderAll();
    },db);
  }
  await Promise.all([connect(p),connect(q)]);
  async function enter(page,index,h,a) {
    await page.locator("#home-"+ids[index]).fill(String(h));
    await page.locator("#away-"+ids[index]).fill(String(a));
  }
  const save=async(page,index)=>{
    await page.locator('[data-action="save-match"][data-id="'+ids[index]+'"]').click();
    await page.waitForFunction(()=>!state.cloudSaving);
  };
  await Promise.all([enter(p,0,2,1),enter(q,1,0,1)]);
  await Promise.all([save(p,0),save(q,1)]);
  assert.deepEqual(alerts,[]);
  assert.deepEqual(db.tables.matches.slice(0,2).map(m=>[m.home_score,m.away_score]),[[2,1],[0,1]]);
  // The editor who saved last has both scores; either order is valid.
  const pages=await Promise.all([p,q].map(w=>w.evaluate(()=>state.matches.filter(m=>m.score).length)));
  assert.ok(pages.includes(2));
  const [first,other]=pages[0]===2?[p,q]:[q,p];
  await enter(first,2,1,0);
  await save(first,2);
  await enter(other,2,3,2);
  await save(other,2);
  assert.match(alerts.at(-1),/云端 1:0，本次 3:2/);
  assert.equal(await other.locator("#home-"+ids[2]).inputValue(),"1");
  assert.equal(await other.locator("#away-"+ids[2]).inputValue(),"0");
  assert.equal(await other.evaluate(()=>state.mode==="cloud" && state.canEdit),true);
  assert.equal(db.tables.matches[2].home_score,1);
  assert.deepEqual(errors,[]);
  await q.close();
  console.log("PASS: two independent admin pages, simultaneous saves, same-match conflict, cloud score restored and editing retained.");
}).catch(e=>{console.error(e);process.exitCode=1;});
