const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const CloudSync = require("../cloud-sync");
const ScheduleUtils = require("../schedule-utils");

function fixture(a = 6, b = 7) {
  const list = (group, n) => Array.from({ length: n }, (_, i) => group + (i + 1));
  const groupATeams = list("A", a), groupBTeams = list("B", b);
  const matches = [
    ...ScheduleUtils.generateRoundRobin(groupATeams, "A", "2027", "2027-04-02"),
    ...ScheduleUtils.generateRoundRobin(groupBTeams, "B", "2027", "2027-04-02")
  ];
  matches.at(-1).score = [0, 2];
  matches.at(-1).date = "2027-04-30";
  const knockoutMatches = ScheduleUtils.generateKnockoutBracket("2027");
  knockoutMatches.at(-1).date = "2027-05-24";
  return CloudSync.buildSeasonSnapshot({
    currentSeason: "2027", groupATeams, groupBTeams, matches, knockoutMatches,
    players: [], scorers: [], cards: [{ id: "item", team: "B1", player: "P", red: 1, yellow: 0, suspended: true }],
    cardRules: { yellowThreshold: 3, servedReds: { item: 0 }, tieDecisions: { A: ["A2", "A1"] },
      fixtures: {
        [matches[0].id]: {time:"17:00",venue:"北一",live:{phase:"下半场",score:[1,0]}},
        [matches.at(-1).id]: {time:"18:00",venue:"北二",events:[{type:"goal",minute:10,player:"P",side:"away"}]}
      } }
  });
}

function fakeServer(snapshot, issues = {}) {
  const reads = [], writes = [];
  return {
    reads, writes,
    from(name) {
      let mutation = false;
      const query = {
        select() { if (!mutation) reads.push(name); return query; },
        eq() { return query; },
        abortSignal() { return query; },
        order() { return query; },
        update(row) { mutation = true; writes.push(["update", name, row]); return query; },
        insert(row) { mutation = true; writes.push(["insert", name, row]); return query; },
        upsert(rows) { writes.push(["upsert", name, rows]); return Promise.resolve({ error: null }); },
        delete() { writes.push(["delete", name]); return query; },
        in() { return Promise.resolve({ error: null }); },
        maybeSingle() {
          if (issues.failed === name) return Promise.resolve({ error: new Error("failed") });
          if (name === "admin_users") return Promise.resolve({ data: issues.unlisted?null:{role: issues.role || "admin"} });
          return Promise.resolve({ data: mutation && issues.lostClaim ? null : snapshot.seasonConfig });
        },
        then(resolve) {
          if (issues.failed === name) return resolve({ error: new Error("failed") });
          if (name === "season_config") return resolve({ data: [
            snapshot.seasonConfig, { season: "2028", group_a_teams: [], group_b_teams: [] }
          ] });
          const data = snapshot.tables[name] || [];
          return resolve({ data, count: data.length + (issues.truncated === name ? 1 : 0) });
        }
      };
      return query;
    }
  };
}

for (const [a, b] of [[6, 7], [7, 6], [8, 8], [5, 9]]) {
  test(`A${a} / B${b}: preserve actual fixtures, dates, scores and config across devices`, () => {
    const source = fixture(a, b);
    const view = CloudSync.seasonData(source);
    const copy = CloudSync.buildSeasonSnapshot({ ...view, currentSeason: source.season });
    assert.deepEqual(CloudSync.planTableSync(copy.tables.matches, source.tables.matches), { upsertRows: [], deleteIds: [] });
    assert.deepEqual(copy.tables.knockout_matches, source.tables.knockout_matches);
    assert.deepEqual(copy.seasonConfig.card_rules, source.seasonConfig.card_rules);
    assert.deepEqual(view.cardRules.fixtures[view.matches[0].id].live.score,[1,0]);
    assert.equal(view.cardRules.fixtures[view.matches.at(-1).id].events[0].minute,10);
    assert.deepEqual([view.groupATeams.length, view.groupBTeams.length], [a, b]);
    assert.equal(view.cards[0].suspended, true);
    assert.equal(view.knockoutMatches.at(-1).date, "2027-05-24");
    view.cardRules.servedReds.item = 1;
    assert.equal(source.seasonConfig.card_rules.servedReds.item, 0);
  });
}

