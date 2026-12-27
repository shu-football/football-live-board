// Visitor views. Read only public games and the existing season leaderboards.
const Spectator = (() => {
  const $=id=>document.getElementById(id);
  const esc=DomUtils.escapeHtml;
  const teams=()=>[...state.groupATeams,...state.groupBTeams];
  const review=JSON.parse($("seasonReview").textContent || "null");
  const records=new Map(review?.games.map(m=>[m.id,m]));
  const key=id=>id.replace(/^2026-/,"");
  const same=(a,b)=>JSON.stringify(a||null)===JSON.stringify(b||null);

  // Only used for an uncached read-only visit, never for a rehearsal or a cloud save.
  function fallback() {
    if (!review || state.mode!=="offline" || state.currentSeason!==review.season) return false;
    const completed=m=>{
      const g=records.get(m.id);
      return {...m,date:g.date,score:[...g.score],...(g.penalty?{penalty:[...g.penalty]}:{})};
    };
    state.matches=CONFIG.matches.map(completed);
    state.knockoutMatches=CONFIG.knockoutMatches.map(completed);
    state.scorers=[];
    state.cards=[];
    return true;
  }
  // Old knockout rows had no match date. Replace ONLY the original schedule
  // fallback, never a changed fixture, score, or admin-confirmed date.
  function reviewed(m) {
    if (!review || state.currentSeason!==review.season || state.mode==="local" || !m.played) return m;
    const id=key(m.id), g=records.get(id);
    if (!g || g.home!==m.home || g.away!==m.away ||
        !same(g.score,m.score) || !same(g.penalty,m.penalty)) return m;
    const planned=m.group==="KO" && CONFIG.knockoutMatches.find(r=>r.id===id)?.date;
    if (m.date!==g.date && (!planned || (m.date && planned!==m.date) ||
        state.cardRules.knockoutDates?.[m.id] || m.changes.length)) return m;
    return {...m,date:g.date,review:g.report || null};
  }

  function podiumPhotos(places) {
    if (!review?.podium || state.currentSeason!==review.season || state.mode==="local" ||
        !same(places,review.podium.map(row=>row.team))) return [];
    return review.podium;
  }
  function personalAwards(places) {
    return podiumPhotos(places).length ? review.personal : null;
  }

  function report(m) {
    if (m.review===undefined || m.events.length) return MatchLog.timeline(m);
    if (!m.review) return '<p class="report-missing">未收录本场赛后公告，保留正式赛果。</p>';
    const {forfeit,counts}=m.review;
    const rows=["进球","乌龙球","黄牌","红牌"].map((label,i)=>{
      const a=counts[0][i], b=counts[1][i];
      if (i===1 && !a && !b) return "";
      const bar=n=>'<span class="track"><i style="width:'+(n?100*n/(a+b):0)+'%"></i></span>';
      return '<div class="split-stat stat-'+i+'"><b>'+a+'</b>'+bar(a)+'<span>'+label+'</span>'+bar(b)+'<b>'+b+'</b></div>';
    }).join("");
    const own=counts.some(s=>s[1]);
    return '<section class="match-report"><h3>赛后公告</h3>'+
      (forfeit?'<p>'+esc(forfeit)+'弃赛，判对方 3 : 0 获胜，不计个人进球。</p>':
      rows+(own?'<small>乌龙球记在本方名下，比分计入对方。</small>':""))+'</section>';
  }

  let reportMode="", season="";
  function reports(games) {
    const box=$("reportFilter");
    const known=games.filter(m=>m.review!==undefined);
    const covered=known.filter(m=>m.review).length;
    box.hidden=!known.length;
    if (box.hidden) { reportMode=""; box.replaceChildren(); return; }
    const buttons=[["","全部"],["yes","有公告 "+covered],["no","未收录 "+(known.length-covered)]];
    box.innerHTML='<span>赛后公告</span>'+buttons.map(([value,label])=>
      '<button data-reports="'+value+'" aria-pressed="'+(reportMode===value)+'">'+label+'</button>').join("");
  }
  function includes(m) {
    return !reportMode || (reportMode==="yes"?!!m.review:m.review===null);
  }
  function reportTag(m) {
    if (m.review===undefined) return "";
    return m.review?'<span class="report-tag">'+(m.review.forfeit?"判胜":"公告")+'</span>':'<span class="no-report">未收录</span>';
  }

  const result=(m,t)=>{
    const [a,b]=m.home===t?m.score:[m.score[1],m.score[0]];
    return a>b?"胜":a===b?"平":"负";
  };
  function club(t,games) {
    const box=$("teamCentre");
    box.hidden=!t;
    if (!t) {box.replaceChildren();return;}
    const {group,lead,progress,my,next}=Cup.teamInfo(t,games);
    const done=my.filter(m=>m.played);
    const goals=[0,0], form=[];
    for (const m of done) {
      const side=m.home===t?0:1;
      goals[0]+=m.score[side];
      goals[1]+=m.score[1-side];
      form.push(result(m,t));
    }
    const badge=progress || (my.some(m=>m.live)?"比赛中":group+" 组");
    const stats=["胜","平","负"].map(label=>[form.filter(r=>r===label).length,label]);
    stats.push([goals[0],"进球"],[goals[1],"失球"]);
    const following=Cup.favorite()===t;
    const linkGame=next?'<button class="club-next" data-game="'+esc(next.id)+'"><span>'+
      (next.played?"最近一战":next.live?"进行中":"下一场")+'</span><b>'+
      esc(next.home)+' '+(next.played?next.score.join(" : "):next.live?.score.join(" : ")||"VS")+' '+esc(next.away)+
      (next.played&&ScheduleUtils.validScore(next.penalty)?'<span class="club-pk">点球 '+next.penalty.join(" : ")+'</span>':"")+
      '</b><small>'+[MatchCentre.day(next.date),next.time,next.venue].filter(Boolean).map(esc).join(" · ")+'</small>'+Cup.icon("arrow")+'</button>':"";
    box.innerHTML='<div class="club-band"><div class="club-id">'+Cup.crest(t)+'<div><h3>'+esc(t)+
      ' <em>'+esc(badge)+'</em></h3><small>'+esc(state.currentSeason)+' 学院杯 <span>'+esc(lead)+'</span></small></div></div>'+
      '<div class="club-tools"><button data-follow="'+esc(following?"":t)+'" aria-pressed="'+following+'">'+
      (following?"★ 已关注":"☆ 关注")+'</button><button data-team-link>'+Cup.icon("link")+'分享球队</button></div>'+
      '<div class="club-stats">'+stats.map(([n,k])=>'<span><b>'+n+'</b>'+k+'</span>').join("")+'</div>'+
      '<div class="club-tip">全季已赛 '+done.length+' 场'+(done.some(m=>ScheduleUtils.validScore(m.penalty))?' · 胜平负和进球不含点球大战':'')+'</div></div>'+
      linkGame+'<div class="club-links"><button data-league="scorers">队内射手'+Cup.icon("arrow")+'</button>'+
      '<button data-league="cards">本队红黄牌'+Cup.icon("arrow")+'</button></div>';
  }
  function shareURL(t) {
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set("season",state.currentSeason);
    url.searchParams.set("team",t);
    return url.href;
  }
  async function share(t) {
    if (!t || state.mode==="local" || location.protocol==="file:") return Cup.message("演练页面不生成分享链接。");
    const link=shareURL(t);
    try {
      await navigator.clipboard.writeText(link);
      Cup.message(t+"的赛程链接已复制");
    } catch {
      if (shareURL(t)!==link || $("cupDialog").open || $("teamFilter").value!==t) return;
      Cup.open("分享球队",'<p>'+esc(t)+' · '+state.currentSeason+' 学院杯</p>'+
        '<label>长按或选中复制本队链接<input class="club-copy" value="'+esc(link)+'" readonly></label>');
      $("cupDialog").querySelector("input").select();
    }
  }
  function route() {
    const team=new URL(location.href).searchParams.get("team");
    if (!team || $("cupDialog").open) return;
    if (teams().includes(team)) MatchCentre.showTeam(team);
    else if (state.mode!=="offline") {
      syncLink("standings");
      Cup.message("本赛季暂无这支球队，请核对链接。");
    }
  }
  // The address bar of a shared team must not point to a stale team after
  // switching seasons, changing filters, or opening another section.
  function syncLink(tab) {
    if (location.protocol==="file:" || state.mode==="local" || state.seasonLoading) return;
    const url=new URL(location.href);
    const team=tab==="fixtures"?$("teamFilter").value:"";
    if (url.searchParams.get("team")===(team||null)) return;
    if (team) {
      url.searchParams.set("season",state.currentSeason);
      url.searchParams.set("team",team);
    } else url.searchParams.delete("team");
    history.replaceState(history.state,"",url);
  }

  const boards=["scorers","cards"];
  const normalize=s=>s.normalize("NFKC").replace(/\s+/g,"").toLowerCase();
  function controls(id) {
    const table=$(id+"Table");
    const bar=document.createElement("div");
    bar.className="rank-search";
    const label=id==="scorers"?"射手榜":"红黄牌榜";
    bar.innerHTML='<label><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>'+
      '<input type="search" autocomplete="off" placeholder="搜球员或球队" aria-label="搜索'+label+'"></label>'+
      '<select aria-label="'+label+'球队"></select><button class="secondary">重置</button>'+
      '<div role="status"></div>';
    table.before(bar);
    bar.querySelector("input").oninput=bar.querySelector("select").onchange=()=>filterRanks(id);
    bar.querySelector("button").onclick=()=>{
      bar.querySelector("input").value=bar.querySelector("select").value="";
      filterRanks(id);
      bar.querySelector("input").focus();
    };
    bar.querySelector("select").add(new Option("全部球队",""));
    return bar;
  }
  function filterRanks(id) {
    const table=$(id+"Table");
    const bar=$("panel-"+id).querySelector(".rank-search") || controls(id);
    const input=bar.querySelector("input"), select=bar.querySelector("select");
    const rows=table.tBodies[0].rows, list=teams();
    const names=JSON.stringify(list);
    if (bar.dataset.teams!==names || bar.dataset.year!==state.currentSeason) {
      const changed=bar.dataset.year!==state.currentSeason;
      const previous=select.value;
      select.replaceChildren(new Option("全部球队",""),...list.map(t=>new Option(t,t)));
      if (changed) input.value="";
      else if (list.includes(previous)) select.value=previous;
      bar.dataset.year=state.currentSeason;
      bar.dataset.teams=names;
    }
    const q=normalize(input.value), t=select.value;
    let count=0;
    for (const row of rows) {
      const player=row.cells[1].textContent, team=row.cells[2].textContent;
      row.hidden=!!((t && team!==t) || (q && !normalize(player).includes(q) && !normalize(team).includes(q)));
      if (!row.hidden) count++;
    }
    const filtered=!!(t || q), btn=$("panel-"+id).querySelector('[id^="export"]');
    bar.querySelector("button").disabled=!filtered;
    bar.querySelector("[role=status]").textContent=!rows.length?
      (state.mode==="offline"?"暂无本机榜单，联网后可查看。":"本赛季还没有上榜记录。"):
      !count?"未找到匹配记录，试试其他名字或球队。":filtered?"找到 "+count+" 人 · 保留全赛季名次":"共 "+count+" 人 · 点击姓名查看记录";
    table.hidden=!count;
    btn.disabled=!rows.length;
    btn.textContent=filtered?"导出全榜":"导出图片";
  }
  function playerButton(row) {
    return '<button type="button" class="rank-name" data-profile="'+esc(row.player)+'" data-club="'+esc(row.team)+'">'+esc(row.player)+'</button>';
  }
  function profile(team,player) {
    const games=MatchCentre.games(), data=SeasonStats.totals(state,games);
    const isRow=r=>r.team===team && r.player===player;
    const scorer=data.scorers.find(isRow), card=data.cards.find(isRow);
    if (!scorer && !card) { $("cupDialog").close();return; }
    const labels={goal:"进球",yellow:"黄牌",red:"红牌",mvp:"本场最佳"};
    const history=games.filter(m=>m.played||m.live).map(m=>{
      const events=m.events.filter(e=>m[e.side]===team && e.player.trim().replace(/\s+/g," ")===player);
      if (!events.length) return "";
      return '<button data-game="'+esc(m.id)+'"><small>'+esc(MatchCentre.day(m.date))+' · '+esc(m.label)+'</small><b>'+
        esc(m.home)+' '+(m.played?m.score:m.live.score).join(" : ")+' '+esc(m.away)+'</b><span>'+
        events.map(e=>(e.type==="mvp"?"":e.minute+"′ ")+labels[e.type]).join(" · ")+'</span></button>';
    }).filter(Boolean);
    const html='<div class="player-line">'+Cup.crest(team)+'<strong>'+esc(player)+'</strong><span>'+esc(team)+'</span></div>'+
      '<div class="player-totals">'+[["进球",scorer?.goals],["黄牌",card?.yellow],["红牌",card?.red]].map(([label,n])=>
      '<span>'+label+'<b>'+(n??"—")+'</b></span>').join("")+'</div>'+
      '<small>按当前榜单统计，— 表示未上该榜。</small>'+
      (history.length?'<div class="player-games"><h3>已记录场次</h3>'+history.join("")+'</div>':
      '<p class="hint">暂无关联到本人的单场记录，榜单总数不分摊到具体比赛。</p>')+
      (teams().includes(team)?'<button data-squad="'+esc(team)+'">查看'+esc(team)+'赛程</button>':"");
    const dialog=$("cupDialog");
    if (dialog.open && dialog.dataset.profileContent===html) return;
    const scroll=dialog.open?dialog.scrollTop:0;
    Cup.open(state.currentSeason+" · 球员记录",html);
    dialog.dataset.profile=JSON.stringify([team,player]);
    dialog.dataset.profileContent=html;
    dialog.scrollTop=scroll;
  }

  function reset() {reportMode="";}
  function seasonChange() {
    if (season===state.currentSeason) return;
    const dialog=$("cupDialog");
    if (dialog.open && dialog.dataset.profile) dialog.close();
    season=state.currentSeason;
    reset();
  }
  function refreshProfile() {
    const dialog=$("cupDialog");
    if (dialog.open && dialog.dataset.profile) profile(...JSON.parse(dialog.dataset.profile));
  }
  function bind() {
    document.addEventListener("click",event=>{
      const b=event.target.closest("button");
      if (!b || state.seasonLoading) return;
      const d=b.dataset;
      if ("teamLink" in d) return share($("teamFilter").value);
      if ("reports" in d) {
        reportMode=d.reports;
        MatchCentre.filter();
        $("reportFilter").querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      }
      if ("profile" in d) profile(d.club,d.profile);
      if (boards.includes(d.league)) {
        const bar=$("panel-"+d.league).querySelector(".rank-search");
        bar.querySelector("input").value="";
        bar.querySelector("select").value=$("teamFilter").value;
        filterRanks(d.league);
        MatchCentre.select(d.league,true);
      }
    });
    route();
  }
  return {fallback,reviewed,podiumPhotos,personalAwards,report,reports,reportTag,includes,club,filterRanks,playerButton,
    bind,seasonChange,refreshProfile,syncLink,reset};
})();
