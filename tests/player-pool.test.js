const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const PlayerPool = require("../player-pool.js");
const DomUtils = require("../dom-utils.js");

test("paste: header, alternate column order and non-jersey identifiers", () => {
  const rows = PlayerPool.parsePastedText([
    "学院杯参赛名单",
    "序号\t姓名\t学院\t球衣号码\t学号\t联系电话\t身份证号\t球队名称",
    "1\t甲\t学院甲\t0\t23000001\t10000000001\t100000000000000001\t甲队",
    "2\t乙\t学院甲\t９号\t23000002\t10000000002\t100000000000000002\t乙队",
    "序号\t姓名\t学院\t学号",
    "3\t丙\t学院乙\t23000003"
  ].join("\r\n"));
  assert.deepEqual(rows, [
    { name: "甲", number: 0, team: "甲队" },
    { name: "乙", number: 9, team: "乙队" },
    { name: "丙", number: null, team: "学院乙" }
  ]);
  assert.deepEqual(PlayerPool.parsePastedText("姓名\t学号\t联系电话\n甲\t22000001\t10000000001"), []);
  assert.deepEqual(PlayerPool.parsePastedText("姓名\t号码\t球队\n姓名\t号码\t球队"), []);
  assert.deepEqual(PlayerPool.parsePastedText("No.\tName\tJersey No.\tTeam\n1\tGeorge\t0\tABC"), [
    { name: "George", number: 0, team: "ABC" }
  ]);
});

test("paste: two or three fields, empty numbers, CSV quoting and no header", () => {
  assert.deepEqual(PlayerPool.parsePastedText('姓名,号码,球队\n"Alex, Jr.",0,"A team"\n甲,,机自\n乙,24123456,计算机'), [
    { name: "Alex, Jr.", number: 0, team: "A team" },
    { name: "甲", number: null, team: "机自" },
    { name: "乙", number: null, team: "计算机" }
  ]);
  assert.deepEqual(PlayerPool.parsePastedText("甲\t数学\n乙  12  英语\n丙 0 法学\n丁\t8\n戊\t\t足球队"), [
    { name: "甲", number: null, team: "数学" },
    { name: "乙", number: 12, team: "英语" },
    { name: "丙", number: 0, team: "法学" },
    { name: "戊", number: null, team: "足球队" }
  ]);
});

test("Excel adapter: numeric zero, repeated team label, nulls, row above header", async t => {
  const fake = { arrayBuffer: async () => new ArrayBuffer(0) };
  global.XLSX = {
    read: () => ({ SheetNames: ["名单"], Sheets: { 名单: {} } }),
    utils: { sheet_to_json: () => [
      ["足球比赛", "", "报名人数"],
      ["球队", "姓名", "球衣号", "学号"],
      ["甲队", "甲", 0, 23000001],
      ["甲队", "乙", null, 23000002],
      ["甲队", null, 6, 23000003]
    ] }
  };
  t.after(() => { delete global.XLSX; });
  assert.deepEqual(await PlayerPool.parseExcelFile(fake), [
    { name: "甲", number: 0, team: "甲队" },
    { name: "乙", number: null, team: "甲队" }
  ]);
});

test("team/name duplicates never replace previous numbers, including zero", () => {
  const state = { players: [] };
  assert.equal(PlayerPool.add(state, " 甲 ", 0, " 一队 ").jersey_number, 0);
  assert.equal(PlayerPool.add(state, "甲", 7, "一队"), null);
  assert.equal(PlayerPool.add(state, "甲", 7, "二队").jersey_number, 7);
  assert.equal(PlayerPool.add(state, "乙", "24000001", "二队").jersey_number, null);
  assert.equal(state.players.length, 3);
  assert.equal(state.players[0].jersey_number, 0);
});

