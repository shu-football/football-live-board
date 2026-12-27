const test=require("node:test");
const assert=require("node:assert/strict");
const Sync=require("../cloud-sync");
const Matchday=require("../matchday");
const Recovery=require("../recovery");
const Schedule=require("../schedule-utils");

function fixture(n=10) {
  const data=Schedule.generateSeasonConfig(Array.from({length:n},(_,i)=>"院"+i),"2027","2027-03-22");
  return Sync.buildSeasonSnapshot({...data,currentSeason:"2027",players:[],cards:[],scorers:[],
    cardRules:{yellowThreshold:3,fixtures:{},minRestDays:1}});
}

// A shared, in-memory database. Conditional updates really compare revisions;
// two clients can read the same old revision before the first claim arrives.
function server(base) {
  const db=structuredClone(base),writes=[];
  return {db,writes,from(name) {
    let revision,change;
    const q={
      select(){return q;},eq(k,v){if(k==="updated_at") revision=v;return q;},
      update(next){change=next;return q;},
      async maybeSingle(){
        if(change) {
          if(db.seasonConfig.updated_at!==revision) return {data:null};
          db.seasonConfig=structuredClone(change);
          writes.push([name,change.updated_at]);
        }
        return {data:structuredClone(db.seasonConfig)};
      },
      then(resolve){return resolve({data:structuredClone(db.tables[name]),count:db.tables[name].length});},
      async upsert(rows) {
        assert.ok(db.seasonConfig.card_rules._pendingUntil);
        for (const row of rows) {
          writes.push([name,row.id]);
          const old=db.tables[name].find(r=>r.id===row.id);
          assert.ok(old);
          Object.assign(old,structuredClone(row));
        }
        return {error:null};
      }
    };
    return q;
  }};
}
function score(s,i,a,b,table="matches") {
  const m=s.tables[table][i];
  m.home_score=a;
  m.away_score=b;
  return m.id;
}
test("simultaneous official scores on independent pitches survive a lost claim and another save",async()=>{
  const base=fixture(),db=server(base);
  const first=structuredClone(base), second=structuredClone(base);
  const x=score(first,0,2,0), y=score(second,1,1,1);
  await Promise.all([Sync.saveSeasonSnapshot(db,first,base,x),Sync.saveSeasonSnapshot(db,second,base,y)]);
  assert.equal(db.db.tables.matches[0].home_score,2);
  assert.equal(db.db.tables.matches[1].away_score,1);
  assert.equal(db.db.seasonConfig.card_rules._pendingUntil,undefined);
  const winner=second.seasonConfig.updated_at===db.db.seasonConfig.updated_at?second:first;
  assert.deepEqual(winner,db.db);
  const again=structuredClone(winner);
  score(again,1,3,1);
  await Sync.saveSeasonSnapshot(db,again,winner,y);
  assert.equal(db.db.tables.matches[0].home_score,2);
  assert.deepEqual(db.writes.filter(([t])=>t==="matches").map(x=>x[1]).sort(),[x,y,y].sort());
});
test("competing results for the same match do not overwrite the first report",async()=>{
  const base=fixture(),db=server(base),a=structuredClone(base),b=structuredClone(base);
  const id=score(a,0,3,1);
  score(b,0,2,1);
  await Sync.saveSeasonSnapshot(db,a,base,id);
  const before=structuredClone(db.writes);
  await assert.rejects(Sync.saveSeasonSnapshot(db,b,base,id),e=>{
    assert.equal(e.code,"SEASON_CONFLICT");
    assert.match(e.message,/云端 3:1，本次 2:1/);
    assert.deepEqual(e.current,db.db);
    return true;
  });
  assert.deepEqual(db.writes,before);
});
test("two game logs merge; cannot accidentally wipe another editor's notes",async()=>{
  const base=fixture(),db=server(base),a=structuredClone(base),b=structuredClone(base);
  const [x,y]=base.tables.matches.map(m=>m.id);
  const note={live:{phase:"下半场",score:[1,0]},events:[{minute:23,side:"home",player:"队员",type:"goal"}]};
  a.seasonConfig.card_rules.fixtures[x]=note;
  b.seasonConfig.card_rules.fixtures[y]={live:{phase:"上半场",score:[0,0]}};
  await Sync.saveSeasonSnapshot(db,a,base,x);
  await Sync.saveSeasonSnapshot(db,b,base,y);
  assert.deepEqual(b.seasonConfig.card_rules.fixtures[x],note);
  assert.deepEqual(b,db.db);
  assert.equal(db.writes.length,2);
});
test("schedules, player edits, scoring dependencies and shared teams block an automatic merge",async()=>{
  const base=fixture(), proposed=structuredClone(base), id=score(proposed,0,3,2);
  for(const change of [
    s=>s.tables.matches[1].match_date="2027-05-21",
    s=>s.seasonConfig.card_rules.fixtures[s.tables.matches[1].id]={venue:"北二"},
    s=>s.tables.players.push({id:"x",player_name:"球员",team_name:"院1",season:"2027"}),
    s=>score(s,0,2,1,"knockout_matches"),
    s=>score(s,s.tables.matches.findIndex((r,i)=>i && [r.home_team,r.away_team].includes(s.tables.matches[0].home_team)),1,0),
    s=>s.seasonConfig.card_rules.minRestDays=2
  ]) {
    const db=server(base);
    change(db.db);
    await assert.rejects(Sync.saveSeasonSnapshot(db,structuredClone(proposed),base,id),/已停止写入/);
    assert.equal(db.writes.length,0);
  }
});
test("pending row write stays fenced while another reader starts; no mixed baseline", async()=>{
  const base=fixture(),db=server(base),proposal=structuredClone(base);
  const id=score(proposal,1,4,1);
  const from=db.from;
  let reader;
  db.from=function(name) {
    const q=from(name);
    if(name==="matches") {
      const apply=q.upsert;
      q.upsert=rows=>{
        reader=Sync.readSeasonSnapshot(db,"2027",undefined,true);
        return apply(rows);
      };
    }
    return q;
  };
  await Sync.saveSeasonSnapshot(db,proposal,base,id);
  assert.deepEqual(await reader,db.db);
});
test("separate quarter-final scores including penalties can be saved together",async()=>{
  const base=fixture(),db=server(base),a=structuredClone(base),b=structuredClone(base);
  const x=score(a,0,1,1,"knockout_matches"),y=score(b,1,2,1,"knockout_matches");
  a.tables.knockout_matches[0].penalty=[5,4];
  await Sync.saveSeasonSnapshot(db,a,base,x);
  await Sync.saveSeasonSnapshot(db,b,base,y);
  assert.deepEqual(db.db.tables.knockout_matches[0].penalty,[5,4]);
  assert.equal(db.db.tables.knockout_matches[1].home_score,2);
});
test("schedule history is ordered, rejects invalid values and ignores first assignment",()=>{
  const a=Matchday.slot("2027-04-01"),b=Matchday.slot(a.date,"17:00","北一");
  assert.deepEqual(Matchday.record({},a,b),[]);
  assert.deepEqual(Matchday.record({},b,b),[]);
  const c=Matchday.slot("2027-04-03","17:00","北一");
  const info={changes:Matchday.record({},b,c)};
  const d={...c,venue:"北二"};
  const updated=Matchday.record(info,c,d);
  assert.equal(Matchday.history({changes:updated}).length,2);
  assert.equal(Matchday.history({changes:[null,{}, {...updated[0],before:{...b,time:"25:01"}}]}).length,0);
  assert.match(Matchday.notice({home:"东",away:"西",changes:updated,...d},"2027"),/原定：.*北一\n现定：.*北二/);
});
test("progress changes with team count, excluding live scores",()=>{
  for (let n=8;n<=16;n++){
    const games=Sync.seasonData(fixture(n));
    const list=games.matches.concat(games.knockoutMatches.map(m=>({...m,group:"KO"})));
    list[0].live={score:[2,0]};
    const parts=Matchday.stages(list);
    assert.equal(parts.length,4);
    assert.equal(parts.reduce((n,v)=>n+v.done,0),0);
    assert.equal(parts.reduce((n,v)=>n+v.total,0),list.length);
    list[0].played=true;
    assert.equal(Matchday.stages(list)[0].done,1);
  }
});
test("recovery never treats signup, invite, malformed or unrelated links as an authenticated reset",()=>{
  const url="https://example.invalid/?season=2027";
  assert.equal(Recovery.readLink(url+"#invite=value"),null);
  for(const suffix of ["#error_code=otp_expired","#type=signup&access_token=a&refresh_token=b",
    "#type=recovery&access_token=a","#type=recovery&type=invite&access_token=a&refresh_token=b"]) {
    const link=Recovery.readLink(url+suffix);
    assert.equal(link.clean,"/?season=2027");
    assert.equal(link.session,null);
  }
  assert.ok(Recovery.validate("short","short"));
  assert.ok(Recovery.validate("          ","          "));
});