test("empty season never inherits another season's standings or card rules", () => {
  const tables = { matches: [], knockout_matches: [], scorers: [], cards: [] };
  const data = CloudSync.seasonData({ tables, season: "2027" });
  assert.equal(data.cardRules.yellowThreshold, 3);
  assert.equal(CloudSync.seasonData({ tables, season: "2026" }).cardRules.yellowThreshold, 2);
  for (const k of ["matches", "knockoutMatches", "players", "cards", "scorers", "groupATeams", "groupBTeams"]) assert.deepEqual(data[k], []);
});

test("public reads exclude player pool and cannot become write baselines", async () => {
  const source = fixture(), server = fakeServer(source);
  const read = await CloudSync.readSeasonSnapshot(server, "2027");
  assert.equal(server.reads.includes("players"), false);
  await assert.rejects(CloudSync.saveSeasonSnapshot(server, source, read), /未完整加载/);
  assert.deepEqual(server.writes, []);
});

test("read failures and truncated responses stop all writes", async () => {
  const base = fixture();
  for (const issues of [{ failed: "season_config" }, { failed: "knockout_matches" }, { failed: "players" }, { truncated: "matches" }]) {
    const server = fakeServer(base, issues);
    await assert.rejects(CloudSync.saveSeasonSnapshot(server, base, base));
    assert.deepEqual(server.writes, []);
  }
});

test("another device added a scorer or corrected a result: never overwrite or delete it", async () => {
  const base = fixture();
  for (const mutate of [
    (s) => s.tables.scorers.push({ id: "new", season: "2027", goals: 1 }),
    (s) => { s.tables.matches[0].home_score = 2; },
    (s) => { s.seasonConfig.card_rules.yellowThreshold = 4; }
  ]) {
    const other = structuredClone(base);
    mutate(other);
    const server = fakeServer(other);
    await assert.rejects(CloudSync.saveSeasonSnapshot(server, base, base), /已停止写入/);
    assert.deepEqual(server.writes, []);
  }
});

test("revision check precedes all table writes, including deliberate deletions", async () => {
  const base = fixture(), next = structuredClone(base);
  next.tables.matches[0].home_score = 1;
  next.tables.matches[0].away_score = 1;
  next.tables.cards = [];
  const conflict = fakeServer(base, { lostClaim: true });
  await assert.rejects(CloudSync.saveSeasonSnapshot(conflict, next, base), /已停止写入/);
  assert.deepEqual(conflict.writes.map(([op]) => op), ["update"]);
  const server = fakeServer(base);
  await CloudSync.saveSeasonSnapshot(server, next, base);
  assert.deepEqual(server.writes.map(([op, table]) => [op, table]), [["update", "season_config"], ["upsert", "matches"], ["delete", "cards"], ["update","season_config"]]);
  assert.ok(server.writes[0][2].card_rules._pendingUntil);
  assert.equal(server.writes.at(-1)[2].card_rules._pendingUntil, undefined);
});

// Evaluate just the page handlers under test; no browser, network or real client.
const app = fs.readFileSync(require.resolve("../app.js"), "utf8").replaceAll("\r", "");
function handlers(names, sandbox) {
  sandbox.ScoreFeed ??= {accept:()=>true, label:()=>{}};
  const code = names.map((name) => {
    const body = app.match(new RegExp("^(?:async )?function " + name + "\\([^\\n]*\\{\\n[\\s\\S]*?^}", "m"));
    assert.ok(body, name);
    return body[0];
  }).join("\n");
  vm.runInNewContext(code, sandbox);
  return sandbox;
}

