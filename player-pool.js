// player-pool.js — 球员库管理
const PlayerPool = (() => {
  function makeId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `p-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function jerseyNumber(value) {
    const text = String(value ?? "").normalize("NFKC").trim().replace(/号$/, "").trim();
    return /^\d{1,2}$/.test(text) ? Number(text) : null;
  }

  function add(state, name, number, team) {
    const player_name = String(name ?? "").trim();
    const team_name = String(team ?? "").trim();
    if (!player_name || !team_name) return null;
    if (state.players.some(p => p.player_name === player_name && p.team_name === team_name)) return null;
    const p = { id: makeId(), player_name, jersey_number: jerseyNumber(number), team_name };
    state.players.push(p);
    return p;
  }

  // Remove a player by ID
  function remove(state, id) {
    state.players = state.players.filter((p) => p.id !== id);
  }

  // Deduplicate by name+team
  function dedupe(state) {
    const seen = new Map();
    state.players.forEach((p) => {
      const key = `${p.team_name}|${p.player_name}`;
      if (!seen.has(key)) seen.set(key, p);
    });
    state.players = [...seen.values()];
  }

  // Get players for a specific team
  function getByTeam(state, team) {
    return state.players.filter((p) => p.team_name === team);
  }

  // Get all unique team names from the player pool
  function getTeams(state) {
    return [...new Set(state.players.map((p) => p.team_name))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  }

  function cleanCell(value) {
    return String(value ?? "").trim().replace(/^["']|["']$/g, "").trim();
  }

  // Exact column labels keep 学号、序号、手机号 and 身份证号 out of the jersey column.
  function columnsOf(row) {
    const labels = row.map(v => cleanCell(v).normalize("NFKC").toLowerCase()
      .replace(/\([^)]*\)/g, "").replace(/[\s.*:：]/g, ""));
    const find = pattern => labels.findIndex(label => pattern.test(label));
    const name = find(/^(?:(?:参赛)?(?:球员|队员|选手|运动员|学生)?(?:姓名|名字)|球员|name|player|playername|fullname)$/);
    let team = find(/^(?:所属|代表|参赛)?(?:球队|队伍|队名|球队名称|队伍名称|代表队|team|teamname)$/);
    if (team < 0) team = find(/^(?:所属学院|学院|学院名称|学院名|院系|college|school)$/);
    let number = find(/^(?:球衣号码?|队服号码?|球员号码?|背号|(?:jersey|shirt)(?:no|number|#)?)$/);
    if (number < 0) number = find(/^(?:号码|号数|number|no|#)$/);
    if (name < 0 && team < 0 && number < 0 && find(/^(?:序号|学号|手机号|身份证号|studentid)$/) < 0) return null;
    return { name, team, number };
  }

  function parseRows(rows) {
    const parsed = [];
    const headerIndex = rows.findIndex(row => columnsOf(row)?.name >= 0);
    let columns;
    for (const row of rows.slice(Math.max(0, headerIndex))) {
      const header = columnsOf(row);
      if (header) {
        columns = header;
        continue;
      }
      // Without a header, accept only the displayed 姓名/号码/球队 or 姓名/球队 format.
      if (!columns && row.length !== 2 && row.length !== 3) continue;
      const map = columns || { name: 0, number: row.length === 3 ? 1 : -1, team: row.length - 1 };
      if (map.name < 0 || map.team < 0) continue;
      const name = cleanCell(row[map.name]);
      const team = cleanCell(row[map.team]);
      if (!name || !team || /^\d+$/.test(name) || /^\d+$/.test(team)) continue;
      const number = map.number < 0 ? null : jerseyNumber(cleanCell(row[map.number]));
      parsed.push({ name, number, team });
    }
    return parsed;
  }

  async function parseExcelFile(file) {
    const reader = typeof XLSX === "undefined" ? await DomUtils.loadTool("XLSX") : XLSX;
    const wb = reader.read(await file.arrayBuffer(), { type: "array" });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    if (!sheet) throw new Error("Excel 文件没有工作表。");
    const rows = reader.utils.sheet_to_json(sheet, { header: 1, defval: "", blankrows: false });
    return parseRows(rows);
  }

  // Clipboard data: TSV from spreadsheets, CSV (including quoted commas), or space-separated fields.
  function parsePastedText(text) {
    const rows = text.split(/\r\n?|\n/).filter(line => line.trim()).map(line => {
      if (line.includes("\t")) return line.split("\t");
      if (/[,，]/.test(line)) return line.split(/[,，](?=(?:[^"]*"[^"]*")*[^"]*$)/);
      const fields = line.trim().split(/\s{2,}/);
      return fields.length > 1 ? fields : line.trim().split(/\s+/);
    });
    return parseRows(rows);
  }

  // Render player table
  function render(state, containerSelector) {
    const tbody = document.querySelector(`${containerSelector} tbody`);
    if (!tbody) return;
    const sorted = [...state.players].sort((a, b) => a.team_name.localeCompare(b.team_name, "zh-CN") || a.player_name.localeCompare(b.player_name, "zh-CN"));
    tbody.innerHTML = sorted.map((p) => `<tr>
      <td>${DomUtils.escapeHtml(p.player_name)}</td><td>${p.jersey_number != null ? Number(p.jersey_number) : "-"}</td><td>${DomUtils.escapeHtml(p.team_name)}</td>
      <td><button class="danger" data-action="remove-player" data-id="${DomUtils.escapeHtml(p.id)}">删除</button></td>
    </tr>`).join("") || '<tr><td colspan="4" style="color:#94a3b8;">暂无球员数据</td></tr>';
  }

  // Convert to cloud rows
  function toCloudRows(state) {
    return state.players.map((p) => ({
      id: p.id, player_name: p.player_name, jersey_number: p.jersey_number, team_name: p.team_name, season: state.currentSeason
    }));
  }

  return { add, remove, dedupe, getByTeam, getTeams, parseExcelFile, parsePastedText, render, toCloudRows };
})();

if (typeof module !== "undefined" && module.exports) module.exports = PlayerPool;
