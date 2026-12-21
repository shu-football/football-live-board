// 独立抽签页：同标签页暂存已揭晓的签位，结果不会自动发布。
(() => {
  const $ = (id) => document.getElementById(id);
  const input = $("drawTeamInput");
  const start = $("startDrawBtn");
  const reset = $("resetDrawBtn");
  const skip = $("skipAnimation");
  const status = $("drawStatus");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  skip.checked = reducedMotion.matches;
  let drawing = false;
  let result = null;

  function renderGroup(group, count) {
    const list = $("slots" + group);
    $("count" + group).textContent = count ? count + " 席" : "待抽签";
    list.replaceChildren();
    if (!count) {
      const placeholder = document.createElement("li");
      placeholder.className = "placeholder";
      placeholder.textContent = "等待参赛名单";
      list.append(placeholder);
      return;
    }
    for (let i = 1; i <= count; i++) {
      const item = document.createElement("li");
      const number = document.createElement("span");
      number.textContent = group + String(i).padStart(2, "0");
      const name = document.createElement("strong");
      name.textContent = "待揭晓";
      name.className = "draw-slot empty";
      item.append(number, name);
      list.append(item);
    }
  }

  function readTeams() {
    return input.value.split(/\r?\n/).map((team) => team.replace(/[\u200B\uFEFF]/g, "").trim()).filter(Boolean);
  }

  function prepare() {
    if (drawing) return;
    result = null;
    $("drawHeading").textContent = "小组签位";
    $("drawResultSection").hidden = true;
    $("manualCopy").hidden = true;
    $("copyStatus").textContent = "";
    const teams = readTeams();
    const { groupA, groupB } = ScheduleUtils.splitGroups(teams, false);
    const error = teams.length < 8 ? "还需录入 " + (8 - teams.length) + " 支球队。"
      : ScheduleUtils.validateCup(groupA, groupB);
    $("drawCount").textContent = String(teams.length).padStart(2, "0");
    renderGroup("A", error ? 0 : groupA.length);
    renderGroup("B", error ? 0 : groupB.length);
    start.disabled = !!error;
    start.textContent = "一键快抽";
    $("enterPhysical").disabled=$("enterCeremony").disabled=!!error;
    $("drawEstimate").textContent=error?"每组前四名晋级八强，队数为奇数时随机决定哪组多一队。":
      (teams.length%2?"签位预览 · 开始时随机决定多一队的小组。":"")+
      ScheduleUtils.sizeSummary(groupA.length,groupB.length).split(" · ").slice(0,2).join(" · ");
    reset.disabled = !input.value;
    status.classList.toggle("error", !!error && teams.length >= 8);
    status.textContent = teams.length ? error || "名单已就绪，请核对后开始。" : "";
    return error ? null : teams;
  }

  function lock(locked) {
    drawing = locked;
    input.readOnly = locked;
    reset.disabled = skip.disabled = locked;
    start.disabled = locked || !!result;
    $("enterPhysical").disabled=$("enterCeremony").disabled=$("resumeCeremony").disabled=locked;
    $("drawDisplaySection").setAttribute("aria-busy", String(locked));
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function draw(again=false) {
    if (drawing) return;
    if(!again && !Ceremony.replaceOK()) return;
    const teams = prepare();
    if (!teams) return;
    lock(true);
    start.textContent = "抽签中…";
    status.textContent = "正在分组，请等待全部签位揭晓。";
    try {
      const saved=DrawEngine.start(teams,"quick");
      for (const team of teams) DrawEngine.pick(saved,team);
      Ceremony.saveQuick(saved);
      const groups = DrawEngine.groups(saved);
      renderGroup("A",groups.groupA.length);
      renderGroup("B",groups.groupB.length);
      const slots = [...document.querySelectorAll(".draw-slot")];
      const names = [...groups.groupA, ...groups.groupB];
      const animate = !skip.checked && !reducedMotion.matches;
      DrawSound.stop();
      DrawSound.prepare();
      if (window.innerWidth < 760) $("drawDisplaySection").scrollIntoView({ block: "start" });
      if (animate) {
        DrawSound.cue("spin");
        for (let step = 0; step < 8; step++) {
          const pool = ScheduleUtils.shuffle(teams);
          slots.forEach((slot, i) => {
            slot.className = "draw-slot rolling";
            slot.textContent = pool[i];
          });
          await wait(85 + step * 10);
        }
      }
      for (let i = 0; i < slots.length; i++) {
        slots[i].textContent = names[i];
        slots[i].className = "draw-slot revealed";
        if (animate) await wait(Math.min(145, 2400 / slots.length));
      }
      result = groups;
      DrawSound.cue("final");
      $("drawEstimate").textContent=ScheduleUtils.sizeSummary(groups.groupA.length,groups.groupB.length);
      $("drawResultSection").hidden = false;
      $("drawHeading").textContent = "抽签结果";
      start.textContent = "抽签完成";
      status.textContent = "请先复制结果。修改名单将清除本次分组。";
    } catch {
      prepareAfterError();
    } finally {
      lock(false);
    }
  }

  function prepareAfterError() {
    result = null;
    start.textContent = "重新尝试";
    status.textContent = "抽签未完成，请重新尝试。";
    renderGroup("A", 0);
    renderGroup("B", 0);
  }

  async function copyResult() {
    if (drawing || !result) return;
    const current = result;
    const text = ["A", "B"].map((group) =>
      group + " 组：\n" + current["group" + group].map((team, i) => (i + 1) + ". " + team).join("\n")
    ).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      if (result !== current) return;
      $("manualCopy").hidden = true;
      $("copyStatus").textContent = "分组结果已复制。";
    } catch {
      if (result !== current) return;
      $("copyStatus").textContent = "无法自动复制，请手动复制下方结果。";
      const manual = $("manualCopy");
      manual.value = text;
      manual.hidden = false;
      manual.select();
    }
  }

  input.addEventListener("input", prepare);
  start.addEventListener("click", () => draw());
  reset.addEventListener("click", () => {
    if (drawing || !window.confirm("清空参赛名单和本次抽签结果？")) return;
    input.value = "";
    $("fileFeedback").textContent="";
    Ceremony.reset();
    prepare();
    input.focus();
  });
  $("redrawBtn").addEventListener("click", () => {
    if (result && !drawing && window.confirm("一键重新抽签将替换本次分组与记录，确定继续？")) draw(true);
  });
  $("exportResultBtn").addEventListener("click", copyResult);
  const url = new URL(location.href);
  const season = url.searchParams.get("season") || document.body.dataset.season;
  $("saveDrawImage").onclick=()=>{
    if(result&&!drawing) Posters.draw(result,/^\d{4}$/.test(season)?season:"",$("saveDrawImage"));
  };
  const key = "sufa:draw:" + season;
  if (/^\d{4}$/.test(season)) {
    try {
      const draft=JSON.parse(sessionStorage.getItem(key));
      if (Array.isArray(draft?.teams)) {
        $("drawSources").hidden=!!draft.teams.length;
        $("practice").hidden=true;
        input.value=draft.teams.join("\n");
        const back=$("returnGroups");
        back.hidden=false;
        back.onclick=()=>{
          if (!result || drawing) return;
          if ([...result.groupA,...result.groupB].some(t=>/^演练队 \d+$/.test(t))) {
            $("copyStatus").textContent="演练名单不可带回正式赛季。";
            return;
          }
          if (draft.teams.length && ([...result.groupA,...result.groupB].some(t=>!draft.teams.includes(t)) ||
              result.groupA.length+result.groupB.length!==draft.teams.length)) {
            $("copyStatus").textContent="队伍已变化，请核对后复制结果。";
            return;
          }
          try {
            sessionStorage.setItem(key,JSON.stringify({groups:result}));
            url.pathname=url.pathname.replace(/draw\.html$/,"index.html");
            location.replace(url.href);
          } catch { $("copyStatus").textContent="暂存失败，请用复制结果。"; }
        };
      }
    } catch { /* Standalone use without a stored roster. */ }
  }
  Ceremony.bind(readTeams,(groups,teams,records)=>{
    input.value=teams.join("\n");
    prepare();
    if(!groups) {
      status.textContent="已暂存 "+records.length+" 签，点击继续未完抽签。";
      return;
    }
    result=groups;
    for(const g of ["A","B"]) {
      const list=groups["group"+g];
      renderGroup(g,list.length);
      $("slots"+g).querySelectorAll(".draw-slot").forEach((s,i)=>{
        s.textContent=list[i];
        s.className="draw-slot revealed";
      });
    }
    $("drawEstimate").textContent=ScheduleUtils.sizeSummary(groups.groupA.length,groups.groupB.length);
    $("drawResultSection").hidden=false;
    $("drawHeading").textContent="抽签结果";
    start.disabled=true;
    status.textContent="已抽完。核对后再带回排赛。";
    $("drawDisplaySection").scrollIntoView({block:"nearest"});
  });
  $("drawRead").onclick=()=>$("drawFile").click();
  $("drawFile").onchange=async e=>{
    const file=e.target.files[0];
    if(!file||drawing) return;
    e.target.value="";
    const old=input.value;
    $("fileFeedback").textContent="正在提取队名…";
    try {
      const {entries}=await PlayerPool.parseExcelFile(file,true);
      const teams=[...new Set(entries.map(r=>r.team))];
      if(!teams.length) throw Error("未识别到队名，请检查表头或手动填写。");
      if(drawing||old!==input.value||$("ceremony").open || (old&&!confirm("用表格中的队名替换当前抽签名单？"))) {
        $("fileFeedback").textContent="未替换当前名单。";
        return;
      }
      input.value=teams.join("\n");
      prepare();
      $("fileFeedback").textContent="提取 "+teams.length+" 队，未保存球员信息。"+(teams.length>16?"请移去不参赛的队名。":"");
    } catch { $("fileFeedback").textContent="请检查 Excel 中的队名及姓名列，或手动填写。"; }
  };
  $("practice").onclick=()=>{
    if(drawing || (input.value.trim()&&!confirm("用 15 支演练队伍替换当前名单？"))) return;
    input.value=Array.from({length:15},(_,i)=>"演练队 "+String(i+1).padStart(2,"0")).join("\n");
    prepare();
    $("fileFeedback").textContent="演练名单 · 正式抽签前请换成参赛队名。";
  };
  input.addEventListener("input",()=>{ $("fileFeedback").textContent=""; });
  prepare();
})();
