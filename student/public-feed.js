// One-way projection. Never forward a backup, a card_rules object, a roster or a raw event.
const Schedule = require("../schedule-utils");
const Rankings = require("../rankings");
const Stats = require("../season-stats");
const rounds = { QF:"八强赛", SF:"半决赛", Third:"季军赛", Final:"决赛" };
function check(ok, message) {
  if (!ok) throw new Error(message);
}
function label(s, max=60) {
  return typeof s === "string" && s.trim() && s.length <= max &&
    !/[\x00-\x1f\x7f@<>]|\d{7}/.test(s.normalize("NFKC").replace(/[\s-]/g,""));
}
const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 999;
const scoreOK = s => Schedule.validScore(s) && s.every(count);
function slot(s, season) {
  const date = s.date || "", time = s.time || "", venue = s.venue || "";
  check(!date || Schedule.isMatchDate(date,season), "比赛日期不属于本赛季。");
  check(!time || typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time), "开球时间不正确。");
  check(!venue || label(venue,30), "请检查场地名称。");
  return {date,time,venue};
}
function project(source, options) {
  return projectCup(source,options,false);
}
// Only the reviewed, offline results builder uses the legacy rules. Never
// let a URL parameter, a local backup or a network response opt into them.
function projectLegacyResults(source) {
  return projectCup(source,{},true);
}
function projectCup(source, {names=false, updated="", matchday=false}={},legacy) {
  // true is reserved for synthetic demos / user-selected offline backups.
  // Network requests use a server-side Set of exact [team, player] pairs.
  const partial=names instanceof Set;
  const visible=(team,player)=>names===true || (partial && names.has(JSON.stringify([team,player])));
  const hasNames=names===true || (partial && names.size>0);
  check(source && typeof source==="object" && !Array.isArray(source),"请使用网站导出的赛季备份。");
  const season = source.season || source.currentSeason;
  check(legacy ? season==="2026" : typeof season==="string" && /^20\d\d$/.test(season) && season>="2027","请选择 2027 或以后的学院杯备份。");
  const {groupATeams:a,groupBTeams:b,matches,knockoutMatches:ko,cardRules:rules={}}=source;
  check(rules && typeof rules==="object" && !Array.isArray(rules),"备份中的赛季规则不正确。");
  check(!Object.hasOwn(rules,"_pendingUntil"), "赛果正在保存，稍后再试。");
  check([a,b,matches,ko].every(Array.isArray),"缺少分组或赛程。");
  const teams = [...a,...b];
  check(teams.every(t=>label(t,40)), "请检查球队名称。");
  const problem = Schedule.validateCup(a,b);
  check(!problem,problem);
  const expected=a.length*(a.length-1)/2 + b.length*(b.length-1)/2;
  check(matches.length===expected, "小组赛场次不完整，请先检查赛程。");
  const ids = new Set(), pairs = new Set();
  for (const m of matches.concat(ko)) {
    check(m && typeof m.id==="string" && /^[a-zA-Z0-9_-]{1,64}$/.test(m.id) && !ids.has(m.id)
      && (!m.season || m.season===season) && (!/^\d{4}-/.test(m.id) || m.id.startsWith(season+"-")), "场次编号重复或不属于本赛季。");
    ids.add(m.id);
    check(m.score==null || scoreOK(m.score), "比赛比分不正确。");
  }
  for (const m of matches) {
    const group = m.group==="A"?a:m.group==="B"?b:[];
    const key=JSON.stringify([m.home,m.away].sort());
    check(group.includes(m.home) && group.includes(m.away) && m.home!==m.away && !pairs.has(key) &&
      Number.isInteger(m.round) && m.round>=1 && m.round<=8, "小组赛对阵有重复或与分组不符。");
    pairs.add(key);
  }
  const groups = [a,b].map((list,i)=>{
    const code = i?"B":"A", games = matches.filter(m=>m.group===code);
    const complete = Schedule.completeRoundRobin(list,games);
    const ranks = Rankings.calculate(list,games,rules.tieDecisions);
    // The original 2026 board used overall goal difference, not head-to-head.
    if(legacy)ranks.sort((x,y)=>y.points-x.points || y.gd-x.gd || y.gf-x.gf || x.team.localeCompare(y.team,"zh-CN"));
    const rows = ranks.map((r,index)=>({
      name:r.team,rank:!legacy && complete && r.pendingTie ? null : r.played ? index+1 : 0,
      played:r.played, win:r.win, draw:r.draw, lose:r.lose, gf:r.gf, ga:r.ga, gd:r.gd, points:r.points
    }));
    return {code,complete,rows};
  });
  const seeds = new Map();
  if(groups.every(g=>g.complete && g.rows.slice(0,4).every(r=>r.rank)))
    for(const g of groups) for(const r of g.rows.slice(0,4)) seeds.set(g.code+r.rank,r.name);
  const counted = [], games = [];
  function add(m,home,away,winner,homeSlot="",awaySlot="") {
    const info=rules.fixtures?.[m.id] || {};
    const {date,time,venue}=slot({date:m.date,time:info.time,venue:info.venue},season);
    check(info.changes==null || Array.isArray(info.changes),"请检查改期记录。");
    const changes=(info.changes || []).map(c=>{
      const fields=["date","time","venue"];
      check(c && typeof c.at==="string" && Number.isFinite(Date.parse(c.at)) &&
        [c.before,c.after].every(v=>v && fields.every(k=>typeof v[k]==="string")) &&
        fields.some(k=>c.before[k]!==c.after[k]),"请检查改期记录。");
      try{
        return {at:new Date(c.at).toISOString(),before:slot(c.before,season),after:slot(c.after,season)};
      }catch{throw Error("请检查改期记录。");}
    });
    const played=!!m.score;
    // Optional matchday data is never a result. Only confirmed scores can
    // change tables, individual totals, the bracket or the champion.
    const live=matchday && !played && home && away && info.live ? info.live : null;
    if(live)check(["上半场","中场","下半场","点球决胜中"].includes(live.phase) &&
      scoreOK(live.score) && live.score.every(n=>n<=99),"请检查临时比分或比赛阶段。");
    const events=[];
    if ((played || live) && (hasNames || matchday) && Array.isArray(info.events)) {
      const stats=[];
      for(const e of info.events) {
        if (!e || !["goal","yellow","red","mvp"].includes(e.type) ||
            !["home","away"].includes(e.side) || !label(e.player) ||
            !Number.isInteger(e.minute) || e.minute<0 || e.minute>150) continue;
        const team=e.side==="home"?home:away;
        if(e.team && e.team!==team)continue;
        const named=visible(team,e.player);
        if(e.type==="mvp" && (!named || !played))continue;
        if(!named && !matchday)continue;
        events.push({type:e.type,player:named?e.player:"",minute:e.minute,side:e.side});
        if(named)stats.push(e);
      }
      events.sort((x,y)=>(x.type==="mvp"?151:x.minute)-(y.type==="mvp"?151:y.minute));
      if(played && hasNames)counted.push({ready:true,played,home,away,events:stats});
    }
    games.push({id:m.id,home:home || homeSlot,away:away || awaySlot,homeSlot,awaySlot,group:m.group || "KO",
      round:m.round,stage:m.group?m.group+"组 · 第"+m.round+"轮":rounds[m.round],
      homeKnown:!!home,awayKnown:!!away,ready:!!(home && away),played,score:played?[...m.score]:null,
      live:live?{phase:live.phase,score:[...live.score]}:null,
      penalty:m.penalty?[...m.penalty]:null,winner,date,time,venue,changes,events});
  }
  for(const m of matches) {
    check(!m.penalty && m.date,"请检查小组赛的日期或点球记录。");
    add(m,m.home,m.away,!m.score || m.score[0]===m.score[1]?"":m.score[0]>m.score[1]?"home":"away");
  }
  const bracket=Schedule.generateKnockoutBracket(season), advanced=new Map();
  check(ko.length===bracket.length,"淘汰赛需要完整的 8 个签位。");
  for(const ref of bracket) {
    const m=ko.find(x=>x.id===ref.id);
    check(m && m.round===ref.round && (!m.group || m.group==="KO") &&
      ["homeSeed","awaySeed","homeFrom","awayFrom"].every(k=>(m[k] || null)===(ref[k] || null)), "淘汰赛签位不符合当年学院杯规则。");
    const resolve=side=>seeds.get(ref[side+"Seed"]) || advanced.get(ref[side+"From"]);
    const home=resolve("home"),away=resolve("away");
    const origin=side=>ref[side+"Seed"] || ref[side+"From"].slice(5).replace("-winner","胜").replace("-loser","负");
    let winner="";
    const tied=m.score && m.score[0]===m.score[1];
    check(m.penalty==null || tied && scoreOK(m.penalty) && m.penalty[0]!==m.penalty[1],"请核对点球比分。");
    if(m.score) {
      check(home && away && (!tied || m.penalty),"晋级来源或决胜比分未确认。");
      const [x,y]=tied?m.penalty:m.score;
      winner=x>y?"home":"away";
      advanced.set(m.id+"-winner",x>y?home:away);
      advanced.set(m.id+"-loser",x>y?away:home);
    }
    add({...m,group:null},home,away,winner,origin("home"),origin("away"));
  }
  games.sort((x,y)=>(x.date || "z").localeCompare(y.date || "z") || x.time.localeCompare(y.time));
  const result={version:1,season,updated:updated?new Date(updated).toISOString():"",names:hasNames,
    partialNames:partial,teams,groups,games,scorers:[],cards:[]};
  if (hasNames) {
    const clean=(rows,fields)=>{
      if(partial && Array.isArray(rows))rows=rows.filter(r=>r && visible(r.team,r.player));
      check(Array.isArray(rows) && rows.every(r=>r && teams.includes(r.team) && label(r.player)
        && fields.every(f=>count(r[f]))),"请检查榜单中的球队、显示名或数字。");
      return rows.map(r=>({team:r.team,player:r.player,...Object.fromEntries(fields.map(k=>[k,r[k]]))}));
    };
    const totals=Stats.totals({currentSeason:season,cardRules:rules,
      scorers:clean(source.scorers || [],["goals"]),cards:clean(source.cards || [],["red","yellow"])},counted);
    result.scorers=clean(totals.scorers.filter(r=>r.goals>0),["goals"]);
    result.cards=clean(totals.cards.filter(r=>r.yellow || r.red),["yellow","red"]);
  }
  check(JSON.stringify(result).length<230000, "本次公开数据过大，请先核对重复记录。");
  return result;
}
module.exports={project,projectLegacyResults};