test("cross-season, missing season and mixed match IDs rejected before restore", () => {
  const state = { currentSeason: "2027" };
  const { applyBackupPayload } = handlers(["validateBackup", "applyBackupPayload"], { state, ScheduleUtils });
  const valid = { season: "2027", ...CloudSync.seasonData(fixture()) };
  for (const season of [undefined, "2026"]) assert.throws(() => applyBackupPayload({ ...valid, season }), /赛季/);
  const mixed = structuredClone(valid);
  mixed.matches[0].id = "2026-A-R1-1";
  mixed.matchSchedule[0].id = mixed.matches[0].id;
  assert.throws(() => applyBackupPayload(mixed), /赛季/);
  assert.deepEqual(state, { currentSeason: "2027" });
  applyBackupPayload(valid);
  assert.equal(state.matches.length, 36);
  assert.equal(state.cardRules.yellowThreshold, 3);
});

test("export and restore preserve rules, dates and notice state; corrupt data cannot overwrite a valid season", () => {
  const state = { currentSeason: "2027", ...CloudSync.seasonData(fixture()), lastNoticeHash: "notice" };
  const api = handlers(["getBackupPayload", "validateBackup", "applyBackupPayload"], { state, ScheduleUtils });
  const valid = JSON.parse(JSON.stringify(api.getBackupPayload()));
  for (const corrupt of [
    (p) => { p.knockoutMatches[0].score = [-1, 0]; },
    (p) => { p.matches[0].date = "2027-02-29"; },
    (p) => { p.knockoutMatches[0].penalty = [4, 4]; },
    (p) => { p.scorers.push({ id: "bad", team: "A1", goals: 2 }); },
    (p) => { p.cards[0].red = "1"; },
    (p) => { p.cards.push(p.cards[0]); },
    (p) => { p.groupBTeams[1] = p.groupATeams[0]; },
    (p) => { p.matches.pop(); }
  ]) {
    const bad = structuredClone(valid);
    corrupt(bad);
    assert.throws(() => api.applyBackupPayload(bad));
    assert.equal(state.matches.length, 36);
  }
  state.lastNoticeHash = "";
  state.cardRules = {};
  api.applyBackupPayload(valid);
  assert.equal(state.cardRules.yellowThreshold, 3);
  assert.equal(state.cardRules.servedReds.item, 0);
  assert.equal(state.lastNoticeHash, "notice");
  assert.equal(state.knockoutMatches.at(-1).date, "2027-05-24");
});

test("writes are unavailable when a season is loading, saving or offline", () => {
  const state = { canEdit: true, mode: "cloud" };
  const api = handlers(["mustAdmin", "mustMediaEditor"], { state, alert() {} });
  for (const key of ["seasonLoading", "cloudSaving"]) {
    state[key] = true;
    assert.equal(api.mustAdmin(), false);
    assert.equal(api.mustMediaEditor(), false);
    state[key] = false;
  }
  state.isMediaOnly = true;
  assert.equal(api.mustAdmin(), false);
  assert.equal(api.mustMediaEditor(), true);
  state.mode = "offline";
  assert.equal(api.mustMediaEditor(), false);
});

test("late responses cannot overwrite the new season when toggling back and forth", async () => {
  const state = { currentSeason: "2027", supabase: fakeServer(fixture()), adminRole: "" };
  const ctx = handlers(["loadCloudData", "loadMatchMediaCloud"], { state, CloudSync, seasonRequest: 1 });
  const pending = ctx.loadCloudData();
  ctx.seasonRequest++;
  assert.equal(await pending, false);
  assert.equal(state.matches, undefined);
});

test("public origin ignores demo query; missing cloud client stays read-only", async () => {
  const state = { mode: "local", currentSeason: "2027", canEdit: true, adminRole: "owner" };
  const ctx = handlers(["clearAdminSession", "useOfflineSeason", "tryInitSupabase"], {
    state, SUPABASE_URL: "", SUPABASE_ANON_KEY: "", loadLocal: () => false, URLSearchParams,
    window: { location: new URL("https://example.invalid/?demo=1") }
  });
  await ctx.tryInitSupabase();
  assert.equal(state.mode, "offline");
  assert.equal(state.canEdit, false);
  assert.equal(state.adminRole, "");
  assert.match(state.syncStatus, /只读/);
});

