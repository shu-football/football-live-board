// node tests/tournament-browser.js <playwright 模块路径>
// 独立浏览器上下文；用本地静态文件直接响应，所有真实网络请求均被拦截。
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.argv[2] || "playwright");
const site = "http://127.0.0.1";
const files = new Set(["index.html", "styles.css", "app.js", "dom-utils.js", "schedule-utils.js",
  "staff-invites.js", "staff-invites.css",
  "matchday.css", "matchday.js", "recovery.js",
  "spectator.css", "spectator.js",
  "cup.js", "cup.css", "assets/trophy.webp", "assets/kick.webp",
  "season-stats.js", "match-log.js", "score-feed.js", "assets/finals.webp",
  "finals.css", "finals.js",
  "posters.js",
  "planner.js",
  "roster.js",
  "player-pool.js", "cloud-sync.js", "rankings.js", "match-centre.js", "assets/sufa-logo.png", "assets/hero.svg"]);

async function test(page) {
  const dialogs = [], errors = [];
  const $ = selector => page.locator(selector);
  page.setDefaultTimeout(5000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => {
    dialogs.push(dialog.message());
    await dialog.accept();
  });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const filename = url.pathname.slice(1) || "index.html";
    if (url.origin !== site || !files.has(filename)) return route.abort();
    return route.fulfill({ path: path.resolve(__dirname, "..", filename) });
  });
  await page.goto(site + "/?demo=1&season=2027");
  await $("#adminToggle").click();
  const groupA = ["橙杉", "蓝桉", "青藤", "白桦"];
  const groupB = ["山川", "江河", "湖海", "星辰"];
  await $("#teamNamesInputA").fill(groupA.join("\n"));
  await $("#teamNamesInputB").fill(groupB.join("\n"));
  await $("#groupStartDate").fill("2027-03-23");
  await $("#generateScheduleBtn").click();
  assert.match(dialogs.shift(), /12 场小组赛/);
  const action = (op, id) => $('[data-action="' + op + '"][data-id="' + id + '"]');
  const checkControls = async (op, count) => {
    assert.equal(await $('[data-action="' + op + '"]:visible').count(), count, op);
  };
  await page.setViewportSize({ width: 390, height: 844 });
  for (const op of ["save-match", "clear-match", "save-date"]) await checkControls(op, 12);
  for (const op of ["save-ko", "clear-ko", "save-ko-date"]) await checkControls(op, 8);
  for (const list of ["#matchInputList", "#knockoutInputList"]) {
    assert.ok(await $(list).evaluate(el => el.scrollWidth <= el.clientWidth + 1), list + " 操作按钮超出手机视口");
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  const rows = $("#matchInputList .match-row");
  for (let i = 0; i < 12; i++) {
    const row = rows.nth(i);
    const id = await row.locator('[data-action="save-match"]').getAttribute("data-id");
    const [home, away] = (await row.locator("div").filter({ hasText: / vs / }).innerText()).split(" vs ");
    const teams = groupA.includes(home) ? groupA : groupB;
    const h = teams.indexOf(home), a = teams.indexOf(away);
    assert.ok(h >= 0 && a >= 0 && a !== h);
    // A2、A3 相互战平且其余比分完全相同，其他比赛依名单先后决出胜负。
    const tie = teams === groupA && [1, 2].includes(h) && [1, 2].includes(a);
    await $("#home-" + id).fill(!tie && h < a ? "1" : "0");
    await $("#away-" + id).fill(!tie && a < h ? "1" : "0");
    await action("save-match", id).click();
    assert.equal(await $("#matchInputList .tag-played").count(), i + 1);
  }
  assert.deepEqual(await $("#tableA tbody td:first-child").allTextContents(), ["1", "待定", "待定", "4"]);
  assert.equal(await $("#tiePanel form").count(), 1);
  const unresolved = await $('[data-action="save-ko"]:enabled').count();
  const choose = async (left, right) => {
    const selects = $("#tiePanel select");
    await selects.nth(0).selectOption(left);
    await selects.nth(1).selectOption(right);
    await $("#tiePanel form button").click();
  };
  await choose("青藤", "青藤");
  assert.match(dialogs.shift(), /不同的名次/);
  await choose("青藤", "蓝桉");
  assert.match(dialogs.shift(), /确认/);
  const orderedA = ["橙杉", "青藤", "蓝桉", "白桦"];
  assert.deepEqual(await $("#tableA .team-link").allTextContents(), orderedA);
  assert.deepEqual(await $("#tableB .team-link").allTextContents(), groupB);
  assert.equal(await $('[data-action="save-ko"]:enabled').count(), 4);
  const pair = async (round, expected) => {
    const sides = await $("#" + round + "-home .ko-team-name, #" + round + "-away .ko-team-name").allTextContents();
    assert.deepEqual(sides, expected, round);
  };
  await pair("qf1", ["橙杉", "星辰"]);
  await pair("qf2", ["江河", "蓝桉"]);
  await pair("qf3", ["山川", "白桦"]);
  await pair("qf4", ["青藤", "湖海"]);
  async function record(round, h, a, ph = "", pa = "") {
    const id = "2027-" + round;
    const save = action("save-ko", id);
    assert.ok(await save.isEnabled(), "比赛尚未开放：" + round);
    for (const [field, value] of [["home", h], ["away", a], ["pen-home", ph], ["pen-away", pa]]) {
      await $("#ko-" + field + "-" + id).fill(String(value));
    }
    await save.click();
  }
  await record("QF1", 1, 1);
  assert.match(dialogs.shift(), /点球/);
  await record("QF1", 1, 1, 4, 4);
  assert.match(dialogs.shift(), /点球/);
  await record("QF1", 2, 1, 4, 3);
  assert.match(dialogs.shift(), /清空点球/);
  assert.equal(await $("#knockoutInputList .tag-played").count(), 0);
  await record("QF1", 1, 1, 4, 5);
  assert.equal(await $("#qf1-away .ko-score").textContent(), "1(5)");
  assert.equal(await $('#matchInputList [data-action="save-match"]:enabled').count(), 0);
  assert.equal(await $("#tiePanel form").count(), 0);
  await $("#resetResultsBtn").click();
  assert.match(dialogs.shift(), /淘汰赛已有比分/);
  assert.equal(await $("#matchInputList .tag-played").count(), 12);
  await record("QF2", 2, 0);
  await record("QF3", 1, 0);
  await record("QF4", 2, 3);
  await pair("sf1", ["星辰", "江河"]);
  await pair("sf2", ["山川", "湖海"]);
  await record("SF1", 0, 1);
  await record("SF2", 3, 2);
  await pair("third", ["星辰", "湖海"]);
  await pair("final", ["江河", "山川"]);
  await record("Third", 0, 0, 3, 4);
  await record("Final", 2, 1);
  const verify = async () => {
    assert.equal(await $("#teamChampion").textContent(), "江河");
    assert.equal(await $("#teamThirdPlace").textContent(), "湖海");
    assert.equal(await $("#third-away .ko-score").textContent(), "0(4)");
    assert.equal(await $("#knockoutInputList .tag-played").count(), 8);
    assert.deepEqual(await $("#tableA .team-link").allTextContents(), orderedA);
    assert.match(await $("#seasonMetrics").textContent(), /20\s*\/\s*20.*已完赛/);
  };
  await verify();
  await action("clear-ko", "2027-SF1").click();
  assert.match(dialogs.shift(), /后续比赛已有比分/);
  await verify();
  await $("#seasonSelector").selectOption("2026");
  assert.equal(await $("#teamChampion").textContent(), "—");
  await $("#seasonSelector").selectOption("2027");
  await verify();
  await page.reload();
  await $("#tableA .team-link").first().waitFor();
  await verify();
  await $("#adminToggle").click();
  for (const op of ["save-ko", "clear-ko", "save-ko-date"]) await checkControls(op, 8);
  assert.deepEqual(dialogs, []);
  assert.deepEqual(errors, []);
  assert.equal(unresolved, 0, "尚有未确认的八强名次时不得提前录入淘汰赛，否则将锁死名次确认。");
  console.log("Tournament browser tests passed: 8 teams, 12 group + 8 knockout games, ties, penalties, medals, locks and persistence.");
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce", serviceWorkers: "block", timezoneId: "Asia/Shanghai" });
    await test(page);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
