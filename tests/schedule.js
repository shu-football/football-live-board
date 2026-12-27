// Run with node tests/schedule.js. No browser, network or persistent storage.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ScheduleUtils = require("../schedule-utils.js");
const DomUtils = require("../dom-utils.js");
const roster = n => Array.from({ length: n }, (_, i) => "队" + (i + 1));
const fixtures = n => ScheduleUtils.generateSeasonConfig(roster(n), "2027", "2027-03-23");

for (const zone of ["Asia/Shanghai", "UTC", "America/New_York"]) {
  process.env.TZ = zone;
  for (const n of [8, 9, 14, 15, 16, 17, 18, 21, 24, 32]) {
    const { matches, groupATeams, groupBTeams } = fixtures(n);
    assert.equal(matches[0].date, "2027-03-23");
    assert.equal(matches.find(m => m.round === 2).date, "2027-03-25");
    assert.equal(new Set(matches.map(m => m.id)).size, matches.length);
    for (const [code, teams] of [["A", groupATeams], ["B", groupBTeams]]) {
      const games = matches.filter(m => m.group === code);
      const slots = games.flatMap(m => [m.date + ":" + m.home, m.date + ":" + m.away]);
      assert.equal(new Set(slots).size, slots.length);
      assert.equal(ScheduleUtils.completeRoundRobin(teams, games), false);
      games.forEach(m => { m.score = [0, 0]; });
      assert.equal(ScheduleUtils.completeRoundRobin(teams, games), true);
      assert.equal(ScheduleUtils.completeRoundRobin(teams, games.slice(1)), false);
      assert.equal(ScheduleUtils.completeRoundRobin(teams, [games[1], ...games.slice(1)]), false);
    }
  }
}
assert.throws(() => fixtures(7), /至少/);
assert.ok(ScheduleUtils.validateGroups(roster(4), ["b", "c", "d", "e", "f", "g"]));
assert.ok(ScheduleUtils.validateGroups(roster(4), ["b", "c", "d", " 队１ "]));
assert.ok(ScheduleUtils.validateGroups(roster(4), ["b", "c", "d", " B "]));
assert.equal(ScheduleUtils.validateGroups(roster(4), ["b", "c", "d", "e", "f"]), "");
assert.ok(!ScheduleUtils.isMatchDate("2027-02-29", "2027"));
assert.ok(ScheduleUtils.isMatchDate("2028-02-29", "2028"));
assert.ok(!ScheduleUtils.isMatchDate("2026-02-28", "2027"));
const seeds = year => ScheduleUtils.generateKnockoutBracket(year).slice(0, 4).map(m => m.homeSeed + m.awaySeed);
assert.deepEqual(seeds("2026"), ["A1B4", "A3B2", "B1A4", "B3A2"]);
assert.deepEqual(seeds("2027"), ["A1B4", "B2A3", "B1A4", "A2B3"]);

// Load only the public bracket, editor helpers and generation handler into an isolated page mock.
const src = fs.readFileSync(require.resolve("../app.js"), "utf8");
function section(from, to) {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, "Missing fixture module " + from);
  return src.slice(a, b);
}
const state = { ...fixtures(9), currentSeason: "2027", canEdit: true, players: [], scorers: [], cards: [], cardRules: {} };
state.matchSchedule = state.matches.map(m => ({ ...m }));
state.knockoutSchedule = state.knockoutMatches.map(m => ({ ...m }));
const elements = new Map();
function el(id) {
  if (!elements.has(id)) elements.set(id, {
    value: "", textContent: "", innerHTML: "", classList: { toggle() {}, remove() {}, add() {} }, style:{setProperty(){}},
    closest: () => null, querySelector: child => el(id + child), querySelectorAll: () => []
  });
  return elements.get(id);
}
let decision = true, tied = false, clears = 0, saves = 0, generate;
const ctx = vm.createContext({
  ScheduleUtils, Matchday:require("../matchday"), PitchPlan: require("../planner"), DomUtils, state, alert() {}, mustAdmin: () => true,
  window: { confirm: () => decision },
  document: { getElementById: el, querySelector: s => el(s.slice(1)), addEventListener() {} },
  MatchLog: {visible: info => ({live:info?.live})}, Cup: {icon:()=>"",crest:()=>""},
  matchMedia:()=>({matches:false}), scheduleKnockoutArrowDraw() {},
  teamStats: group => state["group" + group + "Teams"].map((team, i) => ({ team, pendingTie: tied && i === 0 })),
  persistChanges: async () => { saves++; return true; },
  clearSuspensionsForTeams: () => { clears++; },
  bindIfExists: (selector, event, callback) => { if (selector === "#generateScheduleBtn") generate = callback; },
  populateTeamSelects() {}, drawKnockoutArrows() {}
});
vm.runInContext([
  fs.readFileSync(require.resolve("../finals.js"), "utf8"),
  section("function isGroupComplete(", "function drawKnockoutArrows("),
  section("function matchDateEditor(", "function renderUpcoming("),
  section("function renderKnockoutInputs(", "function renderScorers("),
  section("function canChangeGroupResults(", "function bindEvents("),
  section('  async function createSchedule(', '  bindIfExists("#resetSeasonBtn"')
].join("\n"), ctx);

function act(m, action, scores = [], date = m.date) {
  const knockout = !m.group;
  const prefix = knockout ? "ko-" : "";
  ["home-", "away-", "pen-home-", "pen-away-"].forEach((name, i) => {
    el(prefix + name + m.id).value = String(scores[i] ?? "");
  });
  el(prefix + "date-" + m.id).value = date || "";
  return ctx.handleFixtureAction({ target: { closest: () => ({ dataset: { action, id: m.id } }) } }, knockout);
}

