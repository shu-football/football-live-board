// A single bracket model feeds the desktop board, phone rounds and exported image.
const Finals = (() => {
  const $=id=>document.getElementById(id);
  const esc=DomUtils.escapeHtml;
  const keys=["QF1","QF2","QF3","QF4","SF1","SF2","Final","Third"];
  const rounds=["八强赛","半决赛","决赛 · 季军赛"];
  const sides=["home","away"];
  const trophy='<svg viewBox="0 0 100 100" class="cup-gold" aria-hidden="true"><path d="M23 18H7Q7 49 35 50M77 18H93Q93 49 65 50" stroke="#edab15" stroke-width="6" fill="none"/><path fill="#f5aa13" d="M21 9H79Q77 53 55 59L53 73 69 82H31L47 73 45 59Q23 53 21 9"/><path fill="#ffdc52" d="M21 9H68Q68 49 50 59Q25 52 21 9"/><path stroke="#fff5b8" stroke-width="5" fill="none" d="M31 15Q33 40 43 46"/><path stroke="#ffd137" stroke-width="5" stroke-linecap="round" d="M19 8H81M33 81H67"/><path fill="#142e54" d="M29 83H71L76 94H24Z"/><path fill="#ecb326" d="M39 85H61V91H39Z"/></svg>';
  let selected="",year="",page=0,slots={};
  const action=(kind,label,ready,id="")=>'<button type="button" class="finals-export" data-print="'+kind+'"'+
    (id?' id="'+id+'"':"")+(ready?'':' disabled title="名次确定后开放"')+'>'+Cup.icon("download")+label+'</button>';
  function model() {
    const defaults=ScheduleUtils.generateKnockoutBracket(state.currentSeason);
    const seeds=qualifiedSeeds();
    const clean=id=>id.replace(/^\d{4}-/,"");
    return Object.fromEntries(defaults.map(slot=>{
      const key=clean(slot.id);
      const m=state.knockoutMatches.find(x=>clean(x.id)===key);
      const info=state.cardRules.fixtures?.[m?.id];
      const teams=m?getKnockoutMatchTeams(m.id,seeds):{};
      const ready=!!(teams.home&&teams.away);
      const result=ready?getMatchWinner(m):null;
      const live=ready&&!result?MatchLog.visible(info).live:null;
      const score=result?m.score:live?.score;
      const penalties=result && score[0]===score[1] && ScheduleUtils.validScore(m.penalty);
      const name=key==="Final"?"决赛":key==="Third"?"季军赛":(key.startsWith("Q")?"八强赛 ":"半决赛 ")+key.at(-1);
      const time=[m?.date?m.date.slice(5).replace("-","/"):"",info?.time].filter(Boolean).join(" ");
      const rows=sides.map((side,i)=>({
        side, seed:knockoutSource(m||slot,side), team:teams[side]||"", winner:result?.winner===side,
        from:clean((m||slot)[side+"From"]||"").replace(/-(winner|loser)$/,""),
        score:score?String(score[i])+(penalties?"("+m.penalty[i]+")":""):"—"
      }));
      return [key,{key,name,rows,id:m?.id,ready,live,played:!!result,winner:teams[result?.winner],time}];
    }));
  }
  function card(key) {
    const m=slots[key], id=key.toLowerCase();
    const head=m.live ? m.live.phase : m.played ? "完场" : m.time;
    const rows=m.rows.map(r=>
      '<button class="road-row'+(r.winner?" ko-winner":"")+'" id="'+id+'-'+r.side+'" '+
      (r.team?'data-road="'+esc(r.team)+'" aria-pressed="false" aria-label="查看'+esc(r.team)+'的晋级路线"':"disabled")+'>'+
      (r.team?Cup.crest(r.team):'<span class="road-seed">'+esc(r.seed)+'</span>')+
      '<span class="ko-team-name">'+esc(r.team||"待定")+'</span><b class="ko-score">'+r.score+'</b></button>').join("");
    return '<article class="road-match '+id+(m.played?" finished":"")+'"'+(key==="Final"?' id="knockoutFinalCard"':"")+'>'+
      (key==="Final"?trophy:"")+
      '<button class="road-head" '+(m.id?'data-game="'+esc(m.id)+'"':"disabled")+'><b>'+m.name+'</b><span>'+
      esc(head||"待赛")+(m.id?Cup.icon("arrow"):"")+'</span></button>'+rows+
      (["Final","Third"].includes(key)?'<div class="road-medal" '+(m.winner?"":"hidden")+'>'+(key==="Final"?'冠军 <b id="teamChampion">':'季军 <b id="teamThirdPlace">')+esc(m.winner||"—")+'</b></div>':"")+'</article>';
  }
  const small=()=>matchMedia("(max-width:980px)").matches;
  function markPage(index) {
    page=index;
    $("roundNav").querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-pressed",String(i===page)));
  }
  function highlight(replay=false) {
    if(selected&&!keys.some(key=>slots[key].rows.some(r=>r.team===selected))) selected="";
    $("cupRoad").classList.toggle("tracking",!!selected);
    $("cupRoad").querySelectorAll("[data-road]").forEach(b=>{
      b.setAttribute("aria-pressed",String(b.dataset.road===selected));
    });
    $("clearRoute").hidden=!selected;
    const route=keys.filter(key=>selected&&slots[key].rows.some(r=>r.team===selected));
    const last=slots[route.at(-1)];
    let medal="";
    if(last?.played) {
      if(last.key==="Final") medal=last.winner===selected?"冠军":"亚军";
      else if(last.key==="Third") medal=last.winner===selected?"季军":"第四名";
      else if(last.key.startsWith("Q")&&last.winner!==selected) medal="止步八强";
    }
    const tips=slots.QF1.ready?"点击球队查看晋级路线，点击场次查看详情":"小组排名确认后，八强对阵将自动更新";
    $("routeLabel").textContent=selected ? selected+" · 晋级路线" : tips;
    const progress=route.map(k=>slots[k].name).concat(medal||[]);
    const strip=$("routeSteps");
    strip.hidden=!selected;
    strip.innerHTML=progress.map((name,i)=>'<span style="--leg:'+i+'">'+esc(name)+'</span>').join("");
    $("replayRoad").hidden=!keys.some(k=>slots[k].played);
    connect();
    animateRoad(replay);
  }
  let lastPath="";
  function animateRoad(force) {
    const road=$("cupRoad");
    const path=JSON.stringify([year,selected,keys.map(k=>slots[k].winner || "")]);
    if(!force && path===lastPath) return;
    lastPath=path;
    road.classList.remove("road-playing");
    void road.offsetWidth;
    road.classList.add("road-playing");
    for(const key of keys) for(const r of slots[key].rows) {
      const node=$(key.toLowerCase()+"-"+r.side);
      node.classList.toggle("moving-team",!!r.team && (selected ? selected===r.team : r.winner || !!r.from));
      node.style.setProperty("--leg",key.startsWith("Q")?0:key.startsWith("S")?1:2);
    }
  }
  function bracket() {
    const road=$("cupRoad");
    if(year!==state.currentSeason){page=0; selected=""; year=state.currentSeason;}
    slots=model();
    const ready=prefix=>keys.filter(k=>k.startsWith(prefix)).every(k=>slots[k].ready);
    $("bracketExports").innerHTML=action("eight","八强海报",ready("Q"))+action("four","四强海报",ready("S"))+
      action("bracket","导出图片",true,"exportKnockoutBtn");
    road.innerHTML='<svg id="knockoutSvg" aria-hidden="true"></svg>'+
      [keys.slice(0,4),keys.slice(4,6),keys.slice(6)].map((list,i)=>
        '<section class="road-round" aria-label="'+rounds[i]+'">'+list.map(card).join("")+'</section>').join("");
    markPage(page);
    if(small()) road.scrollLeft=page*road.clientWidth;
    highlight();
  }
  function connect() {
    const road=$("cupRoad"),svg=$("knockoutSvg");
    if(!svg||!road.clientWidth||small()) return;
    const base=road.getBoundingClientRect(), paths=[];
    const edge=(key,side)=>$(key.toLowerCase()+"-"+side).getBoundingClientRect();
    const mid=r=>r.top+r.height/2-base.top;
    for(const key of keys.slice(4)) for(const r of slots[key].rows) {
      if(!keys.includes(r.from)) continue;
      const target=edge(key,r.side), a=edge(r.from,"home"), b=edge(r.from,"away");
      const forward=a.left<target.left;
      const x=(forward?a.right:a.left)-base.left, y=(mid(a)+mid(b))/2;
      const end=(forward?target.left:target.right)-base.left, bottom=mid(target);
      const lit=selected&&r.team===selected;
      const halfway=x+(end-x)*(key==="Third"?.36:.55);
      const advancing=r.team && (!selected || lit);
      const style=(lit?"route-line ":"")+(advancing?"advance-line":"");
      paths.push({lit,html:'<path class="'+style+'" pathLength="1" style="--leg:'+(key.startsWith("S")?0:1)+'" d="M '+x+' '+y+' H '+halfway+' V '+bottom+' H '+end+'"/>'});
    }
    svg.setAttribute("viewBox","0 0 "+base.width+" "+base.height);
    const markup=paths.sort((a,b)=>Number(a.lit)-Number(b.lit)).map(p=>p.html).join("");
    if(svg.savedPaths!==markup) {
      svg.innerHTML=markup;
      svg.savedPaths=markup;
    }
  }
  function bind(){
    const road=$("cupRoad");
    document.addEventListener("click",e=>{
      const b=e.target.closest("button[data-print]");
      if(!b||b.disabled||state.seasonLoading) return;
      Posters.finals(b.dataset.print,slots,honoursData(MatchCentre.games()),b);
    });
    $("roundNav").onclick=e=>{
      const b=e.target.closest("[data-page]");
      if(!b) return;
      markPage(Number(b.dataset.page));
      road.scrollTo({left:page*road.clientWidth,behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"instant":"smooth"});
    };
    road.onscroll=()=>{
      if(small()&&road.clientWidth) markPage(Math.max(0,Math.min(2,Math.round(road.scrollLeft/road.clientWidth))));
    };
    road.onclick=e=>{
      const b=e.target.closest("[data-road]");
      if(!b) return;
      selected=selected===b.dataset.road?"":b.dataset.road;
      highlight();
    };
    $("clearRoute").onclick=()=>{selected="";highlight();};
    $("replayRoad").onclick=()=>highlight(true);
  }
  document.addEventListener("DOMContentLoaded",bind,{once:true});
  let tick;
  function starts(m) {
    if (!m?.date || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(m.time||"")) return NaN;
    return Date.parse(m.date+"T"+m.time+":00+08:00");
  }
  function countdown(node,m) {
    const start=starts(m);
    const update=()=>{
      if(!node.isConnected) {clearInterval(tick);return;}
      const secs=Math.ceil((start-Date.now())/1000);
      if(!(secs>0)) {
        clearInterval(tick);
        node.textContent=secs<=0?"等待现场开赛":"开球时间待定";
        return;
      }
      const values=[Math.floor(secs/86400),Math.floor(secs/3600)%24,Math.floor(secs/60)%60,secs%60];
      node.innerHTML=values.map((v,i)=>'<b>'+String(v).padStart(2,"0")+'</b>'+["天","时","分","秒"][i]).join(" ");
    };
    tick=setInterval(update,1000);
    update();
  }
  function hero(list) {
    clearInterval(tick);
    $("finalStage")?.remove();
    $("openingClock")?.remove();
    const m=list.find(g=>g.round==="Final"&&g.ready&&!g.played);
    document.body.classList.toggle("final-night",!!m);
    if(!m) {
      if(list.some(g=>g.played||g.live)) return;
      const opening=list.find(g=>g.ready && g.date);
      if(!(starts(opening)>Date.now())) return;
      $("billboard").insertAdjacentHTML("afterbegin",'<div id="openingClock">距揭幕战 <span class="cup-clock"></span></div>');
      countdown($("openingClock").firstElementChild,opening);
      return;
    }
    $("headline").textContent="决赛";
    $("headline").classList.remove("long-title");
    $("featured").hidden=true;
    const date=[MatchCentre.day(m.date),m.time,m.venue].filter(Boolean).map(esc).join(" · ");
    const result=m.live?m.live.score.join(" : "):"VS";
    const pair='<div class="title-match"><strong>'+Cup.crest(m.home)+esc(m.home)+'</strong><b class="result">'+result+'</b><strong>'+esc(m.away)+Cup.crest(m.away)+'</strong></div>';
    const upcoming=starts(m)>Date.now();
    document.querySelector(".poster").insertAdjacentHTML("beforeend",'<div id="finalStage"><div class="title-pair">'+pair+'<div>'+date+
      '</div></div><div class="title-time"><span>'+(m.live?esc(m.live.phase):upcoming?"距离开赛还有":"决赛预告")+
      '</span><div class="cup-clock"></div><button data-game="'+esc(m.id)+'">比赛详情'+Cup.icon("arrow")+'</button></div></div>');
    if(!m.live) countdown($("finalStage").querySelector(".cup-clock"),m);
  }
  const awardIcons={
    boot:'<path d="M4 30 14 26 30 13l5 4q6 3 9-5l4 14v6L4 36q-5-3 0-6ZM9 36v3m8-4v3m21-5v3m6-4v3M23 19l4 4m-9 0 4 4m7-12 4 4"/>',
    star:'<path d="m25 5 6 13 15 2-11 10 3 14-13-7-13 7 3-14L4 20l15-2Z"/>'
  };
  function honoursData(list) {
    const final=list.find(m=>m.round==="Final"&&m.played);
    const champion=Cup.champion(list,"Final");
    const podium=[champion,final?.[getMatchWinner(final)?.loser],Cup.champion(list,"Third")];
    const complete=!!champion&&list.every(m=>m.played);
    const teams=[...state.groupATeams,...state.groupBTeams];
    const board=SeasonStats.totals(state,list.filter(g=>g.played)).scorers;
    const leaders=board.filter(r=>teams.includes(r.team)&&r.goals>0);
    const candidates=leaders.filter(r=>r.goals===leaders[0]?.goals).map(({team,player,goals})=>({team,player,goals}));
    const saved=complete && state.cardRules.awards;
    // Corrections that change the lead, a tie or the final void stale announcements.
    const valid=saved && JSON.stringify(podium)===JSON.stringify(saved.podium);
    let boot=valid && Array.isArray(saved.leaders) && saved.leaders.length===candidates.length &&
      candidates.every((r,i)=>["player","goals","team"].every(k=>r[k]===saved.leaders[i]?.[k])) && Array.isArray(saved.boot)
      ? candidates.filter((r,i)=>saved.boot.includes(i)) : [];
    const m=saved?.mvp;
    let star=valid && teams.includes(m?.team) && typeof m?.player==="string" && m.player.trim() && m.player.length<=60 ? [m] : [];
    const archive=complete && Spectator.personalAwards(podium);
    const portraits={};
    if (archive) {
      const matches=(r,a)=>r.team===a.team && r.player===a.player && (a.goals===undefined || a.goals===r.goals);
      // An explicit admin choice (including withdrawal) overrides the historic record.
      // Keep the original leader objects for the editor; don't write photos to cardRules.
      if (saved===undefined) {
        if (candidates.length===1 && matches(candidates[0],archive.boot)) boot=candidates;
        else if (state.mode==="offline" && !board.length) boot=[archive.boot];
        if (teams.includes(archive.star.team)) star=[archive.star];
      }
      for (const [kind,rows] of Object.entries({boot,star})) {
        if (rows.length===1 && matches(rows[0],archive[kind])) portraits[kind]=archive[kind];
      }
    }
    return {complete,podium,candidates,boot,star,teams,portraits};
  }
  const medals=["冠军","亚军","季军"];
  const podiumOrder=[1,0,2]; // Left to right; archived records and medal IDs stay in rank order.
  const expandIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg>';
  let photoIndex=0;
  function teamPhotos(rows) {
    if (!rows.length) return "";
    return '<section class="team-photos" aria-label="颁奖合照">'+
      '<div class="honour-label"><h3>颁奖合照</h3><small>来源：上大足球</small></div>'+
      '<div class="medal-picker" role="group" aria-label="选择合照">'+podiumOrder.map(i=>
        '<button type="button" data-medal="'+i+'" aria-pressed="'+(photoIndex===i)+'">'+medals[i]+' · '+esc(rows[i].team)+'</button>'
      ).join("")+'</div><div class="photo-strip">'+podiumOrder.map(i=>{
        const r=rows[i];
        const alt=medals[i]+' · '+esc(r.college)+'颁奖合照';
        const wide=i===1;
        const image='<img loading="lazy" decoding="async" src="'+esc(r.photo)+'" alt="'+alt+'" width="1080" height="'+(wide?607:810)+'">';
        return '<button type="button" class="team-shot" data-shot="'+i+'" data-selected="'+(photoIndex===i)+
          '" aria-haspopup="dialog" aria-label="放大查看'+alt+'">'+
          (wide?'<picture class="wide-shot" style="--photo:url(&quot;'+esc(r.photo)+'&quot;)">'+image+'</picture>':image)+
          '<span><b>'+medals[i]+'</b>'+esc(r.college)+
          expandIcon+'</span></button>';
      }).join("")+'</div></section>';
  }
  function selectPhoto(i) {
    photoIndex=i;
    const panel=$("panel-honours");
    panel.querySelectorAll("[data-medal]").forEach(b=>b.setAttribute("aria-pressed",Number(b.dataset.medal)===i));
    panel.querySelectorAll("[data-shot]").forEach(b=>b.dataset.selected=Number(b.dataset.shot)===i);
  }
  function enlarge(rows,selected,personal=false) {
    let index=personal?selected:podiumOrder.indexOf(selected);
    Cup.open(personal?"个人荣誉":"颁奖合照",'<div class="shot-view"><div class="shot-frame"><img alt="" draggable="false"></div><nav aria-label="查看照片">'+
      '<button type="button" class="secondary" aria-label="上一张">'+Cup.icon("arrow")+'</button>'+
      '<strong aria-live="polite"></strong><button type="button" class="secondary zoom-toggle">放大</button>'+
      '<button type="button" class="secondary" aria-label="下一张">'+Cup.icon("arrow")+'</button></nav></div>');
    const view=$("cupDialog").querySelector(".shot-view");
    // Close the whole viewer when a credit is withdrawn, even if it is the next slide.
    view.dataset.gallery=JSON.stringify(rows.map(r=>r.photo));
    view.dataset.personal=String(personal);
    const img=view.querySelector("img");
    const frame=img.parentElement;
    const [prev,zoom,next]=view.querySelectorAll("button");
    if (rows.length===1) prev.hidden=next.hidden=true;
    function setZoom(on,point) {
      const rect=img.getBoundingClientRect();
      const x=point ? (point.clientX-rect.left)/rect.width : .5;
      const y=point ? (point.clientY-rect.top)/rect.height : .5;
      frame.classList.toggle("zoomed",on);
      zoom.textContent=on?"还原":"放大";
      frame.scrollLeft=on ? x*img.width-frame.clientWidth/2 : 0;
      frame.scrollTop=on ? y*img.height-frame.clientHeight/2 : 0;
    }
    img.onclick=e=>setZoom(!frame.classList.contains("zoomed"),e);
    zoom.onclick=()=>setZoom(!frame.classList.contains("zoomed"));
    const show=i=>{
      setZoom(false);
      index=(i+rows.length)%rows.length;
      const rank=personal?index:podiumOrder[index];
      const r=rows[rank], label=personal?r.label:medals[rank]+" · "+r.college;
      img.alt=label+(personal?"":"颁奖合照");
      frame.classList.toggle("narrow-shot",personal && r.kind==="star");
      img.src=r.photo;
      view.querySelector("strong").textContent=label;
    };
    prev.onclick=()=>show(index-1);
    next.onclick=()=>show(index+1);
    const dialog=$("cupDialog");
    const move=e=>{
      if(e.key==="ArrowLeft"||e.key==="ArrowRight") {
        e.preventDefault();
        show(index+(e.key==="ArrowLeft"?-1:1));
      }
    };
    dialog.addEventListener("keydown",move);
    dialog.addEventListener("close",()=>dialog.removeEventListener("keydown",move),{once:true});
    show(index);
  }
  const awards=[["boot","金靴奖","金靴海报"],["star","最佳球员","最佳球员海报"]];
  function awardMarkup(d,portraits) {
    const text=r=>esc(r.player)+" · "+esc(r.team)+(r.goals?" · "+r.goals+" 球":"");
    return awards.map(([kind,label,copy])=>{
      const title='<b><svg viewBox="0 0 50 50" aria-hidden="true">'+awardIcons[kind]+'</svg>'+label+'</b>';
      const download=action(kind,copy,d[kind].length>0);
      const i=portraits.findIndex(p=>p.kind===kind);
      if (i<0) return '<div class="award-row">'+title+'<span>'+
        (d[kind].length?d[kind].map(text).join("<br>"):d.complete?"待赛事组确认":"尚未决出")+
        '</span>'+download+'</div>';
      const r=portraits[i],alt=esc(r.label);
      return '<article class="award-feature"><button type="button" class="award-shot '+kind+
        '" aria-haspopup="dialog" aria-label="放大查看'+alt+'" data-portrait="'+i+'">'+
        '<img loading="lazy" decoding="async" src="'+esc(r.photo)+'" alt="'+alt+'">'+expandIcon+'</button>'+
        '<div>'+title+'<strong>'+esc(r.player)+'</strong><span>'+esc(r.team)+' · '+r.shirt+' 号'+
        (r.goals?' · '+r.goals+' 球':'')+'</span>'+download+'</div><i aria-hidden="true">'+r.shirt+'</i></article>';
    }).join("");
  }
  function honours(list) {
    const d=honoursData(list);
    const photos=d.complete ? Spectator.podiumPhotos(d.podium) : [];
    const portraits=awards.filter(([kind])=>d.portraits[kind]).map(([kind,label])=>{
      const r=d.portraits[kind];
      return {...r,kind,label:label+" · "+r.player+" · "+r.team+" "+r.shirt+" 号"};
    });
    if (!photos.length) photoIndex=0;
    const view=$("cupDialog").querySelector(".shot-view");
    if (view && $("cupDialog").open) {
      const rows=view.dataset.personal==="true"?portraits:photos;
      if (view.dataset.gallery!==JSON.stringify(rows.map(r=>r.photo))) $("cupDialog").close();
    }
    const editor=state.canEdit&&!state.isMediaOnly;
    $("panel-honours").innerHTML='<div class="finals-heading"><h2>'+esc(state.currentSeason)+' 赛季荣誉</h2>'+
      action("podium","领奖台海报",d.podium.every(Boolean))+'</div><div class="podium-stage">'+podiumOrder.map(i=>{
        const t=d.podium[i];
        return '<div class="step-'+i+'">'+(i===0?trophy:"")+'<span>'+medals[i]+'</span><strong>'+
          esc(t||"待定")+'</strong><div class="plinth">'+(t?Cup.crest(t):"")+'</div></div>';
      }).join("")+'</div>'+teamPhotos(photos)+'<div class="honour-label"><h3>个人荣誉</h3>'+
      (editor&&d.complete?'<button id="setAwards" class="secondary">确认或修改奖项</button>':"")+'</div>'+
      '<div class="award-list">'+awardMarkup(d,portraits)+'</div>'+
      '<div class="honour-label"><h3>历届回顾</h3></div><div class="hall-archive">'+
      (getKnownSeasons().filter(y=>y<state.currentSeason).sort().reverse().map(y=>'<button data-archive="'+esc(y)+'">'+esc(y)+' 赛季'+Cup.icon("arrow")+'</button>').join("")||'<p>暂无更早赛季。</p>')+'</div>';
    const gallery=$("panel-honours").querySelector(".team-photos");
    if (gallery) gallery.onclick=e=>{
      const b=e.target.closest("button");
      if (!b || state.seasonLoading) return;
      if (b.dataset.medal!==undefined) selectPhoto(Number(b.dataset.medal));
      if (b.dataset.shot!==undefined) enlarge(photos,Number(b.dataset.shot));
    };
    $("panel-honours").querySelectorAll("[data-portrait]").forEach(b=>{
      b.onclick=()=>{if (!state.seasonLoading) enlarge(portraits,Number(b.dataset.portrait),true);};
    });
    if($("setAwards")) $("setAwards").onclick=editAwards;
  }
  function editAwards(){
    if(!mustAdmin()||state.isMediaOnly||state.seasonLoading||state.cloudSaving) return;
    const season=state.currentSeason,d=honoursData(MatchCentre.games());
    if(!d.complete) return;
    const chosen=d.star[0];
    Cup.open("确认个人荣誉",'<form id="awardForm" class="match-form"><p>只公布确认的奖项。并列金靴可以多选，取消选择可撤下。请仅填写公开显示名。</p>'+
      '<fieldset><legend>金靴奖 · 射手榜首位</legend>'+
      (d.candidates.map((r,i)=>'<label class="award-choice"><input name="leader" type="checkbox" value="'+i+'"'+(d.boot.includes(r)?" checked":"")+'>'+
        esc(r.player)+' · '+esc(r.team)+' · '+r.goals+' 球</label>').join("")||"暂无进球记录")+'</fieldset>'+
      '<label>最佳球员 · 学院<select id="awardTeam"><option value="">暂不公布</option>'+
      d.teams.map(t=>'<option'+(chosen?.team===t?" selected":"")+'>'+esc(t)+'</option>').join("")+'</select></label>'+
      '<label>球员姓名<input type="text" id="awardPlayer" list="awardOptions" maxlength="60" value="'+esc(chosen?.player||"")+'"></label>'+
      '<datalist id="awardOptions"></datalist><div class="dialog-actions"><button type="button" class="secondary" data-close>取消</button><button>保存个人荣誉</button></div></form>');
    function names() {
      const team=$("awardTeam").value;
      $("awardPlayer").disabled=!team;
      $("awardPlayer").required=!!team;
      $("awardOptions").replaceChildren(...PlayerPool.getByTeam(state,team).map(p=>new Option("",PlayerPool.displayName(state,p))));
    }
    $("awardTeam").onchange=()=>{$("awardPlayer").value="";names();};
    names();
    $("awardForm").onsubmit=async e=>{
      e.preventDefault();
      if(season!==state.currentSeason||!mustAdmin()||state.isMediaOnly||state.cloudSaving||state.seasonLoading) return;
      const team=$("awardTeam").value,player=normalizePlayerName($("awardPlayer").value);
      if(team&&(!d.teams.includes(team)||!player||player.length>60)) return $("dialogStatus").textContent="请核对球员和学院。";
      const boot=[...e.currentTarget.querySelectorAll("[name=leader]:checked")].map(b=>Number(b.value));
      if(!confirm("确认将所选荣誉展示在本赛季公开页面？未选择的奖项将暂不公布。")) return;
      state.cardRules.awards={podium:d.podium,leaders:d.candidates,boot,mvp:team?{team,player}:null};
      const ok=await persistChanges("未能保存奖项");
      $("cupDialog").close();
      if(ok) Cup.message("个人荣誉已更新。");
    };
  }
  return {bracket,connect,model,hero,honours,honoursData};
})();