function bootContext(issues = {}, search = "") {
  const source = fixture();
  const server = fakeServer(source, issues);
  server.auth = { getSession: async () => ({ data: { session: issues.loggedIn ? { user: { email: "example" } } : null } }) };
  const state = { currentSeason: "2026", canEdit: false };
  return handlers(["requestedSeason", "cleanSeasons", "tryInitSupabase", "clearAdminSession",
    "refreshAuth", "loadAdminUsers", "loadCloudData", "loadMatchMediaCloud", "useOfflineSeason"], {
    CloudSync, state, server, seasonRequest: 0, cloudBaseline: null, boardCloudClient:null, AbortController, URLSearchParams,
    SUPABASE_URL: "mock", SUPABASE_ANON_KEY: "mock", loadLocal: () => false, saveLocal() {},
    updateModeUI() {}, normalizeState() {}, saveKnownSeasons() {},
    window: {
      location: new URL("https://example.invalid/" + search), setTimeout, clearTimeout,
      supabase: { createClient: () => server }
    }
  });
}

test("offline public view never takes practice results or private rosters as a published score", () => {
  const cache = new Map([["2027",JSON.stringify({season:"2027",matches:[{id:"practice"}],players:[{}]})]]);
  const state={mode:"offline",currentSeason:"2027"};
  const ctx=handlers(["loadLocal"],{state,storageKey:y=>y,localStorage:{getItem:k=>cache.get(k)}});
  assert.equal(ctx.loadLocal(),false);
  assert.equal(state.matches.length+state.players.length,0);
  cache.set("2027_public",JSON.stringify({season:"2027",matches:[{id:"published"}],players:[{}]}));
  assert.equal(ctx.loadLocal(),true);
  assert.equal(state.matches[0].id,"published");
  assert.equal(state.players.length,0);
  state.mode="local";
  assert.equal(ctx.loadLocal(),true);
  assert.equal(state.matches[0].id,"practice");
});

test("staff: no self-change, owner override, invalid role, duplicate, cancellation or stale overwrite", async () => {
  let accept=true, result;
  const calls=[];
  const table={
    insert(values){calls.push(["insert", values]);return this;},
    update(values){calls.push(["update", values]);return this;},
    eq(...args){calls.push(args);return this;},
    select(){return this;},maybeSingle(){return {data:result};}
  };
  const state={mode:"cloud",canManageAdmins:true,adminRole:"owner",currentUserEmail:"me@example.invalid",
    supabase:{from:name=>{assert.equal(name,"admin_users");return table;}}};
  const {changeStaff:change}=handlers(["changeStaff"],{state,window:{confirm:()=>accept},loadAdminUsers(){},renderAdminUsers(){}});
  const email="test@example.invalid", admin={email,role:"admin",is_active:true};
  await assert.rejects(change("not-an-email","admin",true),/邮箱/);
  await assert.rejects(change(state.currentUserEmail.toUpperCase(),"admin",true),/本人/);
  await assert.rejects(change(email,"admin",true,{...admin,role:"owner"}),/超级/);
  await assert.rejects(change(email,"owner",true),/超级/);
  await assert.rejects(change(email,"admin",true,admin),/未变化/);
  state.adminRole="admin";
  await assert.rejects(change(email,"admin",true));
  state.adminRole="owner";
  accept=false;
  assert.equal(await change(email,"admin",true),false);
  assert.deepEqual(calls,[]);
  accept=true;result=admin;
  assert.equal(await change(email,"admin",true),true);
  assert.equal(calls[0][0],"insert");
  result=null;
  await assert.rejects(change(email,"admin",false,admin),/无法确认/);
  assert.deepEqual(calls.slice(-3),[["email",email],["role","admin"],["is_active",true]]);
  result={...admin,role:"media_editor"};
  assert.equal(await change(email,"media_editor",true,admin),true);
});

