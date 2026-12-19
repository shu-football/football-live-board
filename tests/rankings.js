const assert = require("node:assert/strict");
const { calculate } = require("../rankings.js");

const match = (home, away, x, y) => ({ home, away, score: [x, y] });
const names = (rows) => rows.map((r) => r.team).join("");
const four = ["A", "B", "C", "D"];

// A 胜 B，即使全组净胜球落后也应列在 B 前。非法、未赛、其他组的比分不计。
const games = [
  match("A", "B", 1, 0), match("A", "C", 0, 6), match("B", "C", 6, 0),
  match("A", "D", 0, 0), match("B", "D", 0, 0), match("C", "D", 2, 0),
  match("A", "D", -1, 0), match("A", "A", 2, 0), match("E", "A", 5, 0),
  match("B", "D", 0.5, 1), match("A", "C", null, 0), { home: "A", away: "C", score: null }
];
const snapshot = JSON.stringify(games);
const ranked = calculate(four, games);
assert.equal(names(ranked), "CABD");
assert.deepEqual(ranked[1], { team: "A", played: 3, win: 1, draw: 1, lose: 1, gf: 1, ga: 6, gd: -5, points: 4 });
assert.equal(JSON.stringify(games), snapshot);
assert.deepEqual(four, ["A", "B", "C", "D"]);
assert.deepEqual(calculate([], []), []);

// 三队连环胜：相互比赛净胜球、相互比赛进球优先于全组数据。
const againstD = [match("A", "D", 10, 0), match("B", "D", 1, 0), match("C", "D", 4, 0)];
assert.equal(names(calculate(four, [
  match("A", "B", 1, 0), match("B", "C", 3, 1), match("C", "A", 2, 0), ...againstD
])), "BCAD");
assert.equal(names(calculate(four, [
  match("A", "B", 1, 0), match("B", "C", 2, 1), match("C", "A", 3, 2), ...againstD
])), "CABD");

// 相互比赛未能区分，先按全组净胜球，再按全组进球。
for (const [x, y] of [[2, 0], [3, 2]]) {
  assert.equal(names(calculate(["A", "B", "C"], [
    match("A", "B", 1, 1), match("A", "C", 2, 1), match("B", "C", x, y)
  ])), "BAC");
}

// 同组有两个独立的同分集合，确认其中一个不得影响另一个。
const draws = [
  match("A", "B", 0, 0), match("C", "D", 0, 0),
  match("A", "C", 1, 0), match("A", "D", 1, 0), match("B", "C", 1, 0), match("B", "D", 1, 0)
];
const unresolved = calculate(four, draws);
const key = unresolved[0].tieKey;
assert.ok(key && unresolved.every((r) => r.pendingTie));
assert.equal(unresolved[1].tieKey, key);
assert.notEqual(unresolved[2].tieKey, key);
assert.equal(calculate(four.slice().reverse(), draws.slice().reverse())[0].tieKey, key);
for (const order of [null, "AB", ["B"], ["B", "B"], ["A", "D"], ["A", "B", "C"]]) {
  assert.deepEqual(calculate(four, draws, { [key]: order }), unresolved);
}
const decisions = { [key]: ["B", "A"] };
const resolved = calculate(four, draws, decisions);
assert.equal(names(resolved), "BACD");
assert.deepEqual(resolved.map((r) => r.pendingTie), [false, false, true, true]);
assert.equal(resolved[0].tieKey, key);
assert.ok(calculate(four, [match("A", "B", 1, 1), ...draws.slice(1)], decisions)[0].pendingTie);
console.log("Rankings tests passed.");