async function run() {
  const [first] = state.matches;
  const [q1, q2, q3, q4, s1, s2, third, final] = state.knockoutMatches;
  const teams = m => Object.values(ctx.getKnockoutMatchTeams(m.id));
  assert.deepEqual(teams(q1), [null, null]);
  ctx.renderKnockout();
  assert.match(el("cupRoad").innerHTML, /id="qf2-home"[^>]*><span class="road-seed">B2<\/span><span class="ko-team-name">待定</);
  ctx.renderKnockoutInputs();
  assert.ok(!el("knockoutInputList").innerHTML.includes("5月11"));
  assert.ok(el("knockoutInputList").innerHTML.includes("对阵待定"));
  await act(q1, "save-ko", [2, 1]);
  await act(first, "save-match", ["", ""]);
  await act(first, "save-match", [0, ""]);
  await act(first, "save-match", [-1, 3]);
  await act(first, "save-match", [2.1, 3]);
  assert.equal(saves, 0);
  await act(first, "save-match", [0, 0]);
  assert.equal(clears, 1);
  decision = false;
  await act(first, "save-match", [2, 0]);
  await act(first, "clear-match");
  assert.deepEqual([...first.score], [0, 0]);
  decision = true;
  await act(first, "save-match", [2, 0]);
  assert.equal(clears, 1);
  const clash = state.matches.find(m => m.date !== first.date && [m.home, m.away].includes(first.home));
  await act(first, "save-date", [], clash.date);
  await act(first, "save-date", [], "2026-04-02");
  assert.equal(first.date, "2027-03-23");
  await act(first, "save-date", [], "2027-04-02");
  assert.equal(first.date, "2027-04-02");
  assert.equal(state.matchSchedule[0].date, first.date);
  assert.deepEqual([...first.score], [2, 0]);
  await act(q1, "save-ko-date", [], "2027-03-25");
  assert.equal(q1.date, null);
  await act(q1, "save-ko-date", [], "2027-04-05");
  assert.equal(q1.date, "2027-04-05");
  await act(s1, "save-ko-date", [], "2027-04-04");
  assert.equal(s1.date, null);
  state.matches.forEach(m => { m.score = [1, 0]; });
  tied = true;
  // Don't release any quarter-final until both groups have confirmed all four seeds.
  assert.deepEqual(teams(q1), [null, null]);
  await act(q1, "save-ko", [2, 1]);
  assert.equal(q1.score, null);
  tied = false;
  assert.deepEqual(teams(q1), ["队1", "队9"]);
  for (const result of [[0, 0], [1, 1, 3], [1, 1, 2, 2], [1, 1, -1, 3], [1, 1, 2.5, 3], [2, 1, 1, 0]]) {
    await act(q1, "save-ko", result);
    assert.equal(q1.score, null);
  }
  await act(q1, "save-ko", [0, 0, 0, 2]);
  assert.equal(clears, 2);
  await act(q1, "save-ko", [0, 1]);
  assert.equal(clears, 2);
  assert.equal(q1.penalty, null);
  await act(first, "clear-match");
  assert.ok(first.score);
  await act(s1, "save-ko", [3, 2]);
  assert.equal(s1.score, null);
  for (const m of [q2, q3, q4, s1, s2]) await act(m, "save-ko", [1, 0]);
  assert.deepEqual(teams(s1), ["队9", "队7"]);
  assert.deepEqual(teams(s2), ["队6", "队2"]);
  assert.deepEqual(teams(third), ["队7", "队2"]);
  assert.deepEqual(teams(final), ["队9", "队6"]);
  await act(q1, "save-ko", [3, 1]);
  await act(q1, "clear-ko");
  assert.deepEqual([...q1.score], [0, 1]);
  await act(third, "save-ko", [3, 2]);
  await act(s1, "save-ko", [1, 2]);
  assert.deepEqual([...s1.score], [1, 0]);
  await act(final, "save-ko", [3, 3, 3, 4]);
  assert.equal(ctx.getMatchWinner(final).winner, "away");
  ctx.renderKnockout();
  assert.match(el("cupRoad").innerHTML, /id="teamChampion">队6</);
  assert.match(el("cupRoad").innerHTML, /id="teamThirdPlace">队7</);
  assert.match(el("cupRoad").innerHTML, /id="final-home"[^>]*>.*?class="ko-score">3\(3\)</);
  el("teamNamesInputA").value = state.groupATeams.join("\n");
  el("teamNamesInputB").value = state.groupBTeams.join("\n");
  const before = JSON.stringify(state);
  await generate();
  assert.equal(JSON.stringify(state), before);
  state.matches = [];
  state.knockoutMatches = [];
  ctx.renderKnockout();
  assert.match(el("cupRoad").innerHTML, /id="teamChampion">—</);
  assert.match(el("cupRoad").innerHTML, /id="final-home"[^>]*>.*?class="ko-score">—</);
  assert.match(el("cupRoad").innerHTML, /id="qf2-home"[^>]*>.*?class="ko-team-name">待定</);
  state.players = [{ team_name: "队1", player_name: "样例" }];
  el("groupStartDate").value = "2027-12-31";
  await generate();
  assert.equal(state.matches.length, 0);
  el("groupStartDate").value = "2027-03-24";
  await generate();
  assert.equal(state.matches.length, 16);
  assert.equal(state.matches[0].date, "2027-03-24");
  assert.equal(state.players.length, 1);
  assert.equal(state.knockoutMatches.length, 8);
  console.log("Schedule, score entry and advancement tests passed.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
