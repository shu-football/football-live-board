// Run with Playwright available: node tests/draw-browser.js
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const { chromium } = require(process.argv[2] || "playwright");

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", (dialog) => dialog.accept());
    await page.route(/^https?:/, (route) => route.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname, "../draw.html")).href);
    const roster = page.locator("#drawTeamInput");
    const start = page.locator("#startDrawBtn");
    const reset = page.locator("#resetDrawBtn");
    const results = page.locator("#drawResultSection");
    const names = ["上海", "机械", "数学", "化学", "外语", "新闻", "计算机", "Team A", "国际学院"];
    for (const list of ["  \n  ", names.slice(0, 7).join("\n"), names.concat(" ＴＥＡＭa ").join("\n")]) {
      await roster.fill(list);
      assert.ok(await start.isDisabled());
      assert.ok(await results.isHidden());
    }
    assert.match(await page.locator("#drawStatus").innerText(), /重复/);
    await roster.fill(names.join("\n"));
    await start.click();
    assert.ok(await start.isDisabled());
    assert.ok(await reset.isDisabled());
    assert.ok(!(await roster.isEditable()));
    assert.ok(await results.isHidden());
    await results.waitFor({ state: "visible" });
    assert.deepEqual([await page.locator("#slotsA .revealed").count(),await page.locator("#slotsB .revealed").count()].sort(), [4,5]);
    assert.deepEqual((await page.locator(".revealed").allTextContents()).sort(), names.slice().sort());
    assert.ok(await reset.isEnabled());
    assert.ok(await roster.isEditable());
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    assert.ok(await page.locator("#skipAnimation").isChecked());
    await page.setViewportSize({ width: 360, height: 760 });
    const eight = names.slice(0, 7).concat("很长的学院名与 <b> 文字");
    await roster.fill("   \n" + eight.join("\n\n") + "\n");
    await start.click();
    assert.equal(await page.locator("#slotsA .revealed").count(), 4);
    assert.equal(await page.locator("#slotsB .revealed").count(), 4);
    assert.equal(await page.locator(".revealed b").count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
    await page.locator("#exportResultBtn").click();
    assert.match(await page.locator("#manualCopy").inputValue(), /A 组：[\s\S]+B 组：/);
    await page.locator("#redrawBtn").click();
    assert.equal(await page.locator(".revealed").count(), 8);
    assert.ok(await page.locator("#manualCopy").isHidden());
    await reset.click();
    assert.equal(await roster.inputValue(), "");
    assert.equal(await page.locator(".draw-slot").count(), 0);
    assert.ok(await results.isHidden());
    assert.deepEqual(errors, []);
    console.log("Draw browser tests passed.");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