function page() {
  const src = fs.readFileSync(require.resolve("../app.js"), "utf8");
  const elements = new Map();
  const events = {};
  const field = selector => {
    if (!elements.has(selector)) elements.set(selector, {
      value: "", dataset: {}, focus() {}, classList: { add() {}, remove() {} },
      addEventListener: (type, handler) => { events[selector + ":" + type] = handler; }
    });
    return elements.get(selector);
  };
  const state = { players: [], currentSeason: "2027", groupATeams: ["甲队"], groupBTeams: ["乙队"] };
  let accepts = true, successes = true, saves = 0;
  const ctx = vm.createContext({
    document: { querySelector: field }, window: { confirm: () => accepts },
    state, DomUtils, PlayerPool: { ...PlayerPool, render() {} }, seasonRequest: 1,
    mustAdmin: () => true, alert() {}, persistChanges: async () => { saves++; return successes; },
    bindIfExists: (selector, type, handler) => { events[selector + ":" + type] = handler; }
  });
  vm.runInContext(src.slice(src.indexOf("function renderPlayerPool()"), src.indexOf("function renderCardRulesUI()")) +
    src.slice(src.indexOf('  bindIfExists("#playerForm"'), src.indexOf("  // --- Season config events ---")), ctx);
  return { ctx, events, field, state, cancel: () => { accepts = false; }, fail: () => { successes = false; }, saves: () => saves };
}

test("all three input paths count additions only and retain the selected team until season switch", async () => {
  const { ctx, events, state, field, saves } = page();
  ctx.renderPlayerPool();
  field("#newPlayerTeam").value = "甲队";
  field("#newPlayerName").value = "甲";
  field("#newPlayerNumber").value = "0";
  await events["#playerForm:submit"]({ preventDefault() {} });
  ctx.renderPlayerPool();
  assert.equal(field("#newPlayerTeam").value, "甲队");
  assert.equal(state.players[0].jersey_number, 0);
  field("#pastePlayersInput").value = "甲\t11\t甲队\n乙\t00\t乙队";
  await events["#parsePastePlayersBtn:click"]();
  assert.match(field("#playerPoolResult").textContent, /新增 1.*跳过 1/);
  ctx.PlayerPool.parseExcelFile = async file => [{ name: file.name.slice(0, 1), team: "甲队", number: 0 }];
  await events["#excelFileInput:change"]({ target: { files: [{ name: "丙.xlsx" }] } });
  await events["#excelDropZone:drop"]({ preventDefault() {}, dataTransfer: { files: [{ name: "丁.xls" }] } });
  assert.equal(saves(), 4);
  assert.deepEqual(state.players.map(p => p.jersey_number), [0, 0, 0, 0]);
  assert.equal(await ctx.importPlayers("甲\t01\t甲队"), false);
  assert.equal(saves(), 4);
  state.currentSeason = "2028";
  field("#newPlayerName").value = "旧赛季";
  ctx.renderPlayerPool();
  assert.equal(field("#newPlayerName").value, "");
  assert.equal(field("#newPlayerTeam").value, "");
});

test("individual and batch removals require confirmation and only affect the selected players", async () => {
  const { state, events, saves, cancel } = page();
  const p = PlayerPool.add(state, "甲", 0, "甲队");
  PlayerPool.add(state, "乙", 1, "乙队");
  const remove = () => events["#playersTable:click"]({
    target: { closest: () => ({ dataset: { action: "remove-player", id: p.id } }) }
  });
  await remove();
  assert.equal(state.players.length, 1);
  assert.equal(state.players[0].player_name, "乙");
  assert.equal(saves(), 1);
  cancel();
  await events["#clearPlayersBtn:click"]();
  assert.equal(state.players.length, 1);
  assert.equal(saves(), 1);
});

test("cancel, failed saves and late-file reads do not claim success or write into another season", async () => {
  const first = page();
  first.cancel();
  assert.equal(await first.ctx.importPlayers("甲\t10\t甲队"), false);
  assert.equal(first.saves(), 0);
  const second = page();
  second.fail();
  second.field("#pastePlayersInput").value = "甲\t10\t甲队";
  await second.events["#parsePastePlayersBtn:click"]();
  assert.match(second.field("#playerPoolResult").textContent, /未确认/);
  assert.notEqual(second.field("#pastePlayersInput").value, "");
  const third = page();
  third.ctx.PlayerPool.parseExcelFile = async () => {
    third.ctx.seasonRequest++;
    return [{ name: "甲", number: 1, team: "甲队" }];
  };
  assert.equal(await third.ctx.importPlayers({ name: "名单.xlsx" }), false);
  assert.equal(third.saves(), 0);
  assert.equal(third.state.players.length, 0);
});
