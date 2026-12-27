const assert=require("node:assert/strict");
const run=require("./local-site");
run(async (p,$)=>{
  await $("#adminToggle").click();
  await p.evaluate(()=>{
    const later=window.setTimeout.bind(window);
    window.setTimeout=(fn,n,...a)=>later(fn,n===950?50:n===8500?350:n===3500?500:n,...a);
    const feed=window.testFeed={listeners:{},reads:[],removeCount:0,errors:false};
    const supabase={
      from(table) {
        if(!["season_config","matches","cards","scorers","knockout_matches"].includes(table)) throw Error(table);
        const data=table==="season_config"?feed.snapshot.seasonConfig:feed.snapshot.tables[table];
        const result={data,error:feed.errors?{message:"mock"}:null};
        feed.reads.push(table);
        return {
          select(){return this;},eq(){return this;},abortSignal(){return this;},
          maybeSingle(){return Promise.resolve(result);},
          then(ok,fail){return Promise.resolve(result).then(ok,fail);}
        };
      },
      channel(){return {
        on(type,config,cb){feed.listeners[config.table]=cb;return this;},
        subscribe(){feed.connected=true;}
      };},
      removeChannel(){feed.removeCount++;}
    };
    Object.assign(state,{supabase,canEdit:false,mode:"cloud",currentUserEmail:"",adminRole:"",canManageAdmins:false,
      groupATeams:["东","西","南","北"],groupBTeams:["春","夏","秋","冬"],knockoutMatches:[],
      matches:[{id:"watch",home:"东",away:"西",group:"A",round:1,date:"2027-03-20",score:null}],
      cardRules:{yellowThreshold:3,fixtures:{watch:{live:{phase:"上半场",score:[0,0]}}}}});
    feed.snapshot=CloudSync.buildSeasonSnapshot(state);
    delete feed.snapshot.tables.players;
    ScoreFeed.accept(feed.snapshot);
    renderAll();
  });
  assert.equal(await p.evaluate(()=>testFeed.connected),true);
  await $('[data-tab="fixtures"]').click();
  await $("#teamFilter").selectOption("东");
  await $(".fixture").click();
  await p.evaluate(()=>{
    const f=testFeed.snapshot.seasonConfig.card_rules.fixtures.watch;
    f.live.score=[1,0];
    f.events=[{type:"goal",minute:12,player:"阿青",team:"东",side:"home",id:"event",linked:true}];
    for(let i=0;i<5;i++) testFeed.listeners.season_config();
  });
  await p.waitForFunction(()=>document.querySelector(".versus .goal-flash"));
  assert.match(await $("#cupDialog").innerText(),/1 : 0.*阿青/s);
  assert.match(await $("#scorersTable").textContent(),/阿青/);
  assert.equal(await p.evaluate(()=>testFeed.reads.filter(t=>t==="matches").length),1);
  await p.evaluate(()=>{
    testFeed.errors=true;
    testFeed.listeners.matches();
  });
  await p.waitForFunction(()=>document.querySelector("#feedStatus").textContent.includes("重试"));
  assert.match(await $("#cupDialog").innerText(),/1 : 0/);
  await p.evaluate(()=>{
    testFeed.errors=false;
    testFeed.snapshot.seasonConfig.updated_at="2027-04-01";
  });
  // No second notification or revision for the score row that arrives after the claim.
  // A failed revision check now stops before the score-table read.
  await p.waitForFunction(()=>testFeed.reads.filter(t=>t==="season_config").length>=3 &&
    testFeed.reads.filter(t=>t==="matches").length>=2 &&
    document.querySelector("#feedStatus").textContent.includes("自动更新中"));
  assert.match(await $("#cupDialog").innerText(),/1 : 0/);
  await p.evaluate(()=>{
    const m=testFeed.snapshot.tables.matches[0];
    m.home_score=1; m.away_score=1;
    delete testFeed.snapshot.seasonConfig.card_rules.fixtures.watch.live;
  });
  await p.waitForFunction(()=>document.querySelector(".versus")?.textContent.includes("完场"));
  assert.equal(await $("#teamFilter").inputValue(),"东");
  assert.equal(await p.evaluate(()=>teamStats("A").find(r=>r.team==="东").points),1);
  await p.evaluate(()=>{
    testFeed.listeners.cards();
    state.seasonLoading=true;
    seasonRequest++;
    updateModeUI();
    state.currentSeason="2028";
    state.matches=[];
    renderAll();
  });
  assert.equal(await $("#cupDialog").isVisible(),false);
  assert.equal(await p.evaluate(()=>testFeed.removeCount),1);
  console.log("PASS viewer: change burst, dialog, source-linked scorer, dropped read, polling, late score row, points, filters, unsubscribe");

}).catch(e=>{console.error(e);process.exitCode=1});
