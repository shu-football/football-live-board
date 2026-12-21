const assert=require("node:assert/strict");
const path=require("node:path");
const run=require("./local-site");
const folder=process.argv[3];
run(async (p,$)=>{
  p.setDefaultTimeout(10000);
  const shot=async(name,area)=>{
    if(!folder) return;
    await p.mouse.move(1,1);
    await $("#cupNotice").waitFor({state:"hidden"});
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await (area?$(area):p).screenshot({path:path.join(folder,name+".png")});
  };
  async function download(kind) {
    const done=p.waitForEvent("download");
    await $('[data-print="'+kind+'"]').click();
    const file=await done;
    assert.ok(file.suggestedFilename().endsWith(".png"));
    if(folder) await file.saveAs(path.join(folder,kind+".png"));
  }
  await $("#adminToggle").click();
  await p.setViewportSize({width:1536,height:1024});
  await p.clock.setFixedTime(new Date("2027-03-15T08:02:25+08:00"));
  await p.evaluate(()=>{
    const teams=["机自","计算机","材料","延长","悉商","文法体","通济","钱院"];
    const groupATeams=teams.slice(0,4),groupBTeams=teams.slice(4);
    const schedule=PitchPlan.plan("2027",groupATeams,groupBTeams,{
      start:"2027-03-22",end:"2027-05-21",days:[1,3,5],times:["17:00"],fields:["J区北一","J区北二"],blocked:[],gap:1
    });
    Object.assign(state,{groupATeams,groupBTeams,matches:schedule.matches,knockoutMatches:schedule.ko,
      cardRules:{yellowThreshold:3,fixtures:schedule.fixtures},scorers:[],cards:[],players:[]});
    state.matchSchedule=state.matches;
    state.knockoutSchedule=state.knockoutMatches;
    renderAll();
  });
  assert.match(await $("#openingClock").innerText(),/距揭幕战/);
  await shot("opening-desktop");
  await $('[data-tab="knockout"]').click();
  assert.ok(await $('[data-print="eight"]').isDisabled());
  await p.evaluate(()=>{
    const teams=[...state.groupATeams,...state.groupBTeams];
    state.matches.forEach(m=>m.score=teams.indexOf(m.home)<teams.indexOf(m.away)?[2,0]:[0,2]);
    state.knockoutMatches.forEach((m,i)=>{
      if(["QF","SF"].includes(m.round)) m.score=i%2?[0,1]:[2,1];
    });
    Object.assign(state.knockoutMatches[1],{score:[1,1],penalty:[3,5]});
    renderAll();
    window.scrollTo(0,0);
  });
  await $("#qf1-home").click();
  assert.equal(await $('.road-row[aria-pressed=true]').count(),3);
  assert.equal(await $("#knockoutSvg .route-line").count(),2);
  assert.match(await $("#finalStage").innerText(),/距离开赛/);
  await shot("night-desktop");
  for(const kind of ["bracket","eight","four"]) await download(kind);
  await p.setViewportSize({width:390,height:844});
  await p.evaluate(()=>scrollTo(0,0));
  await shot("night-phone");
  await $('#roundNav [data-page="1"]').click();
  await p.waitForFunction(()=>document.getElementById("cupRoad").scrollLeft>300);
  await shot("semi-phone");
  await $('#roundNav [data-page="2"]').click();
  await p.waitForFunction(()=>document.getElementById("cupRoad").scrollLeft>600);
  await shot("final-phone");
  await $("#clearRoute").click();
  assert.equal(await $('.road-row[aria-pressed=true]').count(),0);
  await p.evaluate(()=>{
    for(const m of state.knockoutMatches) if(["Third","Final"].includes(m.round)) m.score=[3,1];
    state.scorers=state.groupATeams.slice(0,2).map((team,i)=>({id:"r"+i,team,player:"球员"+(i+1),goals:5}));
    renderAll();
  });
  assert.equal(await $("#finalStage").count(),0);
  await p.evaluate(()=>window.scrollTo(0,0));
  await shot("champion-phone");
  await $('[data-tab="honours"]').click();
  assert.ok(await $('[data-print="boot"]').isDisabled());
  await $("#setAwards").click();
  for(const c of await $(".award-choice input").all()) await c.check();
  await $("#awardTeam").selectOption({index:1});
  await $("#awardPlayer").fill("本场球员");
  await $("#awardForm button:last-child").click();
  await $("#cupDialog").waitFor({state:"hidden"});
  await shot("hall-phone","#panel-honours");
  for(const kind of ["podium","star","boot"]) await download(kind);
  await p.setViewportSize({width:1536,height:1024});
  await p.evaluate(()=>document.querySelector(".tab-bar").scrollIntoView());
  await shot("hall-desktop");
  await p.evaluate(()=>{
    state.scorers[0].goals++;
    renderAll();
  });
  assert.equal(await $('[data-print="boot"]').isDisabled(),true);
  assert.equal(await $('[data-print="star"]').isDisabled(),false);
  await p.evaluate(()=>{state.canEdit=false;state.canManageAdmins=false;renderAll();});
  assert.equal(await $("#setAwards").count(),0);
  for (const width of [320,375,768,980,1024,1440]) {
    await p.setViewportSize({width,height:850});
    for(const tab of ["knockout","honours","standings","fixtures"]) {
      await $('[data-tab="'+tab+'"]').click();
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),tab+width);
    }
  }
  console.log("PASS: clock, qualifying, road & mobile tabs, 6 downloads, joint award, corrected totals, permissions, widths 320-1536");
}).catch(e=>{console.error(e);process.exitCode=1});
