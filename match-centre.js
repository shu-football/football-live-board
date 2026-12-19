// Public view: derive every score and fixture from the selected season, never a second store.
const MatchCentre = (() => {
  const el = id => document.getElementById(id);
  const esc = DomUtils.escapeHtml;
  let activeDate = "", lastSeason = "";
  const roundNames = { QF: "八强赛", SF: "半决赛", Third: "季军赛", Final: "决赛" };

  function games() {
    const seeds = qualifiedSeeds();
    const groups = state.matches.map(m => ({
      ...m, played: ScheduleUtils.validScore(m.score), label: m.group + "组 · 第" + m.round + "轮"
    }));
    const knockout = state.knockoutMatches.map(m => {
      const sides = getKnockoutMatchTeams(m.id, seeds);
      return { ...m, group: "KO", label: roundNames[m.round] || "淘汰赛",
        home: sides.home || knockoutSource(m, "home"), away: sides.away || knockoutSource(m, "away"),
        played: !!(sides.home && sides.away && getMatchWinner(m)) };
    });
    return groups.concat(knockout).sort((a,b) => (a.date || "z").localeCompare(b.date || "z"));
  }

  function day(date) {
    if (!date) return "日期待定";
    const d = new Date(date + "T12:00:00");
    return (d.getMonth()+1) + "月" + d.getDate() + "日　周" + "日一二三四五六"[d.getDay()];
  }

  function score(m) {
    if (!m.played) return '<b class="vs">VS</b>';
    return '<b class="result">' + m.score.join(" : ") +
      (ScheduleUtils.validScore(m.penalty) ? '<small>点球 ' + m.penalty.join(" : ") + '</small>' : '') + '</b>';
  }
  function pair(m) {
    return '<div class="pair"><span>' + esc(m.home) + '</span>' + score(m) + '<span>' + esc(m.away) + '</span></div>';
  }

  function featured(step = 0) {
    const list = games().filter(m => m.date);
    const dates = [...new Set(list.map(m => m.date))];
    el("featured").hidden = !dates.length;
    if (!dates.length) return;
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone:"Asia/Shanghai" }).format(new Date());
    if (!dates.includes(activeDate)) activeDate = dates.find(d => d >= today) || list.filter(m=>m.played).at(-1)?.date || dates[0];
    const i = Math.max(0, Math.min(dates.length - 1, dates.indexOf(activeDate) + step));
    activeDate = dates[i];
    const rows = list.filter(m => m.date === activeDate);
    el("previousDay").disabled = i === 0;
    el("nextDay").disabled = i === dates.length - 1;
    el("featuredTitle").textContent = activeDate === today ? "今日比赛" : rows.every(m=>m.played) ? "比赛结果" : "比赛日";
    el("featuredDate").textContent = day(activeDate);
    el("featuredGames").innerHTML = rows.map(m=>'<article><small>' + esc(m.label) +
      (m.played ? '　完场' : '　待赛') + '</small>' + pair(m) + '</article>').join("");
    el("featuredGames").scrollLeft = 0;
  }

  function filter() {
    const team = el("teamFilter").value, stage = el("stageFilter").value, status = el("statusFilter").value;
    const list = games().filter(m => (!team || m.home === team || m.away === team) &&
      (!stage || stage === m.group) && (!status || (status === "played") === m.played));
    el("fixtureCount").textContent = list.length + " 场";
    let prev;
    el("fixtures").innerHTML = list.map(m => {
      const date = m.date || "";
      const heading = date !== prev ? '<h3>' + day(date) + '</h3>' : '';
      prev = date;
      return heading + '<article class="fixture"><small>' + esc(m.label) + '</small>' + pair(m) +
        '<small>' + (m.played ? "完场" : date ? "待赛" : "待定") + '</small></article>';
    }).join("") || '<div class="empty">暂无符合条件的比赛</div>';
  }

  function select(tab, scroll = false) {
    document.querySelectorAll(".tab-panel").forEach(panel => panel.classList.toggle("hidden",panel.id !== "panel-" + tab));
    document.querySelectorAll(".tab-btn").forEach(btn=>{
      btn.classList.toggle("active",btn.dataset.tab === tab);
      btn.setAttribute("aria-pressed",String(btn.dataset.tab === tab));
    });
    if (scroll) document.querySelector(".tab-bar").scrollIntoView({block:"start"});
    if (tab === "knockout") scheduleKnockoutArrowDraw();
    if (tab === "media") renderMatchMedia();
  }

  function ties() {
    const panel = el("tiePanel");
    panel.replaceChildren();
    for (const group of ["A","B"]) {
      if (!isGroupComplete(group)) continue;
      const rows = teamStats(group);
      const keys = new Set(rows.filter(r=>r.tieKey).map(r=>r.tieKey));
      for (const key of keys) {
        const tied = rows.filter(r=>r.tieKey===key);
        const names = tied.map(r=>r.team);
        const line = document.createElement("p");
        line.textContent = group + "组 · " + names.join("、") + (tied[0].pendingTie ?
          " 同分，待赛事组按公平竞赛或公开抽签确认排名。" : " 同分，排名已经赛事组确认。");
        panel.append(line);
        if (!state.canEdit || state.isMediaOnly || state.knockoutMatches.some(m=>m.score)) continue;
        const form = document.createElement("form");
        form.className = "form-row";
        const orders = names.map((_,i)=>{
          const select = document.createElement("select");
          const title = "第 " + (rows.indexOf(tied[0]) + i + 1) + " 名";
          select.setAttribute("aria-label",title);
          select.add(new Option(title,""));
          names.forEach(n=>select.add(new Option(n,n)));
          select.required = true;
          form.append(select);
          return select;
        });
        const button = document.createElement("button");
        button.textContent = "确认名次";
        form.append(button);
        form.onsubmit = async e=>{
          e.preventDefault();
          if (!mustAdmin() || !canChangeGroupResults()) return;
          const order = orders.map(s=>s.value);
          if (!names.every(n=>order.includes(n))) return alert("请为每支队伍选择不同的名次。");
          if (!confirm("已核对公平竞赛扣分或公开抽签结果，按此顺序确认？\n" + order.join(" → "))) return;
          (state.cardRules.tieDecisions ||= {})[key] = order;
          await persistChanges("名次保存失败");
        };
        panel.append(form);
      }
    }
  }

  function estimate() {
    const [a,b] = ["A","B"].map(g=>el("teamNamesInput"+g).value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean));
    const total = a.length * (a.length-1)/2 + b.length * (b.length-1)/2;
    el("scheduleEstimate").textContent = ScheduleUtils.validateGroups(a,b) ||
      (a.length+b.length) + " 队 · 小组 " + total + " 场 + 淘汰 8 场，共 " + (total+8) + " 场";
  }

  function render() {
    const changed = lastSeason !== state.currentSeason;
    if (changed) {
      activeDate = "";
      lastSeason = state.currentSeason;
      el("stageFilter").value = el("statusFilter").value = el("mediaDateFilter").value = "";
    }
    const teams = [...state.groupATeams,...state.groupBTeams];
    const keep = el("teamFilter").value;
    el("teamFilter").replaceChildren(new Option("全部球队",""),...teams.map(t=>new Option(t,t)));
    if (!changed && teams.includes(keep)) el("teamFilter").value = keep;
    el("heroYear").textContent = state.currentSeason;
    const list = games();
    const played = list.filter(m=>m.played).length;
    const ko = state.knockoutMatches.some(m=>m.score);
    const phase = !teams.length ? "待分组" : !played ? "待开赛" : played === list.length ? "已完赛" :
      ko || (isGroupComplete("A") && isGroupComplete("B")) ? "淘汰赛" : "小组赛";
    el("seasonMetrics").innerHTML = '<div><strong>'+teams.length+'</strong>参赛队伍</div><div><strong>'+
      played+' <small>/ '+list.length+'</small></strong>已赛场次</div><div><strong>'+phase+'</strong>赛事阶段</div>';
    for (const g of ["A","B"]) {
      const groupGames = list.filter(m=>m.group===g);
      el("groupInfo"+g).textContent = groupGames.length ? "已赛 " + groupGames.filter(m=>m.played).length + " / " + groupGames.length + " 场" : "";
    }
    el("rulesCopy").textContent = "胜 3 分，平 1 分，负 0 分。各组前四交叉晋级。" + (state.currentSeason==="2026"
      ? "本届沿用原排名：积分、净胜球、进球数。" : "同分依次比较相互比赛积分、净胜球、进球数，再看小组总净胜球、总进球数。仍相同则比较公平竞赛扣分，最后公开抽签。小组赛结束前排名仅供参考。");
    el("cardStatusTitle").textContent = state.currentSeason==="2026" ? "总计" : "停赛状态";
    filter();
    featured();
    ties();
  }

  function bind() {
    document.querySelectorAll(".tab-btn").forEach(btn=>btn.onclick = ()=>select(btn.dataset.tab));
    document.querySelectorAll("[data-jump]").forEach(btn=>btn.onclick = ()=>select(btn.dataset.jump,true));
    el("adminToggle").onclick = () => {
      const panel = el("operations");
      panel.hidden = !panel.hidden;
      el("adminToggle").setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) panel.scrollIntoView({block:"start"});
    };
    el("panel-standings").addEventListener("click", e=>{
      const btn = e.target.closest("[data-team]");
      if (!btn) return;
      el("stageFilter").value = el("statusFilter").value = "";
      el("teamFilter").value = btn.dataset.team;
      filter();
      select("fixtures", true);
    });
    ["teamFilter","stageFilter","statusFilter"].forEach(id=>el(id).onchange = filter);
    el("allMedia").onclick = ()=>{ el("mediaDateFilter").value = ""; renderMatchMedia(); };
    el("previousDay").onclick = ()=>featured(-1);
    el("nextDay").onclick = ()=>featured(1);
    ["A","B"].forEach(g=>el("teamNamesInput"+g).oninput=estimate);
    estimate();
  }
  return { render, bind, games, estimate };
})();
