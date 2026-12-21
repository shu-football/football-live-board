const {test}=require("node:test");
const assert=require("node:assert/strict");
const {totals,serve,consumeYellow}=require("../season-stats");

const data=()=>({currentSeason:"2027",cardRules:{yellowThreshold:3},scorers:[{team:"东",player:"何乙",id:"manual",goals:2}],
  cards:[{team:"东",player:"何乙",id:"base",yellow:2,red:1}]});
const event=(id,type,extra={})=>({id,type,linked:true,team:"东",player:"何乙",side:"home",...extra});
const game=(id,events,extra={})=>({id,ready:true,played:true,home:"东",away:"北",events,...extra});

test("manual totals survive sync, reload and deletion, legacy notes and duplicates stay out",()=>{
  const d=data(), source=JSON.stringify(d);
  const m=game("start",[event("g","goal"),event("g","goal"),event("old","goal",{linked:false}),
    {player:"何乙",type:"goal",side:"home"},event("other","goal",{team:"西"}),event("best","mvp")]);
  assert.equal(totals(d,[m]).scorers[0].goals,3);
  const saved=JSON.parse(JSON.stringify([d,[m]]));
  assert.equal(totals(...saved).scorers[0].goals,3);
  m.events=m.events.slice(2);
  assert.equal(totals(d,[m]).scorers[0].goals,2);
  assert.equal(JSON.stringify(d),source);
});
test("unplayed events don't count; live goals count once and don't migrate to a new team",()=>{
  const d=data(), m=game("live",[event("g","goal")],{played:false});
  assert.equal(totals(d,[m]).scorers[0].goals,2);
  m.live={score:[1,0]};
  assert.equal(totals(d,[m]).scorers[0].goals,3);
  m.played=true;
  assert.equal(totals(d,[m]).scorers[0].goals,3);
  m.home="南";
  assert.equal(totals(d,[m]).scorers[0].goals,2);
});
test("a suspension may consume old bookings but not those issued in the match being saved",()=>{
  const d=data(), notes=[event("y","yellow"),event("r","red")];
  const matches=[game("g1",notes),game("g2",[]),game("g3",[])];
  assert.equal(totals(d,matches).cards[0].suspended,true);
  serve(d,matches,["东","北"],"g1");
  assert.equal(d.cardRules.servedReds.base,1);
  assert.equal(notes.some(e=>e.settled),false);
  assert.equal(totals(d,matches).cards[0].yellow,3);
  serve(d,matches,["东","南"],"g2");
  const row=totals(d,matches).cards[0];
  assert.deepEqual([row.yellow,row.red,row.servedEventReds,row.suspended],[0,2,1,false]);
  assert.equal(serve(d,matches,["东","西"],"g3"),false);
});
test("semifinal reset consumes eligible yellows and preserves event history and reds",()=>{
  const d=data();
  d.cards[0].yellow=0;
  const m=game("g",[event("y","yellow"),event("r","red")]);
  const row=totals(d,[m]).cards[0];
  consumeYellow(row,row.yellow);
  assert.equal(totals(d,[m]).cards[0].yellow,0);
  assert.equal(totals(d,[m]).cards[0].red,2);
  assert.equal(m.events.length,2);
  assert.ok(!m.events[1].settled);
});
test("old seasons do not consume red or yellow suspensions",()=>{
  const d=data();d.currentSeason="2026";
  const events=game("g",[event("r","red")]);
  assert.equal(serve(d,[events],["东","北"],"next"),false);
  assert.equal(events.events[0].settled,undefined);
  assert.equal(d.cardRules.servedReds,undefined);
});
test("entering earlier scores late cannot consume a future suspension",()=>{
  const d=data();d.cards=[];
  const newer=game("later",[event("r","red")],{date:"2027-04-22"});
  const old=game("first",[],{date:"2027-04-20"});
  assert.equal(serve(d,[newer,old],["东","北"],"first"),false);
  assert.equal(newer.events[0].settled,undefined);
});
