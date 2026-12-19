const assert = require("node:assert/strict");
const DomUtils = require("../dom-utils.js");
const ScheduleUtils = require("../schedule-utils.js");
const CloudSync = require("../cloud-sync.js");

function testEscapeHtml() {
  assert.equal(
    DomUtils.escapeHtml(`<img src=x onerror="alert('x')"> &`),
    "&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt; &amp;"
  );
  assert.equal(DomUtils.escapeHtml(null), "");
}

function testRoundRobin(teams) {
  const matches = ScheduleUtils.generateRoundRobin(teams, "A", "2027", "2027-03-23");
  assert.equal(matches.length, teams.length * (teams.length - 1) / 2);
  const pairs = new Set(matches.map((match) => [match.home, match.away].sort().join("|")));
  assert.equal(pairs.size, matches.length);
  assert.ok(matches.every((match) => match.home !== match.away));
}

function testShuffle() {
  const source = ["A", "B", "C", "D"];
  const shuffled = ScheduleUtils.shuffle(source);
  assert.deepEqual(source, ["A", "B", "C", "D"]);
  assert.deepEqual([...shuffled].sort(), source);
  assert.notEqual(shuffled, source);
}

function testCloudSyncPlan() {
  const existing = [
    { id: "same", goals: 1, season: "2027", created_at: "ignored" },
    { id: "changed", goals: 1, season: "2027" },
    { id: "stale", goals: 3, season: "2027" }
  ];
  const current = [
    { id: "same", goals: 1, season: "2027" },
    { id: "changed", goals: 2, season: "2027" },
    { id: "new", goals: 1, season: "2027" }
  ];
  const plan = CloudSync.planTableSync(current, existing);
  assert.deepEqual(plan.upsertRows.map((row) => row.id), ["changed", "new"]);
  assert.deepEqual(plan.deleteIds, ["stale"]);
}

function testCloudSnapshot() {
  const snapshot = CloudSync.buildSeasonSnapshot({
    currentSeason: "2027",
    matches: [], scorers: [], cards: [], knockoutMatches: [], players: [],
    groupATeams: ["A队"], groupBTeams: ["B队"],
    cardRules: { yellowThreshold: 3 }
  });
  assert.equal(snapshot.season, "2027");
  assert.deepEqual(snapshot.seasonConfig.card_rules, { yellowThreshold: 3 });
}

async function testCloudTableSyncOrder() {
  const operations = [];
  const client = {
    from(table) {
      return {
        select(columns) {
          operations.push(["select", table, columns]);
          return { eq: async () => ({ data: [
            { id: "changed", goals: 1, season: "2027" },
            { id: "stale", goals: 3, season: "2027" }
          ], error: null }) };
        },
        upsert(rows) {
          operations.push(["upsert", table, rows.map((row) => row.id)]);
          return Promise.resolve({ error: null });
        },
        delete() {
          return {
            eq() {
              return {
                in(column, ids) {
                  operations.push(["delete", table, column, ids]);
                  return Promise.resolve({ error: null });
                }
              };
            }
          };
        }
      };
    }
  };
  await CloudSync.syncSeasonTable(client, "scorers", "2027", [
    { id: "changed", goals: 2, season: "2027" },
    { id: "new", goals: 1, season: "2027" }
  ]);
  assert.deepEqual(operations.map((entry) => entry[0]), ["select", "upsert", "delete"]);
  assert.deepEqual(operations[1][2], ["changed", "new"]);
  assert.deepEqual(operations[2][3], ["stale"]);
}

testEscapeHtml();
testRoundRobin(["A", "B", "C", "D"]);
testRoundRobin(["A", "B", "C", "D", "E"]);
testShuffle();
testCloudSyncPlan();
testCloudSnapshot();

testCloudTableSyncOrder()
  .then(() => console.log("All tests passed."))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
