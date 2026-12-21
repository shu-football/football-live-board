// Pure fixture planning. Keep the existing pairing and seeding functions as the source of truth.
const PitchPlan = ((ScheduleUtils) => {
  const shift = (day,n)=>new Date(Date.parse(day+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
  const timeOK = s=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const daysApart=(a,b)=>Math.abs(Date.parse(a)-Date.parse(b))/86400000;
  function plan(season,A,B,opts) {
    const invalid=ScheduleUtils.validateCup(A,B);
    if(invalid) throw Error(invalid);
    const {start,end,days,times,fields,blocked,gap}=opts;
    const valid=d=>ScheduleUtils.isMatchDate(d,season);
    if(!valid(start)||!valid(end)||start>end) throw Error("请选择本赛季内有效的起止日期。");
    if(!days.length || days.some(n=>!Number.isInteger(n)||n<0||n>6)) throw Error("至少选一个比赛日。");
    if(!times.length||times.some(t=>!timeOK(t))||new Set(times).size!==times.length) throw Error("开球时间请使用 17:00 这样的格式，不能重复。");
    if(!fields.length||fields.some(t=>!t.trim()||t.length>30)||new Set(fields.map(t=>t.normalize("NFKC").replace(/\s/g,"").toLowerCase())).size!==fields.length) throw Error("请填写不同的场地名，每个最多 30 字。");
    if(blocked.some(d=>!valid(d))) throw Error("避开日期请按本赛季的 YYYY-MM-DD 填写。");
    if(!Number.isInteger(gap)||gap<0||gap>30) throw Error("休息日须为 0–30 的整数。");
    const slots=[...times].sort().flatMap(time=>fields.map(venue=>({time,venue})));
    const queue=[...ScheduleUtils.generateRoundRobin(A,"A",season,start),...ScheduleUtils.generateRoundRobin(B,"B",season,start)]
      .sort((a,b)=>a.round-b.round||Number(a.id.split("-").at(-1))-Number(b.id.split("-").at(-1)));
    const matches=[],fixtures={},last=new Map(),ko=ScheduleUtils.generateKnockoutBracket(season);
    const rest=(date,t)=>!last.has(t)||daysApart(date,last.get(t))>gap;
    let date=start;
    const nextDay=()=>{
      while(date<=end && (blocked.includes(date)||!days.includes(new Date(date).getUTCDay()))) date=shift(date,1);
      if(date>end) throw Error("所选时段排不完，请延长截止日、增加场次或调整休息日。");
      const day=date;
      date=shift(date,1);
      return day;
    };
    while(queue.length) {
      const day=nextDay();
      for (const slot of slots) {
        const i=queue.findIndex(m=>rest(day,m.home)&&rest(day,m.away));
        if(i===-1) break;
        const [match]=queue.splice(i,1);
        match.date=day;
        matches.push(match);
        fixtures[match.id]={...slot};
        last.set(match.home,day);
        last.set(match.away,day);
      }
    }
    for(const stage of [["QF"],["SF"],["Third","Final"]]) {
      date=shift(date,gap);
      const pending=ko.filter(m=>stage.includes(m.round));
      while(pending.length) {
        const day=nextDay();
        for (const slot of slots) {
          const m=pending.shift();
          if (!m) break;
          m.date=day;
          fixtures[m.id]={...slot};
        }
      }
    }
    return {matches,ko,fixtures,gap};
  }
  function checkSlot(all,meta,id,day,time,venue,gap=0) {
    if(time&&!timeOK(time)) return "开球时间无效。";
    if(venue.length>30) return "场地名称不能超过 30 字。";
    if(Boolean(time)!==Boolean(venue)) return "请同时填写开球时间和场地，或同时留空。";
    const game=all.find(m=>m.id===id);
    for (const m of all) {
      if (m.id===id || !m.date) continue;
      const other=meta[m.id];
      if(day===m.date && time && time===other?.time && venue.normalize("NFKC").replace(/\s/g,"").toLowerCase()===String(other.venue).normalize("NFKC").replace(/\s/g,"").toLowerCase()) return "此时间、场地已有比赛。";
      if (gap && daysApart(day,m.date)<=gap) {
        const related=[m.homeFrom,m.awayFrom].some(x=>x?.startsWith(id+"-")) || [game.homeFrom,game.awayFrom].some(x=>x?.startsWith(m.id+"-"));
        const same=game.group && m.group && [m.home,m.away].some(t=>t===game.home||t===game.away);
        if(related || same || !!game.group!==!!m.group) return "该调整将使球队休息不足 "+gap+" 个完整日。";
      }
    }
    return "";
  }

  const el=id=>document.getElementById(id);
  const split=id=>el(id).value.split(/[,，、;；\n]/).map(t=>t.trim()).filter(Boolean);
  function options(start) {
    const days=[...document.querySelectorAll("#playDays input:checked")].map(x=>Number(x.value));
    return {start,end:el("planEnd").value||state.currentSeason+"-12-31",days,
      times:split("planTimes"),fields:split("planFields"),blocked:split("planBlocked"),
      gap:el("planGap").valueAsNumber};
  }
  async function preview(season,a,b,start) {
    const result=plan(season,a,b,options(start));
    const list=[...result.matches,...result.ko];
    const esc=DomUtils.escapeHtml;
    const stages={QF:"八强赛",SF:"半决赛",Final:"决赛",Third:"季军赛"};
    const days=new Set(list.map(m=>m.date));
    const rows=list.map(m=>{
      const slot=result.fixtures[m.id];
      const sides=m.group ? m.home+" vs "+m.away : knockoutSource(m,"home")+" vs "+knockoutSource(m,"away");
      return "<tr><td>"+MatchCentre.day(m.date)+"<br>"+slot.time+"</td><td>"+esc(slot.venue)+"</td><td>"+(m.group?m.group+" 组 · 第 "+m.round+" 轮":stages[m.round])+"<br>"+esc(sides)+"</td></tr>";
    });

    Cup.open("排赛预览 · "+season,
      '<h3>'+list.length+' 场 · '+days.size+' 个比赛日</h3><p>'+list[0].date+' 至 '+list.at(-1).date+'，小组赛 '+result.matches.length+' 场，淘汰赛 '+result.ko.length+' 场。</p>'+
      '<div class="plan-scroll"><table><thead><tr><th>开球</th><th>场地</th><th>对阵</th></tr></thead><tbody>'+rows.join("")+'</tbody></table></div>'+
      '<p>确认后替换本赛季未开赛的赛程，保留球员库。取消可调整条件。</p>'+
      '<div class="dialog-actions"><button type="button" class="secondary" data-close>返回调整</button><button id="confirmPlan">确认保存赛程</button></div>');
    return new Promise(resolve=>{
      let approved=false;
      const box=el("cupDialog");
      el("confirmPlan").onclick=()=>{ approved=true; box.close(); };
      box.addEventListener("close",()=>resolve(approved?result:null),{once:true});
    });
  }
  return {plan,preview,checkSlot};
})(typeof module!=="undefined" && module.exports ? require("./schedule-utils") : ScheduleUtils);
if(typeof module!=="undefined" && module.exports) module.exports=PitchPlan;