test("viewer refresh keeps scores on timeout, drops stale requests and never reads a roster or writes", async () => {
  for (const mode of ["ok","failed","truncated","late","admin","new-login","offline"]) {
    const ctx=bootContext();
    await ctx.tryInitSupabase();
    const src=fixture();
    src.tables.matches[0].home_score=2;
    src.tables.matches[0].away_score=1;
    const server=fakeServer(src,{failed:mode==="failed"?"matches":null,truncated:mode==="truncated"?"matches":null});
    const button={disabled:false};
    const notes=[];
    let rendered=0;
    ctx.state.supabase=server;
    if (mode==="admin") ctx.state.canEdit=true;
    if (mode==="offline") ctx.state.mode="offline";
    handlers(["canRefreshScores","refreshScores"],Object.assign(ctx,{
      document:{getElementById:()=>button},renderAll:()=>rendered++,Cup:{message:m=>notes.push(m)}
    }));
    const pending=ctx.refreshScores();
    if (mode==="late") ctx.seasonRequest++;
    if (mode==="new-login") ctx.state.adminRole="owner";
    await Promise.all([pending,ctx.refreshScores()]);
    assert.equal(button.disabled,false);
    assert.equal(rendered,mode==="ok"?1:0);
    if (mode==="ok") assert.deepEqual(ctx.state.matches[0].score,[2,1]);
    else assert.equal(ctx.state.matches[0].score,null);
    if (["failed","truncated"].includes(mode)) assert.match(notes[0],/保留/);
    assert.equal(server.reads.length,["admin","offline"].includes(mode)?0:5);
    assert.ok(!server.reads.includes("players"));
    assert.deepEqual(server.writes,[]);
  }
});

test("boot selects the latest configured season rather than a newer empty draft", async () => {
  const ctx = bootContext();
  await ctx.tryInitSupabase();
  assert.equal(ctx.state.currentSeason, "2027");
  assert.equal(ctx.state.mode, "cloud");
  assert.equal(ctx.state.canEdit, false);
  assert.equal(ctx.state.matches.length, 36);
  assert.equal(ctx.server.reads.includes("players"), false);
  assert.equal(ctx.server.reads.includes("match_media"), false);
  assert.deepEqual(ctx.server.writes, []);
  assert.equal(bootContext({}, "?season=2028").requestedSeason(), "2028");
  assert.equal(bootContext({}, "?season=invalid").requestedSeason(), null);
});

test("admin rights require a complete read; neither auth nor roster failure grants editing", async () => {
  for (const failed of [undefined, "players", "admin_users"]) {
    const ctx = bootContext({ loggedIn: true, failed });
    await ctx.tryInitSupabase();
    assert.equal(ctx.state.canEdit, !failed);
    assert.equal(ctx.server.reads.includes("players"), failed !== "admin_users");
    assert.equal(ctx.state.mode, failed === "players" ? "offline" : "cloud");
    assert.deepEqual(ctx.server.writes, []);
  }
});

test("role checks: only owners manage staff, media cannot load rosters; unlisted or unknown users stay read-only", async () => {
  for (const role of ["owner","admin","media_editor","unlisted","unknown"]) {
    const ctx=bootContext({loggedIn:true,role,unlisted:role==="unlisted"});
    await ctx.tryInitSupabase();
    assert.equal(ctx.state.canEdit,["owner","admin","media_editor"].includes(role),role);
    assert.equal(ctx.state.isMediaOnly,role==="media_editor",role);
    assert.equal(ctx.state.canManageAdmins,role==="owner",role);
    assert.equal(ctx.server.reads.includes("players"),["owner","admin"].includes(role),role);
    assert.equal(ctx.server.reads.filter(t=>t==="admin_users").length,role==="owner"?2:1,role);
    assert.equal(ctx.server.writes.length,0);
  }
});

test("late gallery responses cannot replace the next season's media", async () => {
  const state = { mode: "cloud", currentSeason: "2026", supabase: fakeServer(fixture()), matchMedia: [] };
  const ctx = handlers(["loadMatchMediaCloud"], { state, seasonRequest: 1, AbortController, setTimeout, clearTimeout });
  const pending = ctx.loadMatchMediaCloud();
  ctx.seasonRequest++;
  Object.assign(state, { currentSeason: "2027", matchMedia: [{ id: "new" }], mediaStatus: "idle" });
  await pending;
  assert.deepEqual(state.matchMedia, [{ id: "new" }]);
  assert.equal(state.mediaStatus, "idle");
});
