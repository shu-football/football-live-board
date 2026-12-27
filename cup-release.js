// Shared schema. The only permitted personal strings in a release are exact,
// owner-approved [team, display name] pairs. Events use an index, never raw text.
const CupRelease=(()=>{
  const key=(t,p)=>JSON.stringify([t,p]);
  const name=s=>typeof s==="string" && s===s.trim() && s.length>0 && s.length<=60 &&
    !/[\x00-\x1f\x7f@<>]|\d{7}/.test(s.normalize("NFKC").replace(/[\s-]/g,""));
  const check=(ok,why)=>{if(!ok)throw Error(why);};
  function validate(year, pairs, reports){
    check(["2026","2027"].includes(year) && Array.isArray(pairs) && pairs.length<=500 &&
      pairs.every(r=>Array.isArray(r) && r.length===2 && r.every(name)) &&
      new Set(pairs.map(r=>key(...r))).size===pairs.length,"请检查重复或无效的公开姓名。");
    const seen=new Set();
    check(Array.isArray(reports) && reports.length<=(year==="2026"?50:0),"请检查公告所属赛季。");
    for(const row of reports){
      check(Array.isArray(row)&&row.length===3,"公告格式有误。");
      const [id,forfeit,events]=row;
      check(typeof id==="string" && /^(?:[AB]-R[1-7]-[1-3]|QF[1-4]|SF[12]|Third|Final)$/.test(id) &&
        !seen.has(id) && (forfeit===""||name(forfeit)) &&
        Array.isArray(events)&&events.length<=80,"公告场次无效或重复。");
      seen.add(id);
      for(const item of events){
        check(Array.isArray(item)&&item.length>=3&&item.length<=5,"请核对公告明细。");
        const [side,type,n,note="",i=-1]=item;
        check(["home","away"].includes(side)&&["goal","own","yellow","red"].includes(type) &&
          Number.isInteger(n)&&n>0&&n<=(type==="red"?1:type==="yellow"?2:99) &&
          ["","直红","黄牌改判为红牌","两黄变一红","2张","乌龙球","乌龙"].includes(note) &&
          Number.isInteger(i)&&i>=-1&&i<pairs.length,"公告中的事件或球员无效。");
      }
    }
  }
  function decode(game,row,pairs) {
    const [,forfeit,items]=row;
    const sides=[game.home,game.away],goals=[0,0];
    if(forfeit){
      check(sides.includes(forfeit),"弃赛球队与对阵不一致。");
      goals[1-sides.indexOf(forfeit)]=3;
    }
    const entries=items.map(([side,type,count,note="",i=-1])=>{
      const team=game[side],approved=pairs[i];
      check(!approved || approved[0]===team,"公告球员与球队不一致。");
      if(type==="goal"||type==="own")goals[type==="own"?1-sides.indexOf(team):sides.indexOf(team)]+=count;
      const player=approved?approved[1]:"";
      return {team,player,person:player,type,count,note,shirt:""};
    });
    check(game.score && game.score.every((n,i)=>n===goals[i]),"公告进球与比赛比分不一致。");
    return {entries,forfeit};
  }
  function select(year,released,chosen){
    const positions=new Map(chosen.map((r,i)=>[key(...r),i]));
    const reports=released.reports.map(([id,forfeit,events])=>[id,forfeit,events.map(([side,k,n,note="",i=-1])=>{
      const pair=released.pairs[i];
      const next=pair?positions.get(key(...pair)):undefined;
      return next===undefined?[side,k,n,note]:[side,k,n,note,next];
    })]);
    validate(year,chosen,reports);
    return {pairs:chosen,reports};
  }
  // Imported on the owner's computer only. No shirt numbers, notes outside the
  // fixed vocabulary, roster fields or alias names can cross the save boundary.
  function importReports(input,games){
    check(input && Array.isArray(input.reports) && input.reports.length>0 &&
      input.reports.length<=50,"请选择 2026 逐场公告 JSON。");
    const aliases=new Map();
    for(const [team,from,to] of input.aliases||[]){
      check([team,from,to].every(name),"请核对公告异名。");
      aliases.set(key(team,from),to);
    }
    const pairs=[],positions=new Map();
    const reports=input.reports.map(m=>{
      const game=games.find(g=>g.id===m.id || g.id==="2026-"+m.id);
      check(game && game.home===m.home && game.away===m.away && game.date===m.date &&
        JSON.stringify([game.score,game.penalty||null])===JSON.stringify([m.score,m.penalty||null]) &&
        Array.isArray(m.items),"公告日期、对阵或比分与赛程不符："+m.id);
      const row=[m.id,m.forfeit||"",m.items.map(([team,raw,type,n,,note=""])=>{
        check([game.home,game.away].includes(team)&&name(raw),"请核对公告中的球队和球员。");
        const player=aliases.get(key(team,raw))||raw;
        const who=key(team,player);
        if(!positions.has(who))positions.set(who,pairs.push([team,player])-1);
        return [game.home===team?"home":"away",type,n,note,positions.get(who)];
      })];
      decode(game,row,pairs);
      return row;
    });
    validate("2026",pairs,reports);
    return {pairs,reports};
  }
  return {key,name,validate,decode,select,importReports};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=CupRelease;
