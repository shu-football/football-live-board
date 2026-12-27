// node tests/board-browser.js <playwright 模块路径> <截图目录>
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require(process.argv[2] || "playwright");

const root = path.resolve(__dirname, "..");
const output = process.argv[3];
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
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp" };
const server = http.createServer(async (req, res) => {
  const file = new URL(req.url, "http://127.0.0.1").pathname.slice(1) || "index.html";
  if (req.method !== "GET" || !files.has(file)) return res.writeHead(404).end();
  try {
    const body = await fs.readFile(path.join(root, file));
    res.writeHead(200, { "Content-Type": types[path.extname(file)], "Cache-Control": "no-store" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});

async function test(page, origin) {
  const errors = [], dialogs = [], overflow = [];
  const $ = selector => page.locator(selector);
  page.setDefaultTimeout(5500);
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => {
    dialogs.push(dialog.message());
    await dialog.accept();
  });
  await page.route("**/*", route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const open = async (suffix, year) => {
    await page.goto(origin + "/" + suffix);
    await page.waitForFunction(y => document.querySelector("#heroYear")?.textContent === y, year);
    assert.equal(await $("#seasonSelector").inputValue(), year);
    assert.equal(await page.evaluate(async () => {
      const art = new Image();
      art.src = document.body.classList.contains("champions") ? "/assets/trophy.webp" : "/assets/kick.webp";
      await art.decode();
      return art.naturalWidth > 1000;
    }), true);
  };
  async function widthCheck(name) {
    const dimensions = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
    if (dimensions[1] > dimensions[0] + 1) overflow.push([name, ...dimensions]);
  }
  async function views(year) {
    for (const [width, height] of [[1440, 960], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await $('.tab-btn[data-tab="standings"]').click();
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      if (output) await page.screenshot({ path: path.join(output, year + "-" + width + ".png"), fullPage: true });
      for (const tab of ["standings", "fixtures", "knockout", "scorers", "cards", "media"]) {
        const button = $('.tab-btn[data-tab="' + tab + '"]');
        await button.click();
        assert.equal(await button.getAttribute("aria-pressed"), "true");
        assert.ok(await $("#panel-" + tab).isVisible(), tab);
        assert.equal(await $(".tab-panel:visible").count(), 1);
        await widthCheck(year + "-" + tab);
      }
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    await $('.tab-btn[data-tab="standings"]').click();
  }

  await open("", "2026");
  assert.match(await $("#modeBadge").textContent(), /只读/);
  assert.equal(await $(".team-link").count(), 14);
  const previous = await $("#panel-standings tbody").allTextContents();
  await $("#adminToggle").click();
  assert.ok(await $("#generateScheduleBtn").isHidden());
  assert.equal(await $('[data-action="save-match"]').count(), 0);
  await $("#adminToggle").click();
  await views("2026");

  await open("?demo=1&season=2027", "2027");
  await $("#adminToggle").click();
  assert.equal(await $(".team-link").count(), 0);
  await $("#teamNamesInputA").fill("机自\n材料\n计算机\n悉商\n力工");
  await $("#teamNamesInputB").fill("理学院\n中欧\n文法体\n未来技术");
  await $("#groupStartDate").fill("2027-03-23");
  assert.match(await $("#scheduleEstimate").textContent(), /9 队.*16 场.*24 场/);
  await $("#generateScheduleBtn").click();
  await $("#matchInputList .match-row").first().waitFor();
  assert.match(dialogs.shift(), /16 场小组赛/);
  assert.equal(await $("#matchInputList .match-row").count(), 16);
  assert.equal(await $("#knockoutInputList .match-row").count(), 8);
  assert.equal(await $("#tableA .team-link").count(), 5);
  assert.equal(await $("#tableB .team-link").count(), 4);
  const id = await $('#matchInputList [data-action="save-match"]').first().getAttribute("data-id");
  const action = op => $('[data-action="' + op + '"][data-id="' + id + '"]');
  const home = $("#home-" + id), away = $("#away-" + id), date = $("#date-" + id);
  assert.equal(await date.inputValue(), "2027-03-23");
  await action("save-match").click();
  assert.match(dialogs.shift(), /完整比分/);
  assert.ok(await action("clear-match").isDisabled());
  await home.fill("2");
  await action("save-match").click();
  assert.match(dialogs.shift(), /完整比分/);
  await away.fill("0");
  await action("save-match").click();
  await $("#matchInputList .tag-played").waitFor();
  await date.fill("2027-03-24");
  await action("save-date").click();
  await $("#generateScheduleBtn").click();
  assert.match(dialogs.shift(), /已有比赛记录/);
  const checkSaved = async () => {
    assert.equal(await home.inputValue(), "2");
    assert.equal(await away.inputValue(), "0");
    assert.equal(await date.inputValue(), "2027-03-24");
    assert.equal(await $("#matchInputList .tag-played").count(), 1);
    assert.equal(await $("#tableA tbody tr").first().locator("td").last().textContent(), "3");
  };
  await checkSaved();
  await page.setViewportSize({ width: 390, height: 844 });
  await widthCheck("2027-admin");
  await $("#adminToggle").click();
  await $("#seasonSelector").selectOption("2026");
  assert.deepEqual(await $("#panel-standings tbody").allTextContents(), previous);
  await $("#seasonSelector").selectOption("2027");
  await checkSaved();
  await page.reload();
  await $("#tableA .team-link").first().waitFor();
  await checkSaved();
  await views("2027");
  const team = $("#tableA .team-link").first();
  const winner = await team.textContent();
  await team.click();
  assert.ok(await $("#panel-fixtures").isVisible());
  assert.equal(await $("#teamFilter").inputValue(), winner);
  assert.equal(await $("#fixtures .fixture").count(), 4);
  assert.ok((await $("#fixtures .fixture").allTextContents()).every(row => row.includes(winner)));
  await $("#statusFilter").selectOption("played");
  assert.equal(await $("#fixtures .fixture").count(), 1);
  assert.match(await $("#fixtures .fixture").innerText(), /2\s*:\s*0/);
  assert.match(await $("#fixtures h3").innerText(), /3月24日/);
  assert.deepEqual(dialogs, []);
  assert.deepEqual(errors, []);
  assert.deepEqual(overflow, [], "页面横向溢出（栏目、屏宽、页面宽）：" + JSON.stringify(overflow));
  console.log("Board browser tests passed: read-only 2026, 9-team 2027, scores, reschedule, season isolation, tabs, filters and responsive layout.");
}

(async () => {
  if (output) await fs.mkdir(output, { recursive: true });
  await new Promise((resolve, reject) => server.on("error", reject).listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const page = await browser.newPage({ reducedMotion: "reduce", serviceWorkers: "block", timezoneId: "Asia/Shanghai" });
    await test(page, "http://127.0.0.1:" + server.address().port);
  } finally {
    server.close();
    server.closeAllConnections();
    await browser?.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
