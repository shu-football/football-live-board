// Built-site visitor regression: only the public award credits, no roster or cloud writes.
const assert=require("node:assert/strict");
const run=require("./local-site");
run(async (page,$,dialogs)=>{
  // Disable the SDK to reproduce a first visit with no data connection.
  await page.route("**/vendor/supabase.js",r=>r.fulfill({contentType:"text/javascript",body:""}));
  const base="http://127.0.0.1/?season=2026";
  const toTeam=t=>base+"&team="+encodeURIComponent(t);
  await page.goto(toTeam("机自")+"&extra=ignore#notes");
  await $("#teamCentre").waitFor();
  assert.ok(await page.evaluate(()=>state.mode==="offline" && !state.canEdit && !state.players.length));
  assert.equal(await $("#headline").textContent(),"机自夺冠");
  await $('[data-tab="honours"]').click();
  assert.deepEqual(await $(".team-shot img").evaluateAll(images=>images.map(img=>img.alt)),
    ["亚军 · 悉尼工商学院颁奖合照","冠军 · 机电工程与自动化学院颁奖合照","季军 · 文法体联队颁奖合照"]);
  await $(".team-shot img").evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
  const centred=el=>{
    const box=el.getBoundingClientRect(), strip=el.parentElement.getBoundingClientRect();
    return Math.abs(box.left+box.width/2-strip.left-strip.width/2)<1;
  };
  assert.ok(await $('.team-shot[data-shot="0"]').evaluate(centred));
  const [silver,gold,bronze]=await $(".team-shot").evaluateAll(cards=>cards.map(el=>el.getBoundingClientRect().height));
  assert.ok(Math.abs(silver-bronze)<1 && gold>silver);
  assert.equal(await page.evaluate(()=>Spectator.podiumPhotos(["悉商","机自","文法体"]).length),0);
  assert.equal(await page.evaluate(()=>Spectator.personalAwards(["悉商","机自","文法体"])),null);
  assert.deepEqual(await $(".award-feature strong").allTextContents(),["艾力西尔","吴昊儒"]);
  assert.deepEqual(await $(".award-feature span").allTextContents(),["文法体 · 10 号 · 11 球","机自 · 7 号"]);
  await $(".award-shot img").evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
  await page.setViewportSize({width:375,height:812});
  assert.deepEqual(await $(".medal-picker button").allTextContents(),["亚军 · 悉商","冠军 · 机自","季军 · 文法体"]);
  assert.ok(await $('.medal-picker [aria-pressed="true"]').evaluate(centred));
  assert.match(await $(".team-shot:visible img").getAttribute("src"),/2026-gold\.jpg$/);
  await $(".award-shot.star").click();
  assert.match(await $(".shot-view img").getAttribute("src"),/2026-mvp\.png$/);
  assert.match(await $(".shot-view strong").innerText(),/吴昊儒 · 机自 7 号/);
  await page.keyboard.press("ArrowLeft");
  assert.match(await $(".shot-view img").getAttribute("src"),/2026-boot\.jpg$/);
  await page.keyboard.press("Escape");
  const result=await page.evaluate(()=>{
    const games=MatchCentre.games(), original=state.scorers;
    const leader={team:"文法体",player:"艾力西尔",goals:11};
    const check=()=>{
      const d=Finals.honoursData(games);
      return [d.boot.length,d.star.length,Object.keys(d.portraits).join(",")];
    };
    state.scorers=[leader];
    const {podium,candidates}=Finals.honoursData(games);
    const checks=[check()];
    state.scorers=[leader,{...leader,player:"并列"}];
    checks.push(check());
    state.scorers=[leader];
    state.cardRules.awards={podium,leaders:candidates,boot:[],mvp:null};
    checks.push(check());
    state.cardRules.awards={podium,leaders:candidates,boot:[0],mvp:{team:"机自",player:"另选球员"}};
    checks.push(check());
    state.scorers=[{...leader,goals:12}];
    checks.push(check());
    state.scorers=original;
    delete state.cardRules.awards;
    return checks;
  });
  assert.deepEqual(result,[[1,1,"boot,star"],[0,1,"star"],[0,0,""],[1,1,"boot"],[0,1,""]]);
  await $(".award-shot.star").click();
  await page.evaluate(()=>{
    const games=MatchCentre.games();
    const {podium,star}=Finals.honoursData(games);
    state.cardRules.awards={podium,leaders:[],boot:[],mvp:{team:star[0].team,player:star[0].player}};
    Finals.honours(games);
  });
  await $("#cupDialog").waitFor({state:"hidden"});
  assert.equal(await $(".award-shot").count(),1);
  await $(".award-shot.star").click();
  assert.ok(await $('.shot-view [aria-label="下一张"]').isHidden());
  await page.keyboard.press("Escape");
  await page.evaluate(()=>{delete state.cardRules.awards;Finals.honours(MatchCentre.games());});
  await $('[data-medal="1"]').click();
  assert.equal(await $(".team-shot:visible").count(),1);
  await $(".team-shot:visible").click();
  assert.match(await $(".shot-view img").getAttribute("src"),/2026-silver\.jpg$/);
  await $(".zoom-toggle").click();
  assert.ok(await $(".shot-frame").evaluate(el=>el.scrollWidth>el.clientWidth));
  await page.keyboard.press("ArrowRight");
  assert.match(await $(".shot-view img").getAttribute("src"),/2026-gold\.jpg$/);
  assert.equal(await $(".shot-frame.zoomed").count(),0);
  await $('.shot-view [aria-label="下一张"]').click();
  assert.match(await $(".shot-view img").getAttribute("src"),/2026-bronze\.jpg$/);
  await page.keyboard.press("ArrowLeft");
  assert.match(await $(".shot-view strong").textContent(),/^冠军 · 机电工程与自动化学院$/);
  await page.keyboard.press("Escape");
  await page.setViewportSize({width:1280,height:720});
  await $('[data-tab="fixtures"]').click();
  assert.equal(await $("#fixtures .fixture").count(),9);
  assert.match(await $(".club-next").textContent(),/点球 4 : 2.*6月14日/);
  assert.equal(await $(".club-stats").textContent(),"7胜2平0负24进球0失球");
  assert.equal(await $("#scorersTable tbody tr").count(),0,"do not show the rehearsal board");
  assert.equal(await page.evaluate(()=>localStorage.getItem("sufa:team")),null);
  await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:undefined,configurable:true}));
  await $("[data-team-link]").click();
  assert.equal(await $(".club-copy").inputValue(),toTeam("机自"));
  await $("[data-close]").click();
  await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async s=>{window.copied=s;}}}));
  await $("[data-team-link]").click();
  assert.equal(await page.evaluate(()=>window.copied),toTeam("机自"));
  await $("#teamCentre [data-follow]").click();
  await $("#teamFilter").selectOption("");
  assert.equal(new URL(page.url()).searchParams.has("team"),false);
  assert.equal(await $("#fixtures .fixture").count(),50);
  assert.equal(await $(".report-tag").count(),44);
  await $("#stageFilter").selectOption("KO");
  assert.equal(await $('[data-reports="yes"]').innerText(),"有公告 4");
  await $('[data-reports="no"]').click();
  assert.equal(await $(".fixture").count(),4);
  await $(".fixture").last().click();
  assert.match(await $("#cupDialog").textContent(),/未收录本场/);
  await $("[data-close]").click();
  await $("#stageFilter").selectOption("");
  assert.equal(await $(".fixture").count(),6);
  await $('[data-reports="yes"]').click();
  assert.equal(await $(".fixture").count(),44);
  for(const [id,expected] of [["B-R1-2",/弃赛/],["B-R1-3",/乌龙球/]]){
    await $('.fixture[data-game="'+id+'"]').click();
    assert.match(await $(".match-report").textContent(),expected);
    await $("[data-close]").click();
  }

  // Separate dates, fixtures and admin changes from archival records.
  const flags=await page.evaluate(()=>{
    const all=MatchCentre.games(), valid=all.find(g=>g.review), final=all.find(g=>g.round==="Final");
    const {review,...v}=valid, {review:omit,...f}=final;
    const moved={...f,date:"2026-06-01"};
    const old={...f,date:"2026-05-29"};
    const corrected=Spectator.reviewed(old);
    state.cardRules.knockoutDates={[f.id]:old.date};
    return [corrected.date,old.date,Spectator.reviewed(old).date,Spectator.reviewed(moved).date,
      ...[{date:"2026-06-01"},{home:"其他"},{score:[90,88]},{penalty:[4,2]}].map(p=>!!Spectator.reviewed({...v,...p}).review)];
  });
  assert.deepEqual(flags,["2026-06-14","2026-05-29","2026-05-29","2026-06-01",false,false,false,false]);
  await page.goto(toTeam("悉商"));
  assert.equal(await $("#teamFilter").inputValue(),"悉商");
  assert.equal(await page.evaluate(()=>localStorage.getItem("sufa:team")),"机自");
  await $("#seasonSelector").selectOption("2027");
  assert.ok(!new URL(page.url()).searchParams.has("team"));
  assert.ok(await $("#teamCentre").isHidden());
  assert.equal(await $("#fixtures .fixture").count(),0);
  assert.ok(await $("#reportFilter").isHidden());
  assert.equal(await $(".team-photos").count(),0);

  // Same name, separate teams. Use event-derived stats, not a roster.
  await page.evaluate(()=>{
    Object.assign(state,{groupATeams:["一队","二队"],groupBTeams:[],
      matches:[{id:"test",round:1,group:"A",home:"一队",away:"二队",date:"2027-04-20",score:[1,0]}],
      cardRules:{fixtures:{test:{events:[{id:"g1",linked:true,side:"home",team:"一队",type:"goal",player:"同名",minute:42}]}}},
      scorers:[{id:"manual",team:"二队",player:"同名",goals:3}],
      cards:[{id:"card",team:"二队",player:"同名",red:1,yellow:0},{id:"alt",team:"一队",player:"ABC Test",red:0,yellow:2}]});
    renderAll();
  });
  await $('[data-tab=scorers]').click();
  await $("#panel-scorers .rank-search select").selectOption("一队");
  assert.equal(await $("#scorersTable tbody tr:visible td").first().textContent(),"2");
  await $("#scorersTable .rank-name:visible").click();
  assert.match(await $(".player-games").textContent(),/42′ 进球/);
  assert.match(await $(".player-totals").textContent(),/进球1黄牌—红牌—/);
  await $(".player-games button").click();
  assert.match(await $(".timeline").textContent(),/42′.*一队/);
  await $("[data-close]").click();
  await $('[data-tab=cards]').click();
  const q=$("#panel-cards input[type=search]");
  await q.fill("ａbcTEST");
  assert.equal(await $("#cardsTable .rank-name:visible").textContent(),"ABC Test");
  await q.fill("无结果");
  assert.ok(await $("#cardsTable").isHidden());
  await $("#panel-cards .rank-search button").click();
  assert.equal(await $("#cardsTable .rank-name:visible").count(),2);
  assert.deepEqual(dialogs,[]);
  console.log("PASS: read-only 2026 fallback, announcements, clean links, clipboard fallback, seasons, player isolation, search and profile");
}).catch(e=>{ console.error(e);process.exitCode=1; });
