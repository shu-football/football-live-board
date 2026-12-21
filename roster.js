// A review holds no raw workbook/IDs. Row tags are anonymous and scoped to one import.
const RosterReview = (() => {
  const esc = DomUtils.escapeHtml;
  const key = s => s.normalize("NFKC").toLowerCase().replace(/\s+/g,"");
  function check(entries, saved, names, groups) {
    const byPerson=new Map(), byNumber=new Map(), byName=new Map(), nameTeams=new Map();
    const results=entries.map(e=>({...e,team:names.get(e.team).trim(),warnings:[],skip:false,separate:false}));
    for(const row of results) {
      const {team,name,number,tag,warnings}=row;
      if (!team || /^\d{5,}$/.test(team) || (groups.length && !groups.includes(team))) warnings.push("请匹配已分组队名");
      if(number==null) warnings.push(row.issue||"缺号码");
      const id=JSON.stringify([key(team),key(name)]);
      const n=JSON.stringify([key(team),number]);
      const namesake=nameTeams.get(key(name));
      if(namesake && key(namesake.team)!==key(team) && (!tag || !namesake.tag)) {
        warnings.push("跨队同名，缺学号，需确认是否同一人");
        namesake.warnings.push("跨队同名，缺学号，需确认是否同一人");
      }
      if(!namesake||!tag) nameTeams.set(key(name),row);
      const same=saved.filter(p=>key(p.team_name)===key(team)&&key(p.player_name)===key(name));
      if (same.some(p=>p.jersey_number===number)) { row.skip=true; warnings.push("已在球员库"); }
      if (tag && byPerson.has(tag)) {
        const prev=byPerson.get(tag);
        if (prev.team!==team) {
          warnings.push("跨队学号重复");
          prev.warnings.push("跨队学号重复");
        } else warnings.push(prev.name!==name?"同学号不同姓名":"同一学号已出现");
        row.skip=true;
      } else if (tag) byPerson.set(tag,row);
      const prior=byName.get(id);
      if (prior && prior.tag && tag && tag!==prior.tag && number!==null && prior.number!==number && prior.number!==null) {
        row.separate=true;
        warnings.push("同名不同学号，分开保留");
        prior.warnings.push("同名不同学号，分开保留");
      } else if (prior) {
        warnings.push("同队重名，待核对");
        row.skip=true;
      }
      if (!prior) byName.set(id,row);
      if(!row.skip && same.length && !row.separate) {
        warnings.push("保留库中原号码");
        row.skip=true;
      }
      if(!row.skip && number!==null) {
        if (byNumber.has(n) || saved.some(p=>key(p.team_name)===key(team)&&p.jersey_number===number)) {
          warnings.push("同队重号");
          if(byNumber.has(n)) byNumber.get(n).warnings.push("同队重号");
        }
        byNumber.set(n,row);
      }
    }
    return results;
  }

  const underway=()=>[...state.matches,...state.knockoutMatches].some(m=>m.score) ||
    state.scorers.length || state.cards.length ||
    Object.values(state.cardRules.fixtures||{}).some(s=>s.live||s.events?.length);
  function openDraw(teams) {
    if (!mustAdmin() || underway()) return;
    try {
      sessionStorage.setItem("sufa:draw:"+state.currentSeason,JSON.stringify({teams}));
      const u=new URL("draw.html",location.href);
      u.searchParams.set("season",state.currentSeason);
      if(state.mode==="local") u.searchParams.set("demo","1");
      location.assign(u.href);
    } catch { Cup.message("此浏览器不允许暂存，请单独打开抽签台。"); }
  }
  function review(report) {
    const {entries,notes}=report;
    const groups=[...state.groupATeams,...state.groupBTeams];
    const known=[...new Set([...groups,...PlayerPool.getTeams(state)])];
    const sources=[...new Set(entries.map(e=>e.team))];
    const names=new Map(sources.map(s=>[s,known.find(t=>key(s)===key(t))||s]));
    const summary=entries.reduce((m,e)=>m.set(e.team,1+(m.get(e.team)||0)),new Map());
    Cup.open("导入前核对 · "+state.currentSeason,
      '<section class="roster-review"><p>仅导入队名、姓名和球衣号。学号仅用于本次查重，缺号可保留。请确认下方比赛用队名。</p>'+
      '<h3 id="reviewCount"></h3><p>勾选参加本届学院杯的队伍，最多 16 支。未勾选的队伍不会导入。</p><div id="reviewMismatch" role="alert"></div>'+
      '<div class="roster-names">'+sources.map((s,i)=>{
        const label='比赛用队名 '+(i+1);
        const current=names.get(s);
        const field=groups.length ?
          '<select aria-label="'+label+'"><option value="">选择对应队伍</option>'+groups.map(t=>'<option '+(current===t?"selected":"")+'>'+esc(t)+'</option>').join("")+'</select>' :
          '<input aria-label="'+label+'" value="'+esc(current)+'" maxlength="60">';
        return '<div><label><input type="checkbox" class="include-team" checked> <span>'+esc(s)+' <small>'+summary.get(s)+' 人</small></span></label>'+field+'</div>';
      }).join("")+'</div>'+
      (notes.length?'<details><summary>读取提示与跳过项（'+notes.length+'）</summary>'+notes.map(esc).join("<br>")+'</details>':"")+
      '<details id="reviewWarnings"><summary></summary><div></div></details>'+
      '<details><summary>查看全部名单</summary><div id="reviewList"></div></details>'+
      (sources.length>=8&&!underway()?'<p><button type="button" class="secondary" id="drawOnly">只带队名去抽签</button> 不保存球员名单，离开会丢失未保存的修改。</p>':"")+
      (state.mode==="cloud"?'<label class="cloud-ack"><input type="checkbox" id="allowRoster"> 我确认有权将队名、姓名和球衣号保存到云端，并了解这些资料可能被公开读取。</label>':"")+
      '<div class="dialog-actions"><button class="secondary" data-close>取消</button><button id="confirmRoster">'+(state.mode==="cloud"?"确认导入云端":"确认导入")+'</button></div></section>');
    const box=document.getElementById("cupDialog");
    const ok=box.querySelector("#confirmRoster");
    const accept=box.querySelector("#allowRoster");
    const drawOnly=box.querySelector("#drawOnly");
    const fields=[...box.querySelectorAll(".roster-names :is(input:not([type=checkbox]),select)")];
    const include=[...box.querySelectorAll(".include-team")];
    let rows;
    const refresh=()=>{
      names.clear();
      fields.forEach((f,i)=>{
        f.disabled=!include[i].checked;
        if(!f.disabled) names.set(sources[i],f.value.trim());
      });
      rows=check(entries.filter(e=>names.has(e.team)),state.players,names,groups);
      const flagged=rows.filter(r=>r.warnings.length);
      const count=rows.filter(r=>!r.skip).length;
      box.querySelector("#reviewCount").textContent="已选 "+names.size+" / "+sources.length+" 队 · "+rows.length+" 条记录 · 新增 "+count+" · 跳过 "+(rows.length-count);
      const excess=new Set([...PlayerPool.getTeams(state),...names.values()].map(key)).size>16;
      const mismatch=[...names.values()].some(t=>!t || /^\d{5,}$/.test(t)||(groups.length&&!groups.includes(t)))||
        new Set([...names.values()].map(key)).size!==names.size;
      ok.disabled=excess || mismatch || !count || (accept && !accept.checked);
      if(drawOnly) drawOnly.disabled=mismatch||names.size<8||names.size>16||!PlayerPool.getTeams(state).every(t=>[...names.values()].includes(t));
      box.querySelector("#reviewMismatch").textContent=excess?"超出 16 队，请取消勾选不参赛的队伍。":mismatch?"请为每队指定不同且有效的比赛用队名。":"";
      const warnings=box.querySelector("#reviewWarnings");
      warnings.querySelector("summary").textContent="需留意的记录（"+flagged.length+"）";
      warnings.querySelector("div").innerHTML=flagged.map(r=>'<p>'+esc(r.ref)+" · "+esc(r.name)+" · "+esc(r.warnings.join("、"))+(r.skip?"（跳过）":"")+'</p>').join("");
      warnings.open=!!flagged.length;
      box.querySelector("#reviewList").innerHTML=rows.map(r=>'<p>'+esc(r.team)+'　'+esc(r.name)+'　'+(r.number??"—")+(r.skip?" · 跳过":"")+'</p>').join("");
    };
    refresh();
    if(accept) accept.onchange=refresh;
    if(drawOnly) drawOnly.onclick=()=>{
      refresh();
      if(drawOnly.disabled) return;
      box.close();
      openDraw([...names.values()]);
    };
    [...fields,...include].forEach(f=>f.addEventListener("input",refresh));
    return new Promise(resolve=>{
      let chosen=null;
      ok.onclick=()=>{
        refresh();
        if(ok.disabled) return;
        chosen=rows.filter(r=>!r.skip).map(({name,number,team,separate})=>({name,number,team,separate}));
        box.close();
      };
      box.addEventListener("close",()=>{
        if(box.querySelector(".roster-review")) box.replaceChildren();
        resolve(chosen);
      },{once:true});
    });
  }
  function actions() {
    const box=document.getElementById("rosterActions");
    box.replaceChildren();
    if (!state.canEdit||state.isMediaOnly) return;
    const teams=PlayerPool.getTeams(state);
    const draftKey="sufa:draw:"+state.currentSeason;
    const started=underway();
    const draw=document.getElementById("openDraw");
    const available=teams.length>=8&&teams.length<=16&&!started;
    draw.onclick=null;
    if (available || (!started&&!teams.length)) {
      draw.onclick=e=>{
        e.preventDefault();
        openDraw(teams);
      };
    }
    box.innerHTML="<b>"+teams.length+" 队 · "+state.players.length+" 人</b>"+
      (available?'<button type="button">带队名去抽签</button><small>只传递队名，不带球员资料。请先保存已编辑内容。</small>':"");
    if (available) box.querySelector("button").onclick=()=>draw.click();
    if(started) return;
    try {
      const item=JSON.parse(sessionStorage.getItem(draftKey));
      if(!item?.groups) return;
      const {groupA:a,groupB:b}=item.groups;
      if(ScheduleUtils.validateCup(a,b)||!teams.every(t=>[...a,...b].includes(t))) {
        box.append("抽签名单和当前球员库不一致，请核对。");
        return;
      }
      document.getElementById("operations").hidden=false;
      document.getElementById("adminToggle").setAttribute("aria-expanded","true");
      document.getElementById("teamNamesInputA").value=a.join("\n");
      document.getElementById("teamNamesInputB").value=b.join("\n");
      MatchCentre.estimate();
      document.getElementById("seasonConfigResult").textContent="抽签结果已带回，尚未保存。请核对后预览排赛。";
      document.getElementById("seasonConfigSection").scrollIntoView();
      sessionStorage.removeItem(draftKey);
    } catch { /* Session storage can be unavailable in private browsing. */ }
  }
  return { review,check,actions };
})();
if (typeof module!=="undefined" && module.exports) module.exports=RosterReview;
