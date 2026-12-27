// View helpers operate on the selected season. The only persistent visitor setting is a team name.
const Cup = (() => {
  const $ = id => document.getElementById(id);
  const esc = DomUtils.escapeHtml;
  const teams = () => [...state.groupATeams,...state.groupBTeams];
  const marks = new Map(Object.entries({
    "机自":"JZ","中欧":"ZO","材料":"CL","悉商":"XS","计算机":"JS","力工":"LG","延长":"YC",
    "国交":"GJ","理学院":"LX","文法体":"WF","通济":"TJ","钱院":"QY","管外生":"GS","未来技术":"WL"
  }));
  const colors = ["#0047ae","#bb121b","#5931bd","#09733c","#c54600","#4e6681","#6a0a25",
    "#0045a2","#5128a0","#00786e","#012e70","#935d00","#0168af","#305679"];
  function crest(team) {
    const text = marks.get(team) || Array.from(team).slice(0,2).join("").toUpperCase();
    const i = [...marks.keys()].indexOf(team);
    const color = colors[i < 0 ? Array.from(team).reduce((n,c)=>(n*31+c.codePointAt(0))%colors.length,0) : i];
    return '<i class="crest" style="--kit:'+color+'" data-mark="'+esc(text)+'" aria-hidden="true"></i>';
  }
  const icons = {
    share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5 15.4 6.5M8.6 13.5l6.8 4"/>',
    arrow:'<path d="m9 5 7 7-7 7"/>', close:'<path d="m5 5 14 14M19 5 5 19"/>',
    download:'<path d="M12 2v13m-6-6 6 6 6-6M3 14v7h18v-7"/>',
    link:'<path d="m8 16 8-8m-6-1 3-3a5 5 0 0 1 7 7l-3 3m-3 3-3 3a5 5 0 0 1-7-7l3-3"/>'
  };
  function icon(key) {
    return '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+icons[key]+'</svg>';
  }
  function message(text) {
    clearTimeout(message.timer);
    $("cupNotice").textContent = text;
    $("cupNotice").hidden = false;
    message.timer = setTimeout(()=>{ $("cupNotice").hidden=true; },3200);
  }
  const dialog = ()=>$("cupDialog");
  function open(title, html) {
    const box=dialog();
    delete box.dataset.gameId;
    delete box.dataset.profile;
    delete box.dataset.profileContent;
    box.innerHTML='<header><h2 id="dialogTitle">'+esc(title)+'</h2><button type="button" data-close aria-label="关闭">'+icon("close")+'</button></header>'+html+
      '<div id="dialogStatus" role="status"></div>';
    if (!box.open) box.showModal();
    box.scrollTop=0;
  }
  function favorite() {
    try {
      const name=localStorage.getItem("sufa:team");
      return teams().includes(name) ? name : "";
    } catch { return ""; }
  }
  function choose() {
    const fav = favorite();
    open("我的学院", teams().length ?
      '<p>选择后，首页将优先显示该队的比赛。仅保存在这台设备上。</p><div class="pick-teams">'+
      teams().map(t=>'<button class="secondary" data-follow="'+esc(t)+'" aria-pressed="'+(fav===t)+'">'+crest(t)+esc(t)+'</button>').join("")+'</div>'+
      (fav ? '<button class="secondary" data-follow="">取消关注</button>' : "") :
      '<p>本届分组尚未公布，公布后可以选择学院。</p>');
  }
  function details(m) {
    const side=t=>'<div>'+(teams().includes(t)?crest(t):"")+'<strong>'+esc(t)+'</strong></div>';
    const position=[MatchCentre.day(m.date), m.time,m.venue].filter(Boolean).map(esc).join(" · ");
    const result=m.played ? m.score.join(" : ") : m.live?.score.join(" : ") || "VS";
    open(m.label,'<p class="kickoff">'+position+'</p><section class="versus">'+side(m.home)+
      '<div><b>'+result+'</b><small>'+(m.played?"完场":m.live?.phase||"待赛")+'</small>'+
      (m.played && ScheduleUtils.validScore(m.penalty) ? '<strong>点球 '+m.penalty.join(" : ")+'</strong>' : "")+'</div>'+side(m.away)+'</section>'+
      Matchday.details(m)+Spectator.report(m)+'<div class="dialog-actions"><button class="secondary" data-share="'+esc(m.id)+'">'+icon("link")+'分享链接</button>'+
      '<button data-poster="'+esc(m.id)+'">'+icon("download")+'导出海报</button></div>');
    dialog().dataset.gameId=m.id;
    dialog().dataset.season=state.currentSeason;
    dialog().dataset.content=JSON.stringify(m);
    Matchday.bindCopy(m);
  }
  function gameLink(id) {
    const url=new URL(location.pathname,location.origin==="null"?location.href:location.origin);
    url.searchParams.set("season",state.currentSeason);
    url.searchParams.set("match",id);
    return url.href;
  }
  async function share(m) {
    if (location.protocol==="file:" || state.mode==="local") return message("演练页面不生成分享链接。");
    const link=gameLink(m.id);
    try {
      await navigator.clipboard.writeText(link);
      if (dialog().open) $("dialogStatus").textContent="本场比赛链接已复制。";
      else message("本场比赛链接已复制。");
    } catch {
      if (!dialog().open) details(m);
      $("dialogStatus").innerHTML='<label>长按或选中复制比赛链接<input readonly value="'+esc(link)+'"></label>';
      $("dialogStatus").querySelector("input").select();
    }
  }
  function champion(list,round) {
    const m=list.find(x=>x.round===round && x.played);
    return m && m[getMatchWinner(m).winner];
  }
  function renderHero(list,phase) {
    const winner=champion(list,"Final");
    const final=list.find(m=>m.round==="Final");
    const previous=getKnownSeasons().filter(y=>y<state.currentSeason).sort().at(-1);
    const empty=!teams().length;
    const hero=$("headline");
    document.body.classList.toggle("champions",!!winner);
    document.body.classList.toggle("waiting",empty);
    hero.textContent=winner ? winner+"夺冠" : empty ? "等待分组" : phase;
    hero.classList.toggle("long-title",hero.textContent.length>5);
    $("billboard").innerHTML=winner ?
      '<div class="final-score">'+esc(final.home)+' <b>'+final.score.join(" : ")+'</b> '+esc(final.away)+'</div>'+
      (ScheduleUtils.validScore(final.penalty) ? '<div class="shootout">点球　'+final.penalty.join(" : ")+'</div>' : "")+
      '<div class="hero-actions"><span>'+(final.date?esc(formatDate(final.date))+" · ":"")+'决赛</span>'+
      '<button data-game="'+esc(final.id)+'">比赛详情'+icon("arrow")+'</button><button data-share="'+esc(final.id)+'" aria-label="分享决赛">'+icon("share")+'</button></div>' :
      '<p>上海大学八人制足球赛</p><div class="hero-actions">'+
      (empty ? (previous?'<button data-archive="'+previous+'">上届回顾'+icon("arrow")+'</button>':"")+'<button data-format>赛制说明</button>' :
      '<button data-list>查看赛程'+icon("arrow")+'</button><button data-format>赛制说明</button>')+'</div>';
    $("preseason").hidden=!empty;
    $("preseason").innerHTML=empty?'<h2>参赛指南</h2><p>分组和首轮赛程将在抽签确认后公布。</p><ol><li>分组抽签</li><li>小组单循环</li><li>交叉八强</li><li>半决赛</li><li>决赛及季军赛</li></ol>':"";
    if(winner) $("featured").hidden=true;
  }
  function teamInfo(t,list) {
    const group=state.groupATeams.includes(t)?"A":"B";
    const rows=teamStats(group), i=rows.findIndex(row=>row.team===t), row=rows[i];
    const my=list.filter(m=>m.home===t || m.away===t);
    const next=my.find(m=>m.live) || my.find(m=>!m.played) || my.at(-1);
    const lead=row.played && !row.pendingTie ? group+" 组第 "+(i+1)+" · "+row.points+" 分" : group+" 组 · 排名待定";
    const ko=my.filter(m=>m.group==="KO");
    const decider=ko.find(m=>["Final","Third"].includes(m.round));
    const quarter=ko.find(m=>m.round==="QF");
    const semi=ko.find(m=>m.round==="SF");
    const won=m=>m.played && m[getMatchWinner(m).winner]===t;
    let progress="";
    if (decider?.played) progress=decider.round==="Final"?(won(decider)?"冠军":"亚军"):(won(decider)?"季军":"第四名");
    else if (decider) progress=decider.round==="Final"?"晋级决赛":"进入季军赛";
    else if (semi) progress="晋级四强";
    else if (quarter) progress=quarter.played&&!won(quarter)?"止步八强":"晋级八强";
    else if (isGroupComplete(group)) progress=row.pendingTie?"同分待确认":i<4?"小组出线":"止步小组赛";
    return {group,lead,progress,my,next};
  }
  function renderPersonal(list) {
    const t=favorite();
    const box=$("personal");
    $("myTeam").classList.toggle("followed",!!t);
    box.hidden=!t;
    if(!t) { box.replaceChildren(); return; }
    const {lead,progress,next}=teamInfo(t,list);
    const {scorers,cards}=SeasonStats.totals(state,list);
    const goals=scorers.filter(s=>s.team===t&&s.goals>0);
    const leaders=goals.filter(s=>s.goals===goals[0].goals);
    const bans=state.currentSeason==="2026"?[]:cards.filter(c=>c.team===t&&(pendingReds(c)||c.suspended));
    const details=[
      progress?'<b>'+progress+'</b>':"",
      leaders.length?'队内射手首位：'+leaders.map(s=>esc(s.player)).join("、")+'（'+leaders[0].goals+' 球）':"",
      bans.length?'<span class="ban-note">停赛提醒：'+bans.map(c=>esc(c.player)+(pendingReds(c)?"（红牌 "+pendingReds(c)+" 场）":"（累计黄牌）")).join("、")+'</span>':""
    ].filter(Boolean);
    box.innerHTML='<strong>'+crest(t)+esc(t)+'</strong><span>'+lead+'</span>'+
      (next ? '<button class="mine-next" data-game="'+esc(next.id)+'"><span>'+(next.played?'上场':next.live?'进行中':'下场')+' · '+
      [MatchCentre.day(next.date),next.time,next.venue].filter(Boolean).map(esc).join(" ")+'</span><span>'+esc(next.home)+' '+(next.played?next.score.join(":"):next.live?.score.join(":")||"vs")+' '+esc(next.away)+'</span></button>':"")+
      '<button class="secondary" data-squad="'+esc(t)+'">本队赛程'+icon("arrow")+'</button>'+
      (details.length?'<div class="my-team-notes">'+details.map(d=>'<span>'+d+'</span>').join("")+'</div>':"");
  }
  let scores = new Map(), displayedSeason;
  function changes(list) {
    const box=dialog();
    if(box.open && box.dataset.gameId) {
      const m=list.find(x=>x.id===box.dataset.gameId);
      if (!m || box.dataset.season!==state.currentSeason) box.close();
      else if (box.dataset.content!==JSON.stringify(m)) {
        const top=box.scrollTop;
        const index=[...box.querySelectorAll("button")].indexOf(document.activeElement);
        details(m);
        box.querySelectorAll("button")[index]?.focus({preventScroll:true});
        box.scrollTop=top;
      }
    }
    if (displayedSeason!==state.currentSeason || state.seasonLoading) scores.clear();
    displayedSeason=state.currentSeason;
    const updated=new Map();
    for (const m of list) {
      const prev=scores.get(m.id);
      updated.set(m.id,m);
      if (!prev || !m.live || prev.home!==m.home || prev.away!==m.away || prev.played) continue;
      const diffs=m.live.score.map((v,i)=>v-(prev.live?.score[i]||0));
      if (!diffs.includes(1)||!diffs.includes(0)) continue;
      const team=diffs[0]?m.home:m.away;
      document.querySelectorAll("[data-game]").forEach(b=>{
        if(b.dataset.game===m.id) b.querySelector(".result")?.classList.add("goal-flash");
      });
      if(box.open && box.dataset.gameId===m.id) box.querySelector(".versus b")?.classList.add("goal-flash");
      if(m.round==="Final") $("finalStage")?.querySelector(".result")?.classList.add("goal-flash");
      if (!state.canEdit) message(team+" 进球！ "+m.home+" "+m.live.score.join(" : ")+" "+m.away);
    }
    scores=updated;
  }
  function render(list,phase) {
    renderHero(list,phase);
    Finals.hero(list);
    renderPersonal(list);
    Finals.honours(list);
    changes(list);
  }
  function bind() {
    $("myTeam").onclick=choose;
    document.addEventListener("click",async e=>{
      const button=e.target.closest("button");
      if(!button || state.seasonLoading) return;
      const d=button.dataset;
      if ("close" in d) return dialog().close();
      if (d.record) return MatchLog.open(d.record);
      if ("format" in d) return open("赛制说明","<p>分为 A、B 两组，组内单循环，各组前四名交叉进行淘汰赛。半决赛胜者争夺冠军，负者争夺季军。</p><p>"+esc($("rulesCopy").textContent)+"</p>");
      if ("follow" in d) {
        const fromDialog=dialog().open;
        try { localStorage.setItem("sufa:team",d.follow); }
        catch {
          const warning="浏览器未允许保存，暂时无法关注。";
          if (fromDialog) $("dialogStatus").textContent=warning;
          else message(warning);
          return;
        }
        if (fromDialog) dialog().close();
        const games=MatchCentre.games();
        renderPersonal(games);
        Spectator.club($("teamFilter").value,games);
        if (!fromDialog) {
          message(d.follow?"已关注"+d.follow:"已取消关注");
          $("teamCentre").querySelector("[data-follow]")?.focus({preventScroll:true});
        } else if (d.follow) $("personal").scrollIntoView({block:"nearest"});
      }
      if ("archive" in d) {
        await switchSeason(d.archive);
        MatchCentre.select("standings");
        window.scrollTo(0,0);
      }
      if ("squad" in d || "list" in d) {
        if (dialog().open) dialog().close();
        MatchCentre.showTeam(d.squad || "");
      }
      if ("daily" in d) {
        const games=MatchCentre.games().filter(m=>m.date===d.daily);
        if (games.length) await Posters.daily(games,button);
      }
      if ("game" in d || "share" in d || "poster" in d) {
        const match=MatchCentre.games().find(m=>m.id===(d.game || d.share || d.poster));
        if(!match) return;
        if (d.game) details(match);
        if (d.share) share(match);
        if (d.poster) await Posters.match(match,button);
      }
    });
    const matchId=new URL(location.href).searchParams.get("match");
    const match=matchId && MatchCentre.games().find(m=>m.id===matchId);
    if(match) details(match);
    dialog().addEventListener("close",()=>{
      const url=new URL(location.href);
      if(url.searchParams.has("match") && url.protocol!=="file:") {
        url.searchParams.delete("match");
        history.replaceState(null,"",url);
      }
    });
  }
  return {render,bind,crest,icon,message,open,champion,teamInfo,favorite};
})();
