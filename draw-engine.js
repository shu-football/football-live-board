// The animation never chooses a slot. One indivisible draw consumes exactly one remaining ticket.
const DrawEngine = ((ScheduleUtils) => {
  function randomIndex(length) {
    if (!Number.isInteger(length) || length < 1 || length > 16) throw Error("没有可用的签位。");
    const limit = Math.floor(4294967296 / length) * length;
    const value = new Uint32Array(1);
    do { crypto.getRandomValues(value); } while (value[0] >= limit);
    return value[0] % length;
  }
  function validTeams(teams) {
    if (!Array.isArray(teams) || teams.length < 8 || teams.length > 16 ||
        teams.some(t=>typeof t!=="string" || t.trim()!==t || /[\r\n]/.test(t))) return false;
    const {groupA,groupB}=ScheduleUtils.splitGroups(teams,false);
    return !ScheduleUtils.validateCup(groupA,groupB);
  }
  function start(teams, mode, larger="random") {
    if(!validTeams(teams)) throw Error("请检查名单：8–16 支不同的球队。");
    if(!["captain","physical","quick"].includes(mode)) throw Error("抽签模式无效。");
    const odd=teams.length%2;
    const extra=odd && (mode==="physical" && ["A","B"].includes(larger) ? larger==="A" : randomIndex(2)===0);
    return {teams:[...teams],mode,a:Math.floor(teams.length/2)+Number(extra),records:[]};
  }
  const tickets = s => ["A","B"].flatMap((g,i)=>Array.from({length:i?s.teams.length-s.a:s.a},(_,j)=>g+(j+1)));
  const remaining = s => tickets(s).filter(slot=>!s.records.some(r=>r.slot===slot));
  const waiting = s => s.teams.filter(team=>!s.records.some(r=>r.team===team));
  function valid(s) {
    if(!s || !validTeams(s.teams) || !Number.isInteger(s.a) || Math.abs(s.teams.length-2*s.a)>1 ||
       !["captain","physical","quick"].includes(s.mode) || !Array.isArray(s.records) || s.records.length>s.teams.length) return false;
    const teams=new Set(s.teams), free=new Set(tickets(s));
    return s.records.every(r=>r && teams.delete(r.team) && free.delete(r.slot));
  }
  function pick(s,team,chosen) {
    if(!valid(s)||!waiting(s).includes(team)) throw Error("这支球队已抽过或不在名单里。");
    const free=remaining(s);
    if(s.mode!=="physical" && chosen!==undefined) throw Error("电子抽签不可指定签位。");
    const slot=s.mode==="physical" ? chosen : free[randomIndex(free.length)];
    if(!free.includes(slot)) throw Error("该签位不可用。");
    const record={team,slot};
    s.records.push(record);
    return record;
  }
  function groups(s) {
    if(!valid(s)||waiting(s).length) return null;
    const teams=tickets(s).map(slot=>s.records.find(r=>r.slot===slot).team);
    return {groupA:teams.slice(0,s.a),groupB:teams.slice(s.a)};
  }
  return {start,valid,tickets,remaining,waiting,pick,groups};
})(typeof module!=="undefined" && module.exports ? require("./schedule-utils") : ScheduleUtils);
if(typeof module!=="undefined" && module.exports) module.exports=DrawEngine;
