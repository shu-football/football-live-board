// All public match-day information is derived from the selected season.
const Matchday = (() => {
  function slot(date, time, venue) {
    return {date:date || "", time:time || "", venue:venue || ""};
  }
  function validSlot(s) {
    return s && typeof s.date === "string" && (!s.date || /^\d{4}-\d{2}-\d{2}$/.test(s.date) &&
      !isNaN(Date.parse(s.date)) && new Date(s.date).toISOString().slice(0,10)===s.date) &&
      typeof s.time === "string" && (!s.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time)) &&
      typeof s.venue === "string" && s.venue.length <= 30;
  }
  function validChange(v) {
    return v && typeof v.at === "string" && Number.isFinite(Date.parse(v.at)) &&
      validSlot(v.before) && validSlot(v.after) && !same(v.before,v.after);
  }
  const same = (a,b) => a.date===b.date && a.time===b.time && a.venue===b.venue;
  const history = info => Array.isArray(info?.changes) ? info.changes.filter(validChange) : [];
  function record(info, before, after) {
    const changes = history(info);
    if (same(before, after) || !(before.date || before.time || before.venue)) return changes;
    // First assignment of an unknown time/field isn't a reschedule.
    if (!["date","time","venue"].some(k=>before[k] && before[k]!==after[k])) return changes;
    return [...changes,{at:new Date().toISOString(),before,after}];
  }
  function label(s) {
    return [s.date||"日期待定",s.time||"时间待定",s.venue||"场地待定"].join(" · ");
  }
  function notice(m, season) {
    const latest=m.changes.at(-1);
    return ["【"+season+" 学院杯 · 赛程调整】",m.home+" vs "+m.away,
      "原定："+label(latest.before), "现定："+label(m),
      "请两队及裁判按新安排到场。"].join("\n");
  }
  function stages(games) {
    const rounds = [
      ["小组赛",m=>m.group!=="KO"], ["八强赛",m=>m.group==="KO"&&m.round==="QF"],
      ["半决赛",m=>m.group==="KO"&&m.round==="SF"],
      ["决赛日",m=>m.group==="KO"&&["Third","Final"].includes(m.round)]
    ];
    return rounds.map(([name,include])=>{
      const rows=games.filter(include);
      return {name, total:rows.length, done:rows.filter(m=>m.played).length};
    }).filter(s=>s.total);
  }
  const api={record,history,validChange,slot,notice,stages};
  if (typeof document==="undefined") return api;
  const el=id=>document.getElementById(id);
  const esc=DomUtils.escapeHtml;
  const when=new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});
  function badge(m) {return m.changes?.length ? '<span class="change-flag">已调整</span>' : "";}
  function details(m) {
    if(!m.changes?.length) return "";
    const latest=m.changes.at(-1);
    return '<section class="slot-change"><div><b>赛程调整</b><button class="secondary" type="button" id="copyChange">复制改期通知</button></div>'+
      '<p><b>原定</b> <s>'+esc(label(latest.before))+'</s></p><p><b>现定</b> '+esc(label(m))+'</p>'+
      '<details><summary>变更记录（'+m.changes.length+'）</summary><ol>'+
      m.changes.slice().reverse().map(c=>'<li><time>'+when.format(new Date(c.at))+' 更新</time>'+
        esc(label(c.before))+' → '+esc(label(c.after))+'</li>').join("")+'</ol></details></section>';
  }
  function bindCopy(m) {
    const button=el("copyChange");
    if(!button) return;
    button.onclick=async()=>{
      const text=notice(m,state.currentSeason);
      try {
        await navigator.clipboard.writeText(text);
        if(button.isConnected) el("dialogStatus").textContent="已复制，可粘贴到领队群。";
      } catch {
        if(!button.isConnected) return;
        const area=document.createElement("textarea");
        area.readOnly=true;
        area.rows=6;
        area.setAttribute("aria-label","手动复制改期通知");
        area.value=text;
        el("dialogStatus").replaceChildren(area);
        area.select();
      }
    };
  }
  function render(list) {
    const box=el("seasonRoad");
    const parts=stages(list);
    const total=list.length, done=list.filter(m=>m.played).length;
    const changed=list.filter(m=>!m.played && m.changes.length)
      .sort((a,b)=>Date.parse(b.changes.at(-1).at)-Date.parse(a.changes.at(-1).at));
    const latest=changed[0];
    const alert=el("changeNotice");
    alert.hidden=!latest;
    if (latest) {
      alert.innerHTML='<button data-game="'+esc(latest.id)+'"><b>赛程调整</b><span>'+esc(latest.home)+' vs '+esc(latest.away)+
        '</span><span>'+esc(label(latest))+'</span>'+Cup.icon("arrow")+'</button>';
    }
    const key=JSON.stringify([state.currentSeason,parts]);
    if(box.dataset.stats===key) return;
    box.dataset.stats=key;
    box.hidden=!total;
    if (!total) {box.replaceChildren();return;}
    const percent=Math.floor(100*done/total);
    const active=parts.find(s=>s.total!==s.done);
    box.innerHTML='<header><b>赛季进度</b><span>'+done+' / '+total+' 场完赛</span><strong>'+percent+'%</strong></header>'+
      '<div class="season-legs">'+parts.map(s=>'<div class="season-leg '+(s===active?"current":s.done===s.total?"completed":"")+
        '"><i><i style="--advance:'+s.done/s.total+'"></i></i><span>'+s.name+'</span><small>'+s.done+'/'+s.total+'</small></div>').join("")+'</div>';
  }
  return {...api,badge,details,bindCopy,render};
})();
if (typeof module!=="undefined" && module.exports) module.exports=Matchday;
