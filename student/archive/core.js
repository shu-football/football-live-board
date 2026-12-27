// Reviewed 2026 results. This module must never import the private build input.
// Results and seeds: 2026 board. Knockout dates and team posters: 上大足球,
// 2026-06-15 https://mp.weixin.qq.com/s/t5Ix7CwqrOBnjr-oXMHUEw
// Both semi-finals are listed under 5/28, replacing the old planned dates.
const assert=require("node:assert/strict");
const {projectLegacyResults}=require("../public-feed");
const count=n=>Number.isSafeInteger(n) && n>=0 && n<=999;
const total=values=>values.reduce((a,b)=>a+b,0);
const wall=[
  {team:"机自",college:"机电工程与自动化学院",photo:"/generated/2026-gold.jpg"},
  {team:"悉商",college:"悉尼工商学院",photo:"/generated/2026-silver.jpg"},
  {team:"文法体",college:"文法体联队",photo:"/generated/2026-bronze.jpg"}
];

function compile(source) {
  const {season,A,B,matches,knockout,teams,revision}=source;
  assert.equal(season,"2026");
  assert.equal(A.length,7);assert.equal(B.length,7);
  assert.equal(matches.length,42);assert.equal(knockout.length,8);
  assert.ok(Number.isFinite(Date.parse(revision)));
  const prefix=s=>season+"-"+s;
  const cup=projectLegacyResults({
    season,groupATeams:A,groupBTeams:B,
    matches:matches.map(([id,date,home,away,x,y])=>{
      const parts=/^([AB])-R([1-7])-[1-3]$/.exec(id);
      assert.ok(parts,"小组赛编号无效");
      return {id:prefix(id),date,group:parts[1],round:+parts[2],home,away,score:[x,y]};
    }),
    knockoutMatches:knockout.map(([id,date,left,right,x,y,penalty])=>{
      const round=id.replace(/\d+$/,"");
      assert.ok(date,"须填写档案日期");
      const refs=round==="QF"?{homeSeed:left,awaySeed:right}:{homeFrom:prefix(left),awayFrom:prefix(right)};
      return {id:prefix(id),date,round,...refs,score:[x,y],penalty};
    })
  });
  assert.ok(cup.games.every(g=>g.played && g.ready));
  assert.deepEqual(teams.map(r=>r.team),cup.teams,"统计球队与实际分组不一致");
  // Same-team ties share a single row. Rank is based on the number of
  // players ahead, not the number of rows. Cards are per team only.
  const scorers=[],cards=[];
  for(const {team,goals,yellow,red} of teams) {
    assert.ok(count(yellow) && count(red) && goals.every(n=>count(n) && n>0));
    const byGoals=new Map();
    for(const n of goals)byGoals.set(n,(byGoals.get(n)||0)+1);
    for(const [goals,players] of byGoals)scorers.push({team,goals,players});
    cards.push({team,yellow,red});
  }
  scorers.sort((a,b)=>b.goals-a.goals);
  let players=0,rank=0;
  scorers.forEach((r,i)=>{
    if(!i || r.goals!==scorers[i-1].goals)rank=players+1;
    r.rank=rank;players+=r.players;
  });
  cards.sort((a,b)=>b.red-a.red || b.yellow-a.yellow);
  const final=cup.games.find(g=>g.round==="Final"),third=cup.games.find(g=>g.round==="Third");
  assert.deepEqual(wall.map(row=>row.team),
    [final[final.winner],final[final.winner==="home"?"away":"home"],third[third.winner]],
    "颁奖照片与赛果不一致");
  const days=1+(Date.parse(final.date)-Date.parse(cup.games[0].date))/86400000;
  assert.equal(days,84,"赛季日期与总结不符");
  cup.updated=new Date(revision).toISOString();
  cup.archive={scorers,cards,players,days,wall,goals:total(cup.games.map(g=>total(g.score))),
    credited:total(scorers.map(r=>r.goals*r.players)),
    red:total(cards.map(r=>r.red)),yellow:total(cards.map(r=>r.yellow))};
  return cup;
}
module.exports=compile;
