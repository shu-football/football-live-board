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
    const [config, ...results] = await Promise.all([query("season_config").maybeSingle(), ...names.map(query)]);
    if (config.error) throw config.error;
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

  async function saveSeasonSnapshot(client, snapshot, baseline) {
    const { season, tables, seasonConfig } = snapshot;
    if (season !== baseline?.season || !baseline.tables?.players || seasonConfig.season !== season) {
      throw new Error("当前赛季尚未完整加载，请刷新后再试。");
    }
    const current = await readSeasonSnapshot(client, season, undefined, true);
    const conflict = new Error("其他管理员已修改本赛季，已停止写入。请刷新核对后再操作。");
    const original = baseline.seasonConfig;
    const fresh = current.seasonConfig;
    if (!!fresh !== !!original || (fresh && (
      Date.parse(original.updated_at) !== Date.parse(fresh.updated_at) ||
      !valuesEqual(fresh.card_rules, original.card_rules) ||
      !valuesEqual(fresh.group_a_teams, original.group_a_teams) ||
      !valuesEqual(fresh.group_b_teams, original.group_b_teams)
    ))) throw conflict;
    const plans = Object.entries(tables).map(([name, rows]) => {
      if (rows.some((r) => !r.id || r.season !== season) || new Set(rows.map((r) => r.id)).size !== rows.length) {
        throw new Error("记录编号重复、缺失或赛季不符，已停止写入。");
      }
      const changes = planTableSync(baseline.tables[name], current.tables[name]);
      if (changes.upsertRows.length || changes.deleteIds.length) throw conflict;
      return [name, planTableSync(rows, current.tables[name])];
    });
    // Reserve this revision before any upsert/delete. Concurrent editors with
    // the same baseline cannot both claim it; new seasons use insert, not upsert.
    const config = client.from("season_config");
    const claim = fresh
      ? config.update(seasonConfig).eq("season", season).eq("updated_at", fresh.updated_at)
      : config.insert(seasonConfig);
    const { data, error } = await claim.select("updated_at").maybeSingle();
    if (error) throw error;
    if (!data) throw conflict;
    seasonConfig.updated_at = data.updated_at;
    return Promise.all(plans.map(([name, plan]) => applyTablePlan(client, name, season, plan)));
  }

  return { planTableSync, syncSeasonTable, buildSeasonSnapshot, readSeasonSnapshot, seasonData, saveSeasonSnapshot };
})();

if (typeof module !== "undefined" && module.exports) module.exports = CloudSync;
