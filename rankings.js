// 学院杯小组赛：按同分球队之间的比赛建立小积分榜。
const Rankings = (() => {
  function table(teams, matches) {
    const rows = new Map(teams.map((team) => [team, {
      team, played: 0, win: 0, draw: 0, lose: 0, gf: 0, ga: 0, gd: 0, points: 0
    }]));
    for (const { home, away, score } of matches) {
      const h = rows.get(home), a = rows.get(away);
      if (!h || !a || h === a || !Array.isArray(score) || score.length !== 2) continue;
      const [x, y] = score;
      if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0) continue;
      h.played++; a.played++;
      h.gf += x; h.ga += y; a.gf += y; a.ga += x;
      h.gd += x - y; a.gd += y - x;
      if (x === y) {
        h.draw++; a.draw++; h.points++; a.points++;
      } else {
        const [winner, loser] = x > y ? [h, a] : [a, h];
        winner.win++; winner.points += 3; loser.lose++;
      }
    }
    return rows;
  }

  // 公平竞赛扣分须查裁判报告，仍同分须公开抽签。不能以队名字序代替裁决。
  function applyDecision(rows, head, decisions) {
    const names = rows.map((row) => row.team).sort();
    const first = rows[0], mutual = head.get(first.team);
    const key = encodeURIComponent(JSON.stringify([
      names, first.points, mutual.points, mutual.gd, mutual.gf, first.gd, first.gf
    ]));
    const order = decisions?.[key];
    const valid = Array.isArray(order) && order.length === names.length &&
      names.every((name) => order.includes(name));
    if (valid) rows.sort((a, b) => order.indexOf(a.team) - order.indexOf(b.team));
    for (const row of rows) {
      row.tieKey = key;
      row.pendingTie = !valid;
    }
    return rows;
  }

  function calculate(teams, matches, decisions = {}) {
    const byPoints = new Map();
    for (const row of table(teams, matches).values()) {
      if (!byPoints.has(row.points)) byPoints.set(row.points, []);
      byPoints.get(row.points).push(row);
    }
    const result = [];
    for (const points of [...byPoints.keys()].sort((a, b) => b - a)) {
      const tied = byPoints.get(points);
      if (tied.length === 1) {
        result.push(tied[0]);
        continue;
      }
      const head = table(tied.map((row) => row.team), matches);
      const compare = (a, b) => {
        const x = head.get(a.team), y = head.get(b.team);
        return y.points - x.points || y.gd - x.gd || y.gf - x.gf || b.gd - a.gd || b.gf - a.gf;
      };
      tied.sort(compare);
      for (let start = 0; start < tied.length;) {
        let end = start + 1;
        while (end < tied.length && compare(tied[start], tied[end]) === 0) end++;
        if (end === start + 1) result.push(tied[start]);
        else result.push(...applyDecision(tied.slice(start, end), head, decisions));
        start = end;
      }
    }
    return result;
  }

  return { calculate };
})();

if (typeof module !== "undefined" && module.exports) module.exports = Rankings;
