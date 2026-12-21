const test=require("node:test");
const assert=require("node:assert/strict");
const Draw=require("../draw-engine");
const Schedule=require("../schedule-utils");
const Plan=require("../planner");
const Pool=require("../player-pool");
const teams=n=>Array.from({length:n},(_,i)=>"队"+(i+1));
const opts={start:"2027-03-22",end:"2027-06-30",days:[1,3,5],blocked:["2027-03-24","2027-04-05"],fields:["北一","北二"],times:["17:00"],gap:1};
for(let n=8;n<=16;n++) test("draw and schedule "+n+" teams",()=>{
  for(const mode of ["captain","quick","physical"]){
    for(const larger of ["A","B"]) {
      const list=teams(n);
      const s=Draw.start(list,mode,larger);
      if(mode==="physical") assert.equal(s.a,larger==="A"?Math.ceil(n/2):Math.floor(n/2));
      for(const t of list) {
        assert.equal(Draw.groups(s),null);
        const ticket=Draw.remaining(s).at(-1);
        Draw.pick(s,t,mode==="physical"?ticket:undefined);
        assert.throws(()=>Draw.pick(s,t));
        assert.ok(Draw.valid(JSON.parse(JSON.stringify(s))));
      }
      const {groupA:a,groupB:b}=Draw.groups(s);
      assert.deepEqual([...a,...b].sort(),list.sort());
      const {matches,ko,fixtures}=Plan.plan("2027",a,b,opts);
      const all=matches.concat(ko);
      assert.equal(all.length,[20,24,28,33,38,44,50,57,64][n-8]);
      assert.equal(ko.length,8);
      assert.equal(new Set(all.map(m=>m.id)).size,all.length);
      assert.equal(new Set(all.map(m=>JSON.stringify([m.date,fixtures[m.id]]))).size,all.length);
      assert.ok(all.every(m=>m.date<=opts.end && m.date>=opts.start && opts.days.includes(new Date(m.date).getUTCDay()) && !opts.blocked.includes(m.date)));
      assert.equal(new Set(matches.map(m=>[m.home,m.away].sort().join("/"))).size,matches.length);
      for(const group of [a,b]) {
        for(const t of group) {
          const fixturesForTeam=matches.filter(m=>[m.home,m.away].includes(t));
          assert.equal(fixturesForTeam.length,group.length-1);
          assert.equal(new Set(fixturesForTeam.map(m=>m.round)).size,group.length-1);
          for(let i=1;i<fixturesForTeam.length;i++){
            assert.ok((Date.parse(fixturesForTeam[i].date)-Date.parse(fixturesForTeam[i-1].date))/86400000>opts.gap);
          }
        }
      }
      assert.ok(ko[0].date>matches.at(-1).date);
      for(const m of all){
        const {time,venue}=fixtures[m.id];
        assert.equal(Plan.checkSlot(all,fixtures,m.id,m.date,time,venue,1),"");
      }
    }
  }
});
test("physical choices, invalid slots, invalid drafts, duplicate and excess teams rejected",()=>{
  assert.throws(()=>Draw.start(teams(7),"captain"));
  assert.throws(()=>Draw.start(teams(17),"captain"));
  assert.throws(()=>Draw.start([...teams(8),"队１"],"physical"));
  assert.throws(()=>Draw.pick(Draw.start(teams(8),"captain"),"队1","A1"));
  const s=Draw.start(teams(8),"physical");
  Draw.pick(s,"队1","A1");
  assert.throws(()=>Draw.pick(s,"队2","A1"));
  assert.throws(()=>Draw.pick(s,"队2","A5"));
  assert.equal(Draw.valid({...s,records:s.records.concat(s.records)}),false);
  assert.equal(Draw.valid({...s,a:9}),false);
});
test("planning identifies invalid inputs and venue conflicts",()=>{
  const a=teams(8).slice(0,4),b=teams(8).slice(4);
  for(const invalid of [{days:[]},{fields:["A","Ａ"]},{times:["24:00"]},{times:["12:00","12:00"]},
    {end:"2027-03-23"},{start:"2027-06-31"},{blocked:["2026-12-03"]},{gap:-1},{days:[1,7]}]) {
    assert.throws(()=>Plan.plan("2027",a,b,{...opts,...invalid}));
  }
  const {matches,fixtures}=Plan.plan("2027",a,b,opts);
  const second=matches[1],other=fixtures[second.id];
  assert.ok(Plan.checkSlot(matches,fixtures,matches[0].id,second.date,other.time,other.venue));
  assert.match(Schedule.sizeSummary(7,7),/A、B 组每轮轮空/);
});

test("workbook: team tabs, consolidated table, warnings, hidden sheets and transient identifiers", async t=>{
  const sheets={
    总表:[["队伍名称","姓名","学号","联系电话","球衣号"],["甲队","示例甲","TEST0001","TEST-TEL","０９号"],
      ["","示例乙","TEST0002","","100"],[],["","示例丙","TEST0003","","7"]],
    乙队:[["姓名","学院","学号","球衣号码"],["示例甲","某学院","TEST0001","不详"]],
    工作表1:[["队名：丙队"],["球员名字","学号","序号"],["示例丁","TEST0004","1"]],
    隐藏表:[["姓名","号码"],["不可见","12"]]
  };
  const wb={SheetNames:Object.keys(sheets),Sheets:sheets,Workbook:{Sheets:[{},{},{},{Hidden:1}]}};
  t.after(()=>{delete global.XLSX;});
  global.XLSX={read:()=>wb,utils:{sheet_to_json:s=>s}};
  const file={arrayBuffer:async()=>new ArrayBuffer(0)};
  const review=await Pool.parseExcelFile(file,true);
  assert.deepEqual(review.entries.map(e=>[e.team,e.number]),[["甲队",9],["甲队",100],["乙队",null],["丙队",null]]);
  assert.equal(review.entries[0].tag,review.entries[2].tag);
  assert.match(review.entries[2].issue,/号码/);
  assert.doesNotMatch(JSON.stringify(review),/TEST|不可见/);
  for(const text of ["沿用","缺有效队名","隐藏"]) assert.ok(review.notes.some(n=>n.includes(text)));
  const result=await Pool.parseExcelFile(file);
  assert.ok(result.every(row=>Object.keys(row).sort().join(",")==="name,number,team"));
  wb.SheetNames=[];
  await assert.rejects(()=>Pool.parseExcelFile(file),/没有工作表/);
});
