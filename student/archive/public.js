// Network side: keep the official tables independent from the surviving reports.
const Release=require("../../cup-release");
const compile=require("./core");
const original=require("./2026.json");
const events=require("./2026.events.json");
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const ensure=condition=>{if(!condition)throw Error("历史赛季校验不通过");};
function attachReports(cup,{pairs=[],reports=[]}={},baseline=null) {
  Release.validate("2026",pairs,reports);
  const byId=new Map(events.map(row=>[row[0],row]));
  for(const row of reports)byId.set(row[0],row);
  let covered=0;
  for(const [id,row] of byId){
    const g=cup.games.find(x=>x.id==="2026-"+id);
    ensure(g);
    if(baseline){
      const previous=baseline.games.find(x=>x.id===g.id);
      if(!previous || previous.home!==g.home || previous.away!==g.away)continue;
      // A correction must never reassign a bulletin to a different game.
      if(!reports.includes(row)&&(!same(g.score,previous.score)||g.date!==previous.date||
        !same(g.penalty,previous.penalty)))continue;
    }
    try{g.bulletin=Release.decode(g,row,pairs);covered++;}
    catch(error){if(!baseline)throw error;}
  }
  cup.archive.covered=covered;
}
function projectArchive(data,revision,release={pairs:[],reports:[]}){
  const {matches,knockoutMatches,groupATeams,groupBTeams}=data;
  ensure(same(groupATeams,original.A)&&same(groupBTeams,original.B)&&matches.length===42&&knockoutMatches.length===8);
  const find=(rows,id)=>rows.find(r=>r.id===id || r.id==="2026-"+id);
  const source={...original,revision};
  source.matches=original.matches.map(([id,,home,away])=>{
    const m=find(matches,id);
    ensure(m && m.home===home && m.away===away && m.group===id[0] && m.round===Number(id[3]) &&
      Array.isArray(m.score)&&m.score.length===2);
    return [id,m.date,home,away,...m.score];
  });
  source.knockout=original.knockout.map(([id,date,a,b])=>{
    const m=find(knockoutMatches,id);
    const slot=s=>typeof s==="string" && s.replace(/^2026-/,"");
    ensure(m && m.round===id.replace(/\d+$/,"") && Array.isArray(m.score) && m.score.length===2 &&
      slot(m.homeSeed||m.homeFrom)===a && slot(m.awaySeed||m.awayFrom)===b);
    // The 2026 site had planned dates here; keep the played dates from the season review.
    return [id,date,a,b,...m.score,m.penalty||null];
  });
  const players=rows=>rows.filter(r=>{
    ensure([...original.A,...original.B].includes(r.team)&&Release.name(r.player));
    return true;
  });
  const scorers=players(data.scorers).map(({team,player,goals})=>({team,player,goals}));
  const cards=players(data.cards).map(({team,player,yellow,red})=>({team,player,yellow,red}));
  const count=n=>Number.isInteger(n)&&n>=0&&n<100;
  ensure(scorers.length>0 && cards.length>0 && scorers.every(r=>count(r.goals)&&r.goals>0) &&
    cards.every(r=>count(r.yellow)&&count(r.red)&&r.red+r.yellow>0));
  const order=(x,y)=>x.team.localeCompare(y.team,"zh-CN")||x.player.localeCompare(y.player,"zh-CN");
  scorers.sort((x,y)=>y.goals-x.goals || order(x,y));
  cards.sort((x,y)=>y.red-x.red || y.yellow-x.yellow || order(x,y));
  source.teams=original.teams.map(({team})=>{
    const values=cards.filter(r=>r.team===team);
    const sum=k=>values.reduce((n,r)=>n+r[k],0);
    return {team,goals:scorers.filter(r=>r.team===team).map(r=>r.goals),yellow:sum("yellow"),red:sum("red")};
  });
  const cup=compile(source);
  const baseline=compile(original);
  ensure(cup.archive.credited<=cup.archive.goals);
  attachReports(cup,release,baseline);
  const allowed=new Set(release.pairs.map(row=>Release.key(...row)));
  const approved=rows=>{
    const id=r=>Release.key(r.team,r.player);
    ensure(new Set(rows.map(id)).size===rows.length);
    return rows.map((r,i)=>({...r,rank:i+1,person:r.player,variants:[]})).filter(r=>allowed.has(id(r)));
  };
  cup.scorers=approved(scorers);
  cup.cards=approved(cards);
  cup.names=!!(cup.scorers.length || cup.cards.length ||
    cup.games.some(g=>g.bulletin?.entries.some(e=>e.player)));
  if(cup.names){
    cup.partialNames=true;
    cup.archive.details={covered:cup.archive.covered,cardPlayers:cards.length};
  }
  return cup;
}
module.exports={attachReports,projectArchive};
