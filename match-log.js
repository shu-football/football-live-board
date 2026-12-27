// Per-fixture public notes. Temporary scores never advance a team or count in the table.
const MatchLog=(()=>{
  const el=id=>document.getElementById(id);
  const esc=DomUtils.escapeHtml;
  const labels={goal:"进球",yellow:"黄牌",red:"红牌",mvp:"本场最佳"};
  const phases=["上半场","中场","下半场","点球决胜中"];
  const liveOK=value=>phases.includes(value?.phase)&&ScheduleUtils.validScore(value?.score);
  function visible(info) {
    const events=Array.isArray(info?.events) ? info.events.filter(e=>e&&Object.hasOwn(labels,e.type)&&
      ["home","away"].includes(e.side)&&typeof e.player==="string"&&e.player.length<=60&&
      Number.isInteger(e.minute)&&e.minute>=0&&e.minute<=150):[];
    return {events, live:liveOK(info?.live) ? info.live:null};
  }
  function timeline(m,edit=false){
    return m.events?.length?'<ol class="timeline">'+m.events.map((e,i)=>
      '<li><time>'+(e.type==="mvp"?"全场":e.minute+"′")+'</time><b class="'+e.type+'">'+labels[e.type]+'</b>'+
      '<span>'+esc(m[e.side])+'　'+esc(e.player)+'</span>'+
      (edit?'<small>'+(e.settled?"已结算":e.linked?"已同步":"仅详情")+'</small><button type="button" class="secondary" data-undo="'+i+'">移除</button>':"")+'</li>').join("")+'</ol>':
      (m.played?'<p class="hint">本场未记录比赛事件。</p>':"");
  }
  function exceeds(events,score) {
    return Array.isArray(events)&&events.length>0&&(!score||["home","away"].some((side,i)=>events.filter(e=>e?.side===side&&e.type==="goal").length>score[i]));
  }
  const busy=()=>state.cloudSaving||state.seasonLoading;
  async function update(m,patch) {
    if(!mustAdmin()||busy()||m.season!==state.currentSeason) return;
    const slots=state.cardRules.fixtures ||= {};
    const old=slots[m.id];
    slots[m.id]={...old,...patch};
    if(!await persistChanges("保存比赛详情失败",m.id)){
      if(old) slots[m.id]=old; else delete slots[m.id];
      el("cupDialog").close();
      return;
    }
    el("cupDialog").close();
    Cup.message("已保存本场记录。");
  }
  function open(id,logNow=false) {
    if (!mustAdmin()) return;
    const m=MatchCentre.games().find(g=>g.id===id);
    if (!m || !m.ready) return;
    m.season=state.currentSeason;
    const title=m.home+" vs "+m.away;
    if(!m.played && !(m.live && logNow)) {
      const inputs=["home","away"].map((side,i)=>'<label>'+esc(m[side])+
        '<input required id="live-'+side+'" type="number" min="0" max="99" value="'+(m.live?.score[i]??0)+'"></label>');
      Cup.open(title,'<form id="liveForm" class="match-form"><p>临时比分仅供展示，不参与排名或晋级。完场后请在赛果录入区保存正式比分。</p>'+
        '<label>比赛阶段<select id="livePhase">'+phases.map(p=>'<option'+(m.live?.phase===p?" selected":"")+'>'+p+'</option>').join("")+
        '</select></label><div class="live-grid">'+inputs.join("")+'</div><div class="dialog-actions">'+
        (m.live?'<button type="button" id="stopLive" class="secondary">撤下临时比分</button>':'<button type="button" class="secondary" data-close>取消</button>')+
        '<button type="submit">更新临时比分</button></div></form>'+
        (m.live?'<button id="recordLive">记录进球或红黄牌</button>'+timeline(m):""));
      el("liveForm").onsubmit=e=>{
        e.preventDefault();
        const live={score:["home","away"].map(side=>el("live-"+side).valueAsNumber),phase:el("livePhase").value};
        if(exceeds(m.events,live.score)) return el("dialogStatus").textContent="请先核对已记录的进球。";
        if(liveOK(live)) update(m,{live});
      };
      if(m.live) {
        el("recordLive").onclick=()=>open(id,true);
        el("stopLive").onclick=()=>{
          if(m.events.length) return el("dialogStatus").textContent="请先保存正式比分，或移除本场事件。";
          if(confirm("仅撤下本场临时比分？")) update(m,{live:null});
        };
      }
      return;
    }
    Cup.open(title,'<form id="eventForm" class="match-form">'+
      '<p>'+(m.live?m.live.phase+" "+m.live.score.join(" : ")+" · 新进球可同步临时比分。":"完场 "+m.score.join(" : ")+" · 录入不会修改完场比分。")+'</p>'+
      timeline(m,true)+'<div class="live-grid"><label>球队<select id="eventSide"><option value="home">'+esc(m.home)+'</option><option value="away">'+esc(m.away)+'</option></select></label>'+
      '<label>球员<select id="eventRoster"></select></label></div>'+
      '<label id="manualEvent">球员姓名<input id="eventPlayer" placeholder="请填写比赛显示名" maxlength="60"></label>'+
      '<div class="live-grid"><label>记录类型<select id="eventType">'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")+'</select></label>'+
      '<label>分钟<input id="eventMinute" required type="number" min="0" max="150" placeholder="例：32"></label></div>'+
      '<label class="log-check"><input type="checkbox" id="linkEvent" '+(state.currentSeason==="2026"?"":"checked")+'>同步射手榜或红黄牌（已手工登榜请取消）</label>'+
      (m.live?'<label class="log-check"><input type="checkbox" id="addLiveGoal" checked>球队临时比分加一（已记分请取消）</label>':"")+
      '<div class="dialog-actions"><button class="secondary" type="button" data-close>返回</button><button>保存本条记录</button></div></form>');
    const select=el("eventRoster");
    function toggle(){
      const manual=select.value==="";
      el("manualEvent").hidden=!manual;
      el("eventPlayer").required=manual;
    }
    function players(){
      const pool=PlayerPool.getByTeam(state,m[el("eventSide").value]).slice().sort((a,b)=>(a.jersey_number??1000)-(b.jersey_number??1000));
      select.replaceChildren(...pool.map(p=>new Option((p.jersey_number==null?"":p.jersey_number+" 号 · ")+p.player_name,PlayerPool.displayName(state,p))),
        new Option("手动输入",""));
      select.selectedIndex=select.options.length-1;
      el("eventPlayer").value="";
      toggle();
    }
    el("eventSide").onchange=players;
    select.onchange=toggle;
    if(m.live) el("eventType").querySelector('[value="mvp"]').remove();
    el("eventType").onchange=()=>{
      const type=el("eventType").value;
      el("eventMinute").disabled=type==="mvp";
      el("linkEvent").parentElement.hidden=type==="mvp";
      if(m.live) el("addLiveGoal").parentElement.hidden=type!=="goal";
    };
    players();
    el("eventForm").onclick=e=>{
      const button=e.target.closest("[data-undo]");
      if(!button||busy()) return;
      const at=Number(button.dataset.undo), item=m.events[at];
      const patch={events:m.events.filter((_,i)=>i!==at)};
      let notice=item.linked?"移除该事件及它贡献的统计？手工数据保留。":"仅移除这条比赛详情？";
      if(item.settled) notice+="该牌已结算，移除不会倒推其他场次，请核对停赛记录。";
      if(item.increment && m.live) {
        const score=m.live.score.slice();
        score[item.side==="home"?0:1]--;
        if(ScheduleUtils.validScore(score)&&!exceeds(patch.events,score)){
          patch.live={...m.live,score};
          notice+="临时比分将改为 "+score.join(" : ")+"。";
        }
      }
      if(confirm(notice)) update(m,patch);
    };
    el("eventForm").onsubmit=e=>{
      e.preventDefault();
      const player=normalizePlayerName(select.value||el("eventPlayer").value);
      const side=el("eventSide").value;
      const type=el("eventType").value;
      const minute=type==="mvp"?0:el("eventMinute").valueAsNumber;
      const warn=msg=>{el("dialogStatus").textContent=msg;};
      if(!player||player.length>60||!Number.isInteger(minute)||minute<0||minute>150) return warn("请核对球员和分钟。");
      if(type==="mvp"&&m.events.some(t=>t.type==="mvp")) return warn("一场只能有一位本场最佳。");
      if(m.events.some(t=>t.type===type&&t.side===side&&normalizePlayerName(t.player)===player&&t.minute===minute))
        return warn("该球员在这一分钟已有相同记录，请勿重复录入。");
      const linked=type!=="mvp" && el("linkEvent").checked;
      const increment=!!m.live && type==="goal" && el("addLiveGoal").checked;
      const events=[...m.events,{id:makeId(),side,team:m[side],type,minute,player,linked,increment}];
      const patch={events};
      if(m.live) {
        const score=m.live.score.slice();
        if(increment) score[side==="home"?0:1]++;
        if(!ScheduleUtils.validScore(score)||exceeds(events,score)) return warn("请核对临时比分，进球数不能超过已记比分。");
        patch.live={...m.live,score};
      } else if(exceeds(events,m.score)) return warn("进球记录超过完场比分，请核实。点球大战不计入。");
      events.sort((a,b)=>(a.type==="mvp"?151:a.minute)-(b.type==="mvp"?151:b.minute));
      update(m,patch);
    };
  }
  return {open,timeline,visible,exceeds};
})();
