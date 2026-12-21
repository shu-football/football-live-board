// schedule-utils.js — 赛程生成工具
const ScheduleUtils = (() => {
  // Fisher-Yates shuffle
  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Split teams into A/B groups. Equal split; A gets extra if odd.
  function splitGroups(teams, doShuffle) {
    if (doShuffle) teams = shuffle(teams);
    const half = Math.ceil(teams.length / 2);
    return {
      groupA: teams.slice(0, half),
      groupB: teams.slice(half)
    };
  }

  // Calendar dates have no time zone. Keep all date arithmetic in UTC.
  function isMatchDate(dateStr, season) {
    if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
    if (season && dateStr.slice(0, 4) !== String(season)) return false;
    const d = new Date(dateStr + "T00:00:00Z");
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === dateStr;
  }

  function addDays(dateStr, days) {
    if (!isMatchDate(dateStr)) throw new Error("比赛日期无效。");
    const d = new Date(dateStr + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function validateGroups(groupA, groupB) {
    if (groupA.length < 4 || groupB.length < 4) return "每组至少需要 4 支球队，才能组成交叉八强。";
    if (Math.abs(groupA.length - groupB.length) > 1) return "A、B 两组的队伍数相差不能超过 1 支。";
    const seen = new Set();
    for (const team of [...groupA, ...groupB]) {
      if (typeof team !== "string" || !team.trim()) return "队名不能为空。";
      const name = team.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
      if (seen.has(name)) return `球队重复：${team}。请检查两组名单。`;
      seen.add(name);
    }
    return "";
  }

  function validScore(score) {
    return Array.isArray(score) && score.length === 2 && score.every(n => Number.isSafeInteger(n) && n >= 0);
  }

  function validateCup(groupA, groupB) {
    if (groupA.length + groupB.length > 16) return "学院杯最多 16 队，请先核对参赛名单。";
    return validateGroups(groupA, groupB);
  }

  function sizeSummary(a, b) {
    const count = a * (a - 1) / 2 + b * (b - 1) / 2;
    const byes = [a%2 ? "A" : "", b%2 ? "B" : ""].filter(Boolean);
    return (a+b) + " 队 · 小组 " + count + " 场 + 淘汰 8 场，共 " + (count+8) + " 场" +
      (byes.length ? " · " + byes.join("、") + " 组每轮轮空 1 队" : "");
  }

  function completeRoundRobin(teams, matches) {
    if (teams.length < 4 || matches.length !== teams.length * (teams.length - 1) / 2) return false;
    const roster = new Set(teams);
    if (roster.size !== teams.length) return false;
    const pairs = new Set();
    for (const { home, away, score } of matches) {
      if (!validScore(score) || home === away || !roster.has(home) || !roster.has(away)) return false;
      pairs.add(JSON.stringify([home, away].sort()));
    }
    return pairs.size === matches.length;
  }

  // Generate single round-robin schedule. Uses circle method.
  // Returns array of { id, date, round, group, home, away }
  function generateRoundRobin(teams, groupCode, season, startDate) {
    const n = teams.length;
    if (n < 2) return [];

    const isOdd = n % 2 !== 0;
    const entries = isOdd ? [...teams, null] : [...teams]; // null = BYE
    const m = entries.length;
    const rounds = m - 1;
    const half = m / 2;
    const matches = [];
    let fixed = [...entries];

    for (let r = 0; r < rounds; r++) {
      const date = addDays(startDate, r * 2);
      let matchIdx = 0;
      for (let i = 0; i < half; i++) {
        const home = fixed[i];
        const away = fixed[m - 1 - i];
        if (home === null || away === null) continue; // skip BYE
        const id = `${season}-${groupCode}-R${r + 1}-${matchIdx + 1}`;
        matches.push({ id, date, round: r + 1, group: groupCode, home, away, score: null });
        matchIdx++;
      }
      // Rotate: keep fixed[0], shift right by 1
      const last = fixed.pop();
      fixed.splice(1, 0, last);
    }
    return matches;
  }

  // Generate knockout bracket. Fixed 8-match bracket: QF1-4, SF1-2, Third, Final.
  function generateKnockoutBracket(season) {
    const legacy = String(season) === "2026";
    return [
      { id: `${season}-QF1`, round: "QF", homeSeed: "A1", awaySeed: "B4", date: null, score: null, penalty: null },
      { id: `${season}-QF2`, round: "QF", homeSeed: legacy ? "A3" : "B2", awaySeed: legacy ? "B2" : "A3", date: null, score: null, penalty: null },
      { id: `${season}-QF3`, round: "QF", homeSeed: "B1", awaySeed: "A4", date: null, score: null, penalty: null },
      { id: `${season}-QF4`, round: "QF", homeSeed: legacy ? "B3" : "A2", awaySeed: legacy ? "A2" : "B3", date: null, score: null, penalty: null },
      { id: `${season}-SF1`, round: "SF", homeFrom: `${season}-QF1-winner`, awayFrom: `${season}-QF2-winner`, date: null, score: null, penalty: null },
      { id: `${season}-SF2`, round: "SF", homeFrom: `${season}-QF3-winner`, awayFrom: `${season}-QF4-winner`, date: null, score: null, penalty: null },
      { id: `${season}-Third`, round: "Third", homeFrom: `${season}-SF1-loser`, awayFrom: `${season}-SF2-loser`, date: null, score: null, penalty: null },
      { id: `${season}-Final`, round: "Final", homeFrom: `${season}-SF1-winner`, awayFrom: `${season}-SF2-winner`, date: null, score: null, penalty: null }
    ];
  }

  // Generate full season config: split, round-robin x2, knockout bracket
  function generateSeasonConfig(teams, season, startDate) {
    if (!startDate) startDate = `${season}-03-23`;
    const { groupA, groupB } = splitGroups(teams, false);
    const problem = validateGroups(groupA, groupB);
    if (problem) throw new Error(problem);
    return {
      groupATeams: groupA,
      groupBTeams: groupB,
      matches: [
        ...generateRoundRobin(groupA, "A", season, startDate),
        ...generateRoundRobin(groupB, "B", season, startDate)
      ],
      knockoutMatches: generateKnockoutBracket(season)
    };
  }

  return { shuffle, splitGroups, generateRoundRobin, generateKnockoutBracket, generateSeasonConfig,
    validateGroups, validateCup, sizeSummary, isMatchDate, validScore, completeRoundRobin };
})();

if (typeof module !== "undefined" && module.exports) module.exports = ScheduleUtils;
