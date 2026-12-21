// In-person draw: this session contains team names and revealed tickets only.
const Ceremony = (() => {
  const el = id=>document.getElementById(id);
  const box = el("ceremony"), action=el("stageAction"), ball=el("openBall"), resume=el("resumeCeremony");
  const captain=el("activeCaptain"), paper=el("paperTicket"), note=el("stageNote");
  const year=new URL(location.href).searchParams.get("season");
  const key="sufa:ceremony:1:"+(/^\d{4}$/.test(year)?year:"standalone");
  let current=null, busy=false, showing=false, onResult, returnTo, remembered=null;
  const noMotion=()=>el("skipAnimation").checked || matchMedia("(prefers-reduced-motion: reduce)").matches;
  function restore() {
    try {
      const s=JSON.parse(sessionStorage.getItem(key));
      if(DrawEngine.valid(s)) remembered=s;
    } catch { /* Private browsing may disable session storage. */ }
    resume.hidden=!remembered;
    if(!remembered) return;
    resume.textContent=(DrawEngine.groups(remembered)?"查看上次分组":"继续未完抽签")+" · "+remembered.records.length+" / "+remembered.teams.length;
  }
  function save() {
    remembered=JSON.parse(JSON.stringify(current));
    try {
      sessionStorage.setItem(key,JSON.stringify(remembered));
      el("storageNote").textContent="本标签页可续抽";
    } catch { el("storageNote").textContent="无法暂存，请勿刷新或关闭页面"; }
    restore();
  }
  function reset() {
    remembered=null;
    resume.hidden=true;
    try { sessionStorage.removeItem(key); } catch { /* No storage. */ }
  }
  const node=(tag,value)=>{
    const item=document.createElement(tag);
    item.textContent=value;
    return item;
  };
  function boards(recent=null) {
    for(const group of ["A","B"]) {
      const grid=el("board"+group);
      const tickets=DrawEngine.tickets(current).filter(s=>s[0]===group);
      const rows=tickets.map(s=>{
        const assigned=current.records.find(r=>r.slot===s);
        const li=document.createElement("li");
        li.append(node("strong",s),node("span",assigned?.team||"待揭晓"));
        if(assigned) li.classList.add("occupied");
        if(recent?.slot===s) li.classList.add("fresh");
        return li;
      });
      grid.replaceChildren(...rows);
      el("capacity"+group).textContent=rows.filter(li=>li.classList.contains("occupied")).length+" / "+tickets.length;
    }
    const n=current.teams.length;
    el("progressText").textContent="第 "+Math.min(n,current.records.length+(showing?0:1))+" 签  /  共 "+n+" 签";
    el("formatInfo").textContent=ScheduleUtils.sizeSummary(current.a,n-current.a);
    el("correctTicket").hidden=current.mode!=="physical"||!current.records.length;
  }
  function idle() {
    const waiting=DrawEngine.waiting(current);
    if(!waiting.length) return reveal(current.records.at(-1));
    showing=false;
    const physical=current.mode==="physical";
    captain.replaceChildren(...waiting.map(t=>new Option(t,t)));
    captain.disabled=false;
    paper.hidden=!physical;
    if(physical) {
      paper.replaceChildren(new Option("选择现场签位",""),...DrawEngine.remaining(current).map(s=>new Option(s,s)));
      paper.disabled=false;
    }
    el("lotteryBall").className="";
    el("ticket").textContent="";
    ball.disabled=physical;
    action.textContent=physical?"确认录入":"抽取签位";
    note.textContent=physical?"核对领队与实体球上的编号":"选择自己的队名，点击足球或按空格";
    boards();
    action.focus({preventScroll:true});
  }
  function reveal(record) {
    showing=true;
    const last=!DrawEngine.waiting(current).length;
    captain.replaceChildren(new Option(record.team,record.team));
    captain.disabled=true;
    paper.hidden=true;
    el("lotteryBall").className="open";
    el("ticket").textContent=record.slot;
    ball.disabled=true;
    boards(record);
    action.textContent=last?"查看完整分组":"下一支队伍";
    note.textContent=record.team+" 抽中 "+record.slot+(last?" · 全部揭晓":"");
    action.focus({preventScroll:true});
  }
  async function take() {
    if (busy||!box.open||!current) return;
    if (showing) {
      if(DrawEngine.waiting(current).length) idle();
      else close();
      return;
    }
    const physical=current.mode==="physical";
    if(physical&&!paper.value) { note.textContent="请先选中实体球上的编号。"; return; }
    busy=true;
    const disable=[captain,paper,action,ball,el("stageClose"),el("correctTicket")];
    disable.forEach(b=>b.disabled=true);
    try {
      const record=DrawEngine.pick(current,captain.value,physical?paper.value:undefined);
      save();
      DrawSound.stop();
      if(!noMotion()) {
        DrawSound.cue("spin");
        note.textContent="正在揭晓…";
        el("lotteryBall").className="spinning";
        await new Promise(resolve=>setTimeout(resolve,1180));
      }
      reveal(record);
      DrawSound.cue(current.records.length===current.teams.length?"final":"open");
    } catch (err) {
      if (current.records.length) reveal(current.records.at(-1));
      else idle();
      note.textContent=err.message;
    } finally {
      busy=false;
      [action,el("stageClose"),el("correctTicket")].forEach(b=>b.disabled=false);
      action.focus({preventScroll:true});
    }
  }
  function close() {
    if (busy || !box.open) return;
    DrawSound.stop();
    if(document.fullscreenElement) document.exitFullscreen().catch(()=>{});
    box.close();
    const groups=DrawEngine.groups(current);
    onResult(groups,current.teams,current.records);
    returnTo?.focus({preventScroll:true});
  }
  function show(session) {
    DrawSound.stop();
    DrawSound.prepare();
    current=session;
    returnTo=document.activeElement;
    const last=current.records.at(-1);
    save();
    box.classList.toggle("static",noMotion());
    box.showModal();
    if(last) reveal(last);
    else idle();
    el("stageHeading").textContent=(/^\d{4}$/.test(year)?year+" ":"")+"学院杯 · "+(session.mode==="physical"?"现场签位录入":"分组抽签");
  }
  function start(teams,mode) {
    if(!teams || busy || box.open) return;
    if(!replaceOK()) return;
    let larger="random";
    if(mode==="physical" && teams.length%2) {
      larger=prompt("实体签中哪一组多一支队伍？请输入 A 或 B。","A")?.trim().toUpperCase();
      if(larger!=="A"&&larger!=="B") return;
    }
    show(DrawEngine.start(teams,mode,larger));
  }
  function replaceOK() {
    return !remembered || confirm("本标签页已有抽签记录。开启新一轮将替换原记录，确定继续？");
  }
  function bind(read,done) {
    onResult=done;
    restore();
    if(remembered&&!el("drawTeamInput").value) el("drawTeamInput").value=remembered.teams.join("\n");
    resume.onclick=()=>{
      if(!remembered) return;
      if(el("drawTeamInput").value.trim() && el("drawTeamInput").value.trim()!==remembered.teams.join("\n") &&
          !confirm("暂存名单与当前名单不同。查看原抽签将显示暂存名单，继续吗？")) return;
      show(remembered);
    };
    el("enterCeremony").onclick=()=>start(read(),"captain");
    el("enterPhysical").onclick=()=>start(read(),"physical");
    action.onclick=take;
    ball.onclick=take;
    el("stageClose").onclick=close;
    box.oncancel=e=>{ e.preventDefault(); close(); };
    box.onkeydown=e=>{
      if((e.code==="Space" || e.key==="Enter") && e.repeat) { e.preventDefault(); return; }
      if(e.code!=="Space" || e.target.closest("select, button:not(#stageAction):not(#openBall)")) return;
      e.preventDefault();
      take();
    };
    el("correctTicket").onclick=()=>{
      if(busy||current?.mode!=="physical"||!current.records.length) return;
      const last=current.records.at(-1);
      if(!confirm("撤回 "+last.team+" 的 "+last.slot+" 号签录入？")) return;
      current.records.pop();
      save();
      idle();
      captain.value=last.team;
    };
    const full=el("stageFull");
    full.hidden=!document.fullscreenEnabled;
    full.onclick=async()=>{
      try {
        if(document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { note.textContent="浏览器限制全屏，可按 F11 或使用投屏。"; }
    };
    document.addEventListener("fullscreenchange",()=>full.textContent=document.fullscreenElement?"退出全屏":"全屏");
  }
  return {bind,saveQuick(s){current=s;save();},reset,replaceOK};
})();
