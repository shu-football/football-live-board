// 独立抽签页，只在当前页面展示结果，不写入赛事数据。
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

  function prepare() {
    if (drawing) return;
    result = null;
    $("drawHeading").textContent = "小组签位";
    $("drawResultSection").hidden = true;
    $("manualCopy").hidden = true;
    $("copyStatus").textContent = "";
    const teams = input.value.split(/\r?\n/).map((team) => team.replace(/[\u200B\uFEFF]/g, "").trim()).filter(Boolean);
    const { groupA, groupB } = ScheduleUtils.splitGroups(teams, false);
    const error = teams.length < 8 ? "还需录入 " + (8 - teams.length) + " 支球队。"
      : ScheduleUtils.validateGroups(groupA, groupB);
    $("drawCount").textContent = String(teams.length).padStart(2, "0");
    renderGroup("A", error ? 0 : groupA.length);
    renderGroup("B", error ? 0 : groupB.length);
    start.disabled = !!error;
    start.textContent = "开始抽签";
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
    $("drawDisplaySection").setAttribute("aria-busy", String(locked));
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function draw() {
    if (drawing) return;
    const teams = prepare();
    if (!teams) return;
    lock(true);
    start.textContent = "抽签中…";
    status.textContent = "正在分组，请等待全部签位揭晓。";
    try {
      const groups = ScheduleUtils.splitGroups(teams, true);
      const slots = [...document.querySelectorAll(".draw-slot")];
      const names = [...groups.groupA, ...groups.groupB];
      const animate = !skip.checked && !reducedMotion.matches;
      if (window.innerWidth < 760) $("drawDisplaySection").scrollIntoView({ block: "start" });
      if (animate) {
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
  start.addEventListener("click", draw);
  reset.addEventListener("click", () => {
    if (drawing || !window.confirm("清空参赛名单和本次抽签结果？")) return;
    input.value = "";
    prepare();
    input.focus();
  });
  $("redrawBtn").addEventListener("click", () => {
    if (result && !drawing && window.confirm("重新抽签将替换本次分组，确定继续？")) draw();
  });
  $("exportResultBtn").addEventListener("click", copyResult);
  prepare();
})();
