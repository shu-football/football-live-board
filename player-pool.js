// player-pool.js — 球员库管理
const PlayerPool = (() => {
  function makeId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `p-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function jerseyNumber(value) {
    const text = String(value ?? "").normalize("NFKC").trim().replace(/号$/, "").trim();
    return /^\d{1,3}$/.test(text) ? Number(text) : null;
  }

  function add(state, name, number, team, separate = false) {
    const player_name = String(name ?? "").trim();
    const team_name = String(team ?? "").trim();
    if (!player_name || !team_name) return null;
    if (state.players.some(p => p.player_name === player_name && p.team_name === team_name &&
      (!separate || p.jersey_number === jerseyNumber(number)))) return null;
    const p = { id: makeId(), player_name, jersey_number: jerseyNumber(number), team_name };
    state.players.push(p);
    return p;
  }

  // Remove a player by ID
  function remove(state, id) {
    state.players = state.players.filter((p) => p.id !== id);
  }

  // Different jerseys can belong to distinct students with the same name.
  function dedupe(state) {
    const seen = new Map();
    state.players.forEach((p) => {
      const key = JSON.stringify([p.team_name,p.player_name,p.jersey_number]);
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
    let team = find(/^(?:所属|代表|参赛)?(?:球队|队伍|队名|球队名|队伍名|球队名称|队伍名称|代表队|代表队名称|team|teamname)$/);
    const college=team<0;
    if (college) team = find(/^(?:所属学院|学院|学院名称|学院名|院系|college|school)$/);
    const student=find(/^(?:学生学号|学号|studentid|studentnumber)$/);
    let number = find(/^(?:球衣号码?|队服号码?|球员号码?|队员号码?|参赛号码?|背号|球衣背号|(?:jersey|shirt)(?:no|number|#)?)$/);
    if (number < 0) number = find(/^(?:号码|号数|number|no|#)$/);
    if (name < 0 && team < 0 && number < 0 && find(/^(?:序号|学号|手机号|身份证号|studentid)$/) < 0) return null;
    return { name, team, number, student, college };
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

  // Read visible worksheets only. Never expand a formatted-but-empty A:XFD rectangle.
  function parseWorkbook(wb, reader) {
    if (!wb.SheetNames.length) throw new Error("Excel 文件没有工作表。");
    const entries = [], notes = [], identity = new Map();
    const generic = /^(?:sheet\s*\d*|工作表\d*|汇总(?:表)?|总表|名单|(?:参赛|球员|球队)?(?:报名表|名册|名单|报名名单)\d*)$/i;
    for (const [index, tab] of wb.SheetNames.entries()) {
      const sheet = wb.Sheets[tab];
      if (!sheet || wb.Workbook?.Sheets?.[index]?.Hidden) {
        notes.push(tab + "：已跳过隐藏或空白页");
        continue;
      }
      const opts = {header:1, defval:"", blankrows:true};
      if (sheet["!ref"]) {
        const range = reader.utils.decode_range(sheet["!ref"]);
        if (range.e.r > 9999) notes.push(tab + "：仅检查前 10000 行");
        opts.range = {s:{r:0,c:0},e:{r:Math.min(range.e.r,9999),c:Math.min(range.e.c,63)}};
      }
      const rows = reader.utils.sheet_to_json(sheet,opts);
      const fallback = cleanCell(tab);
      let header, explicit="", last="", count=0;
      for (const [i,row] of rows.entries()) {
        if (!row.some(x=>cleanCell(x))) { last=""; continue; }
        const cols = columnsOf(row);
        if (cols?.name >= 0) {
          header=cols;
          last="";
          continue;
        }
        const first=row.findIndex(v=>cleanCell(v));
        const title=cleanCell(row[first]).match(/^(?:参赛队伍|队伍名称|队名|球队名称|代表队|参赛学院)\s*(?:[:：]\s*(.*)|$)/);
        if (title) {
          explicit=title[1]?.trim() || cleanCell(row[first+1]);
          last="";
          continue;
        }
        if (!header) continue;
        const name=cleanCell(row[header.name]);
        const ref=tab.trim()+" · 第 "+(i+1)+" 行";
        if (!name || /^\d+$|^(?:合计|总计|报名人数|备注|说明|领队|教练|签名|负责人)[:：\s]?/.test(name)) {
          if (!name && cleanCell(row[header.number])) notes.push(ref+"：缺姓名，未导入");
          continue;
        }
        const rawTeam=cleanCell(row[header.team]);
        if (rawTeam) last=rawTeam;
        const useTab=header.team<0 || (header.college && (explicit || (wb.SheetNames.length>1 && !generic.test(fallback))));
        const team=useTab ? explicit || (generic.test(fallback)?"":fallback) : last || explicit;
        if (!useTab && !rawTeam && last) notes.push(ref+"：队名为空，沿用上一行的「"+last+"」，请核对");
        if (!team || /^\d{5,}$/.test(team)) {
          notes.push(ref+"：缺有效队名，未导入");
          continue;
        }
        const raw=cleanCell(row[header.number]);
        const number=jerseyNumber(raw);
        const sid=cleanCell(row[header.student]).normalize("NFKC").replace(/\s/g,"").toUpperCase();
        const identified=/^[A-Z0-9-]{4,}$/.test(sid) && !/^0+$/.test(sid);
        if (identified && !identity.has(sid)) identity.set(sid,identity.size+1);
        entries.push({name,team,number,ref,tag:identified?identity.get(sid):null,issue:raw&&number===null?"号码格式异常":""});
        count++;
      }
      if (!count) notes.push(tab + "：未识别到球员，已跳过");
    }
    return {entries,notes};
  }

  async function parseExcelFile(file, review = false) {
    const reader = typeof XLSX === "undefined" ? await DomUtils.loadTool("XLSX") : XLSX;
    const wb = reader.read(await file.arrayBuffer(), {type:"array",cellFormula:false,cellHTML:false});
    const result=parseWorkbook(wb,reader);
    return review ? result : result.entries.map(({name,team,number})=>({name,team,number}));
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

  function displayName(state,p) {
    const repeated=state.players.some(s=>s.id!==p.id && s.team_name===p.team_name && s.player_name===p.player_name);
    return repeated && p.jersey_number!=null ? p.player_name+"（"+p.jersey_number+"号）" : p.player_name;
  }
  return { add, remove, dedupe, getByTeam, getTeams, parseExcelFile, parsePastedText, render, toCloudRows, displayName };
})();

if (typeof module !== "undefined" && module.exports) module.exports = PlayerPool;
