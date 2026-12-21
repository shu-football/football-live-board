// Public viewers only. A change notification is a hint, never the score itself.
// The regular, versioned read path is also the fallback without Realtime.
const ScoreFeed = (() => {
  const status = () => document.getElementById("feedStatus");
  let current = null, latest = null;
  function accept(snapshot) {
    const payload = JSON.stringify([snapshot.seasonConfig,snapshot.tables]);
    const changed = latest?.season !== snapshot.season || latest.payload !== payload;
    const revision = snapshot.seasonConfig?.updated_at;
    // The writer reserves a revision before updating the separate result tables.
    // Polling only updated_at could miss a late row when Realtime is unavailable.
    if (current?.season === snapshot.season && revision !== latest?.revision) {
      const f = current;
      clearTimeout(f.followUp);
      f.followUp = setTimeout(()=>poll(f,true),3500);
    }
    latest = {season:snapshot.season, revision, payload, time:Date.now()};
    return changed;
  }
  function label(text) {
    const node = status();
    node.hidden = !text;
    node.textContent = text;
  }
  function stop() {
    const old = current;
    current = null;
    label("");
    if (!old) return;
    clearTimeout(old.alarm);
    clearTimeout(old.pulse);
    clearTimeout(old.followUp);
    old.controller?.abort();
    if (old.channel) Promise.resolve(old.client.removeChannel(old.channel)).catch(()=>{});
  }
  const valid = f => current === f && f.season === state.currentSeason && canRefreshScores() && !document.hidden;
  function interval() {
    const list=MatchCentre.games();
    if (list.some(m=>m.live)) return 8500;
    const today = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
    return list.some(m=>m.ready && !m.played && m.date===today) ? 15000 : 60000;
  }
  function plan(f, delay=interval()) {
    clearTimeout(f.alarm);
    if(valid(f)) f.alarm=setTimeout(()=>poll(f),delay);
  }
  function notify(f) {
    if (!valid(f)) return;
    clearTimeout(f.pulse);
    f.pulse = setTimeout(()=>poll(f,true),950);
  }
  async function poll(f, force=false) {
    if (!valid(f)) return;
    if (f.busy || document.getElementById("refreshScores").disabled) {
      if (force) notify(f); else plan(f);
      return;
    }
    f.busy = true;
    f.controller = new AbortController();
    const timeout = setTimeout(()=>f.controller?.abort(),10000);
    try {
      if (!force && latest?.season===f.season && Date.now()-latest.time < 150000) {
        const {data,error} = await f.client.from("season_config").select("updated_at")
          .eq("season",f.season).abortSignal(f.controller.signal).maybeSingle();
        if (!valid(f)) return;
        if (error) throw error;
        if (data?.updated_at===latest.revision) { label("自动更新中"); return; }
      }
      if(valid(f)) await refreshScores({automatic:true, isValid:()=>valid(f)});
    } catch {
      if(valid(f)) label("连接不稳 · 自动重试中");
    } finally {
      clearTimeout(timeout);
      f.busy=false;
      f.controller=null;
      if(valid(f)) plan(f);
    }
  }
  function sync() {
    if (!canRefreshScores() || document.hidden) return stop();
    if (current?.season===state.currentSeason && current.client===state.supabase && current.request===seasonRequest) return;
    stop();
    const f = current = {season:state.currentSeason,client:state.supabase,request:seasonRequest};
    label("自动更新中");
    plan(f);
    if (!f.client.channel || !f.client.removeChannel) return;
    try {
      f.channel = f.client.channel("public-board-"+f.season);
      for (const table of ["season_config","matches","knockout_matches","scorers","cards"]) {
        f.channel.on("postgres_changes",{event:"*",schema:"public",table,filter:"season=eq."+f.season},()=>notify(f));
      }
      f.channel.subscribe();
    } catch { /* polling stays active */ }
  }
  function resume() { sync(); if(current) poll(current,true); }
  document.addEventListener("visibilitychange",resume);
  window.addEventListener("online",resume);
  window.addEventListener("pagehide",stop);
  window.addEventListener("pageshow",e=>{if(e.persisted) resume();});
  return {accept,sync,label};
})();
