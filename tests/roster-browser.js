// Optional private, read-only multi-team sample. No roster, screenshots, account data or paths in output.
const assert = require("node:assert/strict");
const XLSX = require("xlsx");
const run = require("./local-site");
let stage="read";
const file=process.argv[3];
async function test(page,$,alerts) {
  const book=XLSX.readFile(file,{cellFormula:false,cellHTML:false});
  // Independent reference for the team's standard 序号/姓名/学号/.../球衣号码 template.
  const wanted=[],privateCells=new Set();
  for(const team of book.SheetNames) {
    const sheet=book.Sheets[team];
    for(let i=1;i<=XLSX.utils.decode_range(sheet["!ref"]).e.r+1;i++){
      const v=col=>String(sheet[col+i]?.v??"").trim();
      if(!v("B")||v("B")==="姓名"||!v("E")) continue;
      wanted.push(JSON.stringify([team.trim(),v("B"),Number(v("E").normalize("NFKC").replace(/号$/,""))]));
      for(const col of ["C","D"]) if(v(col).length>5) privateCells.add(v(col));
    }
  }
  const samples=book.SheetNames.length, teams=Math.min(samples,Number(process.argv[4])||15);
  const all=wanted.slice();
  const selected=book.SheetNames.slice(0,teams).map(t=>t.trim());
  const total=all.filter(x=>selected.includes(JSON.parse(x)[0])).length;
  const upload=async()=>{
    await $("#excelFileInput").setInputFiles(file);
    await $("#reviewCount").waitFor();
    assert.equal(await $(".roster-names label").count(),samples);
    assert.equal(await $("#reviewList p").count(),all.length);
    if(samples>16) assert.ok(await $("#confirmRoster").isDisabled());
    for(let i=teams;i<samples;i++) await $(".include-team").nth(i).uncheck();
  };
  stage="cancel";
  await upload();
  assert.equal(await page.evaluate(()=>state.players.length),0);
  await $(".roster-review [data-close]").click();
  await $("#reviewCount").waitFor({state:"detached"});
  assert.equal(await page.evaluate(()=>state.players.length),0);
  wanted.splice(0,wanted.length,...all.filter(x=>selected.includes(JSON.parse(x)[0])));
  stage="import";
  await upload();
  await $("#confirmRoster").click();
  await page.waitForFunction(n=>state.players.length===n,total);
  assert.equal(await $("#playersTable tbody tr").count(),total);
  const verify=async()=>{
    const result=await page.evaluate(()=>({
      rows:state.players.map(p=>JSON.stringify([p.team_name,p.player_name,p.jersey_number])),
      keys:PlayerPool.toCloudRows(state).every(p=>Object.keys(p).sort().join()==="id,jersey_number,player_name,season,team_name"),
      saved:JSON.stringify([localStorage,sessionStorage])
    }));
    assert.ok(JSON.stringify(wanted.sort())===JSON.stringify(result.rows.sort()),"row mismatch");
    assert.ok(result.keys && ![...privateCells].some(c=>result.saved.includes(c)),"private fields found");
  };
  await verify();
  stage="reload";
  await page.reload();
  await $("#adminToggle").click();
  await verify();
  stage="reimport";
  await upload();
  assert.ok(await $("#confirmRoster").isDisabled());
  await $(".roster-review [data-close]").click();
  await $("#reviewCount").waitFor({state:"detached"});
  await verify();
  stage="draw";
  await $("#rosterActions button").click();
  await $("#drawTeamInput").waitFor();
  await page.waitForFunction(()=>!document.querySelector("#startDrawBtn").disabled);
  const names=await $("#drawTeamInput").inputValue();
  assert.equal(names.split("\n").length,teams);
  assert.ok(await page.evaluate(()=>Object.keys(JSON.parse(sessionStorage.getItem("sufa:draw:2027"))).join()==="teams"));
  await $("#skipAnimation").check();
  await $("#startDrawBtn").click();
  await $("#returnGroups").click();
  stage="return";
  await $("#previewPlan").waitFor();
  const a=(await $("#teamNamesInputA").inputValue()).split("\n").length;
  const b=(await $("#teamNamesInputB").inputValue()).split("\n").length;
  assert.equal(a+b,teams);
  const count=(a*(a-1)+b*(b-1))/2;
  stage="plan";
  await $("#groupStartDate").fill("2027-03-22");
  await $("#planBlocked").fill("2027-03-24");
  await $("#previewPlan").click();
  await $("#confirmPlan").waitFor();
  assert.equal(await $(".plan-scroll tbody tr").count(),count+8);
  assert.equal(await page.evaluate(()=>state.matches.length),0);
  await $("#confirmPlan").click();
  await page.waitForFunction(n=>state.matches.length===n,count);
  await page.reload();
  await page.waitForFunction(n=>state.matches.length===n,count);
  await verify();
  stage="integrity";
  assert.ok(await page.evaluate(()=>{
    const list=MatchCentre.games();
    return list.every(m=>m.venue && m.time && m.date!=="2027-03-24" && !m.played)
      && new Set(list.map(m=>JSON.stringify([m.date,m.time,m.venue]))).size===list.length;
  }));
  assert.equal(alerts.length,0);
  console.log({samples,parsed:all.length,teams,total,checked:"all selected rows, fields, cap, cancel, storage, retry, draw, planning",groupGames:count,knockout:8});
}
run(test).catch(error=>{
  console.error(stage,error.name,error.stack?.split("\n").filter(t=>t.includes("roster-browser.js:")).map(t=>t.split("roster-browser.js:")[1]));
  process.exitCode=1;
});
