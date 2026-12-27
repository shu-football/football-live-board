const CloudSync = (() => {
  function valuesEqual(left, right) {
    if (left === right) return true;
    if (left == null || right == null) return false;
    if (typeof left === "object" || typeof right === "object") {
      if (typeof left !== "object" || typeof right !== "object" || Array.isArray(left) !== Array.isArray(right)) return false;
      return Object.keys(left).length === Object.keys(right).length &&
        Object.keys(left).every((key) => valuesEqual(left[key], right[key]));
    }
    return false;
  }

  function planTableSync(currentRows, existingRows) {
    const existingById = new Map(existingRows.map((row) => [row.id, row]));
    const currentIds = new Set(currentRows.map((row) => row.id));
    const upsertRows = currentRows.filter((row) => {
      const existing = existingById.get(row.id);
      return !existing || Object.keys(row).some((key) => !valuesEqual(row[key], existing[key]));
    });
    const deleteIds = existingRows.filter((row) => !currentIds.has(row.id)).map((row) => row.id);
    return { upsertRows, deleteIds };
  }

  async function syncSeasonTable(client, table, season, rows) {
    const columns = [...new Set(["id", ...rows.flatMap((row) => Object.keys(row))])].join(",");
    const existingResult = await client.from(table).select(columns).eq("season", season);
    if (existingResult.error) throw existingResult.error;

    const plan = planTableSync(rows, existingResult.data || []);
    return applyTablePlan(client, table, season, plan);
  }

  async function applyTablePlan(client, table, season, plan) {
    if (plan.upsertRows.length > 0) {
      const upsertResult = await client.from(table).upsert(plan.upsertRows);
      if (upsertResult.error) throw upsertResult.error;
    }
    if (plan.deleteIds.length > 0) {
      const deleteResult = await client.from(table).delete().eq("season", season).in("id", plan.deleteIds);
      if (deleteResult.error) throw deleteResult.error;
    }
    return { table, upserted: plan.upsertRows.length, deleted: plan.deleteIds.length };
  }

  function buildSeasonSnapshot(state) {
    const season = state.currentSeason;
    const rules = JSON.parse(JSON.stringify(state.cardRules || {}));
    const dates = Object.fromEntries(state.knockoutMatches.filter((m) => m.date).map((m) => [m.id, m.date]));
    const suspended = state.cards.filter((c) => c.suspended).map((c) => c.id);
    if (Object.keys(dates).length || rules.knockoutDates) rules.knockoutDates = dates;
    if (suspended.length || rules.suspendedCardIds) rules.suspendedCardIds = suspended;
    if (typeof state.lastNoticeHash === "string" && (state.lastNoticeHash || rules.lastNoticeHash)) {
      rules.lastNoticeHash = state.lastNoticeHash;
    }
    return {
      season,
      tables: {
        matches: state.matches.map((match) => ({
          id: match.id,
          match_date: match.date,
          round_no: match.round,
          group_code: match.group,
          home_team: match.home,
          away_team: match.away,
          home_score: Array.isArray(match.score) ? match.score[0] : null,
          away_score: Array.isArray(match.score) ? match.score[1] : null,
          season
        })),
        scorers: state.scorers.map((scorer) => ({
          id: scorer.id,
          player_name: scorer.player,
          team_name: scorer.team,
          goals: scorer.goals,
          season
        })),
        cards: state.cards.map((card) => ({
          id: card.id,
          player_name: card.player,
          team_name: card.team,
          yellow_cards: card.yellow,
          red_cards: card.red,
          season
        })),
        knockout_matches: state.knockoutMatches.map((match) => ({
          id: match.id,
          round: match.round,
          home_seed: match.homeSeed || null,
          away_seed: match.awaySeed || null,
          home_from: match.homeFrom || null,
          away_from: match.awayFrom || null,
          home_team: match.home || null,
          away_team: match.away || null,
          home_score: Array.isArray(match.score) ? match.score[0] : null,
          away_score: Array.isArray(match.score) ? match.score[1] : null,
          penalty: Array.isArray(match.penalty) ? [...match.penalty] : null,
          season
        })),
        players: state.players.map((player) => ({
          id: player.id,
          player_name: player.player_name,
          jersey_number: player.jersey_number,
          team_name: player.team_name,
          season
        }))
      },
      seasonConfig: {
        season,
        group_a_teams: [...state.groupATeams],
        group_b_teams: [...state.groupBTeams],
        card_rules: rules,
        updated_at: new Date().toISOString()
      }
    };
  }

  // Keep the server's exact groups, match IDs and dates. Re-splitting the combined
  // team list loses real matches whenever B is larger than A.
  function seasonData(snapshot, oldBracket = []) {
    const { season, seasonConfig, tables } = snapshot;
    const cardRules = { yellowThreshold: season === "2026" ? 2 : 3, ...JSON.parse(JSON.stringify(seasonConfig?.card_rules || {})) };
    const scoreOf = (row) => row.home_score == null || row.away_score == null ? null : [row.home_score, row.away_score];
    const matches = tables.matches.map((r) => ({
      id: r.id, date: r.match_date, round: r.round_no, group: r.group_code,
      home: r.home_team, away: r.away_team, score: scoreOf(r)
    })).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id, "en", { numeric: true }));
    const groupTeams = (group) => [...new Set(matches.filter((m) => m.group === group).flatMap((m) => [m.home, m.away]))];
    const order = ["QF", "SF", "Third", "Final"];
    const knockoutMatches = tables.knockout_matches.map((r) => ({
      id: r.id, round: r.round, homeSeed: r.home_seed, awaySeed: r.away_seed,
      homeFrom: r.home_from, awayFrom: r.away_from, home: r.home_team, away: r.away_team,
      date: cardRules.knockoutDates?.[r.id] || oldBracket.find((m) => m.id === r.id)?.date || null,
      score: scoreOf(r), penalty: r.penalty ? [...r.penalty] : null
    })).sort((a,b) => order.indexOf(a.round) - order.indexOf(b.round) || a.id.localeCompare(b.id));
    const suspended = new Set(cardRules.suspendedCardIds || []);
    return {
      groupATeams: seasonConfig?.group_a_teams?.length ? [...seasonConfig.group_a_teams] : groupTeams("A"),
      groupBTeams: seasonConfig?.group_b_teams?.length ? [...seasonConfig.group_b_teams] : groupTeams("B"),
      cardRules, matches, knockoutMatches,
      matchSchedule: matches.map((m) => ({ ...m, score: null })),
      knockoutSchedule: knockoutMatches.map((m) => ({ ...m, score: null, penalty: null })),
      scorers: tables.scorers.map((r) => ({ id: r.id, player: r.player_name, team: r.team_name, goals: r.goals })),
      cards: tables.cards.map((r) => ({
        id: r.id, player: r.player_name, team: r.team_name, yellow: r.yellow_cards, red: r.red_cards,
        suspended: cardRules.suspendedCardIds ? suspended.has(r.id) : !!r.suspended
      })),
      players: (tables.players || []).map(({ id, player_name, jersey_number, team_name }) => ({ id, player_name, jersey_number, team_name }))
    };
  }

  async function readSeasonSnapshot(client, season, signal, includePlayers = false) {
    const names = ["matches", "scorers", "cards", "knockout_matches"];
    if (includePlayers) names.push("players");
    const query = (table) => {
      const request = client.from(table).select("*", { count: "exact" }).eq("season", season);
      return signal ? request.abortSignal(signal) : request;
    };
    // Never pair a freshly published revision with scores read before its claim.
    let config = await query("season_config").maybeSingle();
    for (let attempt=0; !config.error && config.data?.card_rules?._pendingUntil > Date.now(); attempt++) {
      if (attempt >= 6 || signal?.aborted) throw new Error("其他管理员正在保存，请稍后刷新。");
      await new Promise(resolve=>setTimeout(resolve, 100 * (attempt+1)));
      config = await query("season_config").maybeSingle();
    }
    if (config.error) throw config.error;
    if (config.data?.card_rules?._pendingUntil) {
      config.data = {...config.data,card_rules:{...config.data.card_rules}};
      delete config.data.card_rules._pendingUntil;
    }
    const results = await Promise.all(names.map(query));
    const tables = {};
    results.forEach(({ data, error, count }, i) => {
      if (error) throw error;
      if (!Array.isArray(data) || (count != null && count !== data.length) || data.some((r) => r.season !== season)) {
        throw new Error("赛季数据读取不完整，请刷新后重试。");
      }
      tables[names[i]] = data;
    });
    return { season, seasonConfig: config.data, tables };
  }

  const matchTables = ["matches", "knockout_matches"];
  const stamp = previous => new Date(Math.max(Date.now(), (Date.parse(previous) || 0) + 1)).toISOString();
  const changed = plan => !!(plan.upsertRows.length || plan.deleteIds.length);
  function sameConfig(a,b) {
    return ["group_a_teams", "group_b_teams", "card_rules"].every(k => valuesEqual(a?.[k], b?.[k]));
  }

  // Compare only writable columns. Server defaults (created_at etc.) are not edits.
  function delta(base, next) {
    const {fixtures:oldSlots={}, ...oldRules} = base.seasonConfig.card_rules;
    const {fixtures:newSlots={}, ...newRules} = next.seasonConfig.card_rules;
    if (!sameConfig({...base.seasonConfig,card_rules:oldRules}, {...next.seasonConfig,card_rules:newRules})) return null;
    const touched = new Set();
    for (const [name, rows] of Object.entries(next.tables)) {
      const plan = planTableSync(rows,base.tables[name]);
      if (!changed(plan)) continue;
      if (!matchTables.includes(name) || plan.deleteIds.length) return null;
      for (const row of plan.upsertRows) {
        const before = base.tables[name].find(r => r.id === row.id);
        if (!before || Object.keys(row).some(key =>
          !["home_score","away_score","penalty"].includes(key) && !valuesEqual(before[key],row[key]))) return null;
        touched.add(row.id);
      }
    }
    for (const id of new Set([...Object.keys(oldSlots), ...Object.keys(newSlots)])) {
      const {live,events,...details} = oldSlots[id] || {};
      const {live:nextLive,events:nextEvents,...after} = newSlots[id] || {};
      if (!valuesEqual(details,after)) return null;
      if (!valuesEqual(live,nextLive) || !valuesEqual(events,nextEvents)) touched.add(id);
    }
    return touched;
  }

  function canonical(snapshot) {
    return buildSeasonSnapshot({...seasonData(snapshot),currentSeason:snapshot.season});
  }
  function independent(a, b) {
    if (!a || !b || a.id === b.id) return false;
    if (a.group_code && b.group_code) {
      return [a.home_team,a.away_team].every(t => t && t !== b.home_team && t !== b.away_team);
    }
    // Separate matches within one bracket round have no feeder relationship.
    return !a.group_code && !b.group_code && a.round === b.round && ["QF","SF"].includes(a.round);
  }

  function mergeFixture(base, proposed, current, id) {
    if (!id || !base.seasonConfig || !current.seasonConfig) return null;
    const before = canonical(base), after = canonical(current);
    const local = delta(before, proposed), remote = delta(before, after);
    if (!local?.has(id) || local.size !== 1 || !remote?.size) return null;
    const byId = new Map(matchTables.flatMap(t => before.tables[t].map(r=>[r.id,r])));
    if (![...remote].every(other => independent(byId.get(id),byId.get(other)))) return null;
    // Copy unchanged rows verbatim, including server defaults and their order.
    // Only this game's result and public notes may become a write.
    const merged = {...current, seasonConfig:after.seasonConfig, tables:{...current.tables}};
    for (const name of matchTables) {
      const patch = proposed.tables[name].find(r=>r.id===id);
      if (patch) merged.tables[name] = current.tables[name].map(r=>r.id===id ? patch : r);
    }
    const slot = proposed.seasonConfig.card_rules.fixtures?.[id];
    const rules = after.seasonConfig.card_rules;
    if (slot) (rules.fixtures ??= {})[id] = slot;
    else if (rules.fixtures) delete rules.fixtures[id];
    return merged;
  }

  function conflict(current, proposed, id) {
    const result = snap => {
      const row = matchTables.flatMap(t=>snap.tables[t]).find(r=>r.id===id);
      if (!row) return "";
      if (row.home_score != null) return row.home_score+":"+row.away_score+(row.penalty?"（点球 "+row.penalty.join(":")+"）":"");
      const live = snap.seasonConfig?.card_rules?.fixtures?.[id]?.live;
      return live?.score?.length===2 ? "临时 "+live.score.join(":") : "未完赛";
    };
    const a = result(current), b = result(proposed);
    const hint = a && b && a !== b ? "云端 "+a+"，本次 "+b+"。":"";
    return Object.assign(new Error("其他管理员已修改本赛季，已停止写入。"+hint+"已加载云端版本，请核对后再操作。"),
      {code:"SEASON_CONFLICT", current});
  }

  async function claim(client, config, previous) {
    const table = client.from("season_config");
    const request = previous
      ? table.update(config).eq("season", config.season).eq("updated_at", previous.updated_at)
      : table.insert(config);
    const {data,error} = await request.select("updated_at").maybeSingle();
    if (error) throw error;
    return data?.updated_at;
  }

  async function saveSeasonSnapshot(client, snapshot, baseline, fixtureId) {
    const {season} = snapshot;
    if (season !== baseline?.season || !baseline.tables?.players || snapshot.seasonConfig.season !== season) {
      throw new Error("当前赛季尚未完整加载，请刷新后再试。");
    }
    for (const rows of Object.values(snapshot.tables)) {
      if (rows.some(r => !r.id || r.season !== season) || new Set(rows.map(r=>r.id)).size !== rows.length) {
        throw new Error("记录编号重复、缺失或赛季不符，已停止写入。");
      }
    }
    for (let attempt=0; attempt<4; attempt++) {
      const current = await readSeasonSnapshot(client, season, undefined, true);
      const original = baseline.seasonConfig, fresh = current.seasonConfig;
      const stale = !!fresh !== !!original || (fresh && (Date.parse(original.updated_at)!==Date.parse(fresh.updated_at) ||
        !sameConfig(original, fresh))) || Object.entries(baseline.tables).some(([name, rows]) =>
          changed(planTableSync(rows, current.tables[name])));
      const next = stale ? mergeFixture(baseline, snapshot, current, fixtureId) : snapshot;
      if (!next) throw conflict(current, snapshot, fixtureId);
      const config = next.seasonConfig;
      const plans = Object.entries(next.tables).map(([name,rows]) => [name,planTableSync(rows,current.tables[name])]);
      const writingRows = plans.some(([,plan])=>changed(plan));

      config.updated_at = stamp(fresh?.updated_at);
      // Fence multi-table updates. While the marker is present a reader cannot
      // pair the new revision with old scores and silently overwrite a writer.
      const reserved = writingRows ? {...config,card_rules:{...config.card_rules,_pendingUntil:Date.now()+90000}} : config;
      const version = await claim(client, reserved, fresh);
      if (!version) {
        if (fixtureId && attempt < 3) continue;
        throw new Error("其他管理员正在保存，已停止写入。请刷新核对后再操作。");
      }
      config.updated_at = version;
      const results = await Promise.all(plans.map(([name,plan]) => applyTablePlan(client,name,season,plan)));
      if (writingRows) {
        const released = await claim(client, {...config,updated_at:stamp(version)}, config);
        if (!released) throw new Error("未能确认本轮保存，请刷新核对。");
        config.updated_at = released;
      }
      if (stale) Object.assign(snapshot, next);
      return results;
    }
  }

  return { planTableSync, syncSeasonTable, buildSeasonSnapshot, readSeasonSnapshot, seasonData, saveSeasonSnapshot };
})();

if (typeof module !== "undefined" && module.exports) module.exports = CloudSync;
