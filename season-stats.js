// Keep independent manual totals intact. A linked event has just one source of
// truth (its fixture), even after a cache restore, a refresh or an undo.
const SeasonStats = (() => {
  const key = (team, player) => JSON.stringify([team, player.trim().replace(/\s+/g, " ")]);
  const initial = rows => new Map(rows.map(r => [key(r.team, r.player), {...r, manual:r, linked:[], servedEventReds:0}]));
  const order = (a,b) => a.team.localeCompare(b.team, "zh-CN") || a.player.localeCompare(b.player, "zh-CN");
  function totals(data, games) {
    const goals = initial(data.scorers), cards = initial(data.cards);
    const seen = new Set();
    for (const m of games) {
      if (!m.ready || !(m.played || m.live)) continue;
      for (const e of m.events || []) {
        if (e.linked !== true || !e.id || seen.has(e.id) || !e.team || m[e.side] !== e.team ||
            !["yellow","red","goal"].includes(e.type) || !e.player?.trim()) continue;
        seen.add(e.id);
        const table = e.type === "goal" ? goals : cards;
        const id = key(e.team,e.player);
        const row = table.get(id) || {team:e.team,player:e.player,goals:0,red:0,yellow:0,servedEventReds:0,linked:[]};
        row.linked.push(e);
        if (e.type === "goal") row.goals++;
        if (e.type === "red") {
          row.red++;
          if (e.settled) row.servedEventReds++;
        }
        if (e.type === "yellow" && !e.settled) row.yellow++;
        table.set(id,row);
      }
    }
    const threshold = data.cardRules?.yellowThreshold || 2;
    const rows = [...cards.values()];
    for (const r of rows) r.suspended = data.currentSeason !== "2026" && r.yellow >= threshold;
    return {
      scorers:[...goals.values()].sort((a,b)=>b.goals-a.goals || order(a,b)),
      cards:rows.sort((a,b)=>b.red-a.red || b.yellow-a.yellow || order(a,b))
    };
  }

  function consumeYellow(row, count) {
    if (row.manual) {
      const n = Math.min(row.manual.yellow, count);
      row.manual.yellow -= n;
      count -= n;
    }
    for (const e of row.linked) {
      if (!count) break;
      if (e.type !== "yellow" || e.settled) continue;
      e.settled = true;
      count--;
    }
  }
  function serve(data,games,teams,fixtureId) {
    if (data.currentSeason === "2026") return false;
    // A booking cannot be served by the very match in which it was issued.
    const current=games.find(m=>m.id===fixtureId);
    const previous = games.filter(m=>{
      if (!m.played || m.id===fixtureId) return false;
      if (!m.date || !current?.date) return true;
      if (m.date!==current.date) return m.date<current.date;
      return !current.time || !m.time || m.time<current.time;
    });
    const {cards} = totals(data,previous);
    let changed = false;
    for (const row of cards) {
      if (!teams.includes(row.team)) continue;
      const served = data.cardRules.servedReds ||= {};
      if (row.manual && row.manual.red > (served[row.id] || 0)) {
        served[row.id] = (served[row.id] || 0) + 1;
        changed = true;
      } else {
        const red = row.linked.find(e=>e.type==="red" && !e.settled);
        if (red) { red.settled = true; changed = true; }
      }
      if (row.suspended) {
        consumeYellow(row,data.cardRules.yellowThreshold || 2);
        changed = true;
      }
    }
    return changed;
  }
  const current = () => totals(state, MatchCentre.games());
  return {current, totals, serve, consumeYellow};
})();
if (typeof module !== "undefined") module.exports = SeasonStats;
