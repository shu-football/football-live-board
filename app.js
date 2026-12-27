const STORAGE_KEY_PREFIX = "football_live_board_state_v4";
const SEASONS_LIST_KEY = "football_live_board_seasons";

function storageKey(season) { return `${STORAGE_KEY_PREFIX}_${season}`; }

let listedSeasons;
let seasonRequest = 0;
let boardCloudClient = null;
let cloudBaseline = null;

function cleanSeasons(list) {
  return [...new Set(list.filter((s) => typeof s === "string" && /^\d{4}$/.test(s)))].sort();
}

function getKnownSeasons() {
  if (listedSeasons) return [...listedSeasons];
  try {
    const raw = localStorage.getItem(SEASONS_LIST_KEY);
    const saved = raw ? JSON.parse(raw) : [];
    return cleanSeasons(["2026", "2027", ...(Array.isArray(saved) ? saved : [])]);
  } catch { return ["2026", "2027"]; }
}

function saveKnownSeasons(list) {
  listedSeasons = cleanSeasons(list);
  try { localStorage.setItem(SEASONS_LIST_KEY, JSON.stringify(listedSeasons)); }
  catch { /* Private browsing can disable storage; the server remains authoritative. */ }
}

function migrateV3toV4() {
  const oldData = localStorage.getItem("football_live_board_state_v3");
  if (!oldData) return;
  const newKey = storageKey("2026");
  if (localStorage.getItem(newKey)) return;
  localStorage.setItem(newKey, oldData);
}

// 1) 在 Supabase 项目 -> Settings -> API 里复制
// 2) 前端只放 anon key，不要放 service_role key
const SUPABASE_URL = "https://ptazgpifirvgadacirxe.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EEcva3sroZE2Nd_5irNJUA_b6QLCdPI";

const TEAM_ALIASES = {
  文体法: "文法体",
  文法体: "文法体",
  国教: "国交",
  国交: "国交",
  延长联: "延长",
  悉商: "悉商"
};

const CONFIG = {
  groups: {
    A: ["材料", "计算机", "机自", "力工", "中欧", "延长", "悉商"],
    B: ["未来技术", "管外生", "文法体", "国交", "钱院", "通济", "理学院"]
  },
  knockoutMatches: [
    // 8进4
    { id: "QF1", round: "QF", homeSeed: "A1", awaySeed: "B4", date: "2026-05-11", score: null, penalty: null },
    { id: "QF2", round: "QF", homeSeed: "A3", awaySeed: "B2", date: "2026-05-12", score: null, penalty: null },
    { id: "QF3", round: "QF", homeSeed: "B1", awaySeed: "A4", date: "2026-05-13", score: null, penalty: null },
    { id: "QF4", round: "QF", homeSeed: "B3", awaySeed: "A2", date: "2026-05-14", score: null, penalty: null },
    // 半决赛
    { id: "SF1", round: "SF", homeFrom: "QF1-winner", awayFrom: "QF2-winner", date: "2026-05-18", score: null, penalty: null },
    { id: "SF2", round: "SF", homeFrom: "QF3-winner", awayFrom: "QF4-winner", date: "2026-05-20", score: null, penalty: null },
    // 季军赛
    { id: "Third", round: "Third", homeFrom: "SF1-loser", awayFrom: "SF2-loser", date: "2026-05-27", score: null, penalty: null },
    // 决赛
    { id: "Final", round: "Final", homeFrom: "SF1-winner", awayFrom: "SF2-winner", date: "2026-05-29", score: null, penalty: null }
  ],
  matches: [
    { id: "A-R1-1", date: "2026-03-23", round: 1, group: "A", home: "计算机", away: "悉商", score: [0, 3] },
    { id: "B-R1-1", date: "2026-03-23", round: 1, group: "B", home: "管外生", away: "文法体", score: [1, 7] },
    { id: "A-R1-2", date: "2026-03-25", round: 1, group: "A", home: "机自", away: "力工", score: [5, 0] },
    { id: "B-R1-2", date: "2026-03-25", round: 1, group: "B", home: "国交", away: "钱院", score: [0, 3] },
    { id: "A-R1-3", date: "2026-03-27", round: 1, group: "A", home: "中欧", away: "延长", score: [7, 0] },
    { id: "B-R1-3", date: "2026-03-27", round: 1, group: "B", home: "通济", away: "理学院", score: [0, 4] },
    { id: "A-R2-1", date: "2026-03-30", round: 2, group: "A", home: "材料", away: "计算机", score: [2, 0] },
    { id: "B-R2-1", date: "2026-03-30", round: 2, group: "B", home: "未来技术", away: "管外生", score: [0, 5] },
    { id: "A-R2-2", date: "2026-04-01", round: 2, group: "A", home: "悉商", away: "中欧", score: [1, 2] },
    { id: "B-R2-2", date: "2026-04-01", round: 2, group: "B", home: "文法体", away: "通济", score: [1, 1] },
    { id: "A-R2-3", date: "2026-04-02", round: 2, group: "A", home: "机自", away: "延长", score: [8, 0] },
    { id: "B-R2-3", date: "2026-04-03", round: 2, group: "B", home: "理学院", away: "国交", score: [0, 2] },
    { id: "A-R3-1", date: "2026-04-07", round: 3, group: "A", home: "材料", away: "力工", score: [1, 0] },
    { id: "B-R3-1", date: "2026-04-07", round: 3, group: "B", home: "未来技术", away: "钱院", score: [0, 2] },
    { id: "A-R3-2", date: "2026-04-08", round: 3, group: "A", home: "中欧", away: "计算机", score: null },
    { id: "B-R3-2", date: "2026-04-08", round: 3, group: "B", home: "管外生", away: "通济", score: null },
    { id: "A-R3-3", date: "2026-04-10", round: 3, group: "A", home: "悉商", away: "机自", score: null },
    { id: "B-R3-3", date: "2026-04-10", round: 3, group: "B", home: "文法体", away: "国交", score: null },
    { id: "A-R4-1", date: "2026-04-13", round: 4, group: "A", home: "材料", away: "中欧", score: null },
    { id: "B-R4-1", date: "2026-04-13", round: 4, group: "B", home: "未来技术", away: "通济", score: null },
    { id: "A-R4-2", date: "2026-04-15", round: 4, group: "A", home: "延长", away: "力工", score: null },
    { id: "B-R4-2", date: "2026-04-15", round: 4, group: "B", home: "理学院", away: "钱院", score: null },
    { id: "A-R4-3", date: "2026-04-17", round: 4, group: "A", home: "计算机", away: "机自", score: null },
    { id: "B-R4-3", date: "2026-04-17", round: 4, group: "B", home: "管外生", away: "国交", score: null },
    { id: "A-R5-1", date: "2026-04-20", round: 5, group: "A", home: "材料", away: "延长", score: null },
    { id: "B-R5-1", date: "2026-04-20", round: 5, group: "B", home: "未来技术", away: "理学院", score: null },
    { id: "A-R5-2", date: "2026-04-22", round: 5, group: "A", home: "机自", away: "中欧", score: null },
    { id: "B-R5-2", date: "2026-04-22", round: 5, group: "B", home: "国交", away: "通济", score: null },
    { id: "A-R5-3", date: "2026-04-24", round: 5, group: "A", home: "力工", away: "悉商", score: null },
    { id: "B-R5-3", date: "2026-04-24", round: 5, group: "B", home: "钱院", away: "文法体", score: null },
    { id: "A-R6-1", date: "2026-04-27", round: 6, group: "A", home: "机自", away: "材料", score: null },
    { id: "B-R6-1", date: "2026-04-27", round: 6, group: "B", home: "国交", away: "未来技术", score: null },
    { id: "A-R6-2", date: "2026-04-29", round: 6, group: "A", home: "延长", away: "悉商", score: null },
    { id: "B-R6-2", date: "2026-04-29", round: 6, group: "B", home: "文法体", away: "理学院", score: null },
    { id: "A-R6-3", date: "2026-04-30", round: 6, group: "A", home: "力工", away: "计算机", score: null },
    { id: "B-R6-3", date: "2026-04-30", round: 6, group: "B", home: "管外生", away: "钱院", score: null },
    { id: "A-R7-1", date: "2026-05-06", round: 7, group: "A", home: "材料", away: "悉商", score: null },
    { id: "B-R7-1", date: "2026-05-06", round: 7, group: "B", home: "未来技术", away: "文法体", score: null },
    { id: "A-R7-2", date: "2026-05-07", round: 7, group: "A", home: "延长", away: "计算机", score: null },
    { id: "B-R7-2", date: "2026-05-07", round: 7, group: "B", home: "理学院", away: "管外生", score: null },
    { id: "A-R7-3", date: "2026-05-08", round: 7, group: "A", home: "中欧", away: "力工", score: null },
    { id: "B-R7-3", date: "2026-05-08", round: 7, group: "B", home: "通济", away: "钱院", score: null }
  ]
};

const INITIAL_SCORERS = [
  { player: "张云颉", team: "悉商", goals: 1 }, { player: "侯翰青", team: "悉商", goals: 2 },
  { player: "胡雨昂", team: "悉商", goals: 1 }, { player: "依木兰尼", team: "管外生", goals: 2 },
  { player: "俞毅瑞", team: "文法体", goals: 2 }, { player: "艾力西尔", team: "文法体", goals: 3 },
  { player: "巴合卓力:胡尔曼别克", team: "文法体", goals: 1 }, { player: "麦热班", team: "文法体", goals: 1 },
  { player: "阿卜杜扎伊", team: "文法体", goals: 1 }, { player: "吴昊儒", team: "机自", goals: 6 },
  { player: "叶华", team: "机自", goals: 1 }, { player: "胡忠豪", team: "中欧", goals: 1 },
  { player: "金楚恒", team: "中欧", goals: 1 }, { player: "黄梓桓", team: "中欧", goals: 1 },
  { player: "ROBALO BAPTISTE PAUL VALE", team: "中欧", goals: 1 }, { player: "ISARTI ANAS", team: "中欧", goals: 1 },
  { player: "AMINE KHALIL", team: "中欧", goals: 2 }, { player: "郭仪城", team: "理学院", goals: 2 },
  { player: "陈俊希", team: "理学院", goals: 1 }, { player: "梁荣峰", team: "材料", goals: 2 },
  { player: "阿依哈尔", team: "管外生", goals: 1 }, { player: "陶涛", team: "管外生", goals: 2 },
  { player: "IGNACIO FERVANDEZ", team: "中欧", goals: 1 }, { player: "朱鑫磊", team: "中欧", goals: 1 },
  { player: "梁晓明", team: "通济", goals: 1 }, { player: "杨俊烨", team: "机自", goals: 2 },
  { player: "经童", team: "机自", goals: 1 }, { player: "张轩玮", team: "机自", goals: 1 },
  { player: "刘昀东", team: "机自", goals: 1 }, { player: "刘子尧", team: "机自", goals: 1 },
  { player: "Said", team: "国交", goals: 1 }, { player: "Alejandro", team: "国交", goals: 1 },
  { player: "金星光", team: "材料", goals: 1 }, { player: "王恩祈", team: "钱院", goals: 2 }
];

const INITIAL_CARDS = [
  { player: "张弛", team: "悉商", yellow: 1, red: 0, suspended: false }, { player: "依木兰尼", team: "管外生", yellow: 1, red: 0, suspended: false },
  { player: "许书豪", team: "文法体", yellow: 1, red: 0, suspended: false }, { player: "刘昀东", team: "机自", yellow: 1, red: 0, suspended: false },
  { player: "任锦瑞", team: "延长", yellow: 1, red: 0, suspended: false }, { player: "梁荣峰", team: "材料", yellow: 2, red: 0, suspended: false },
  { player: "ISARTI ANAS", team: "中欧", yellow: 1, red: 0, suspended: false }, { player: "黄梓桓", team: "中欧", yellow: 1, red: 0, suspended: false },
  { player: "Youssif", team: "国交", yellow: 1, red: 0, suspended: false }, { player: "金星光", team: "材料", yellow: 1, red: 0, suspended: false },
  { player: "童俊辉", team: "力工", yellow: 1, red: 0, suspended: false }, { player: "王博涵", team: "力工", yellow: 1, red: 0, suspended: false },
  { player: "王东瑞", team: "力工", yellow: 1, red: 0, suspended: false }
];

const state = {
  currentSeason: "2026",
  groupATeams: [...CONFIG.groups.A],
  groupBTeams: [...CONFIG.groups.B],
  matchSchedule: CONFIG.matches.map((m) => ({ ...m })),
  knockoutSchedule: CONFIG.knockoutMatches.map((m) => ({ ...m })),
  matches: CONFIG.matches.map((m) => ({ ...m })),
  knockoutMatches: CONFIG.knockoutMatches.map((m) => ({ ...m })),
  scorers: INITIAL_SCORERS.map((s) => ({ ...s, id: makeId() })),
  cards: INITIAL_CARDS.map((c) => ({ ...c, id: makeId() })),
  players: [],
  matchMedia: [],
  cardRules: { yellowThreshold: 2 },
  mode: "local",
  canEdit: false,
  isMediaOnly: false,
  supabase: null,
  adminUsers: [],
  adminRole: "",
  canManageAdmins: false,
  lastNoticeHash: "",
  parseInProgress: false
};

function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeTeamName(raw) { return TEAM_ALIASES[raw?.trim()] || raw?.trim(); }
function normalizePlayerName(raw) { return raw.replace(/\s+/g, " ").trim(); }
function formatDate(dateStr) { const [, m, d] = dateStr.split("-"); return `${Number(m)}月${Number(d)}日`; }
function buildDateStr(m, d) { return `${state.currentSeason}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }

function loadLocal() {
  const year = state.currentSeason;
  const legacy = year === "2026";
  state.groupATeams = legacy ? [...CONFIG.groups.A] : [];
  state.groupBTeams = legacy ? [...CONFIG.groups.B] : [];
  state.matches = legacy ? CONFIG.matches.map((m) => ({ ...m })) : [];
  state.knockoutMatches = legacy ? CONFIG.knockoutMatches.map((m) => ({ ...m })) : [];
  state.matchSchedule = state.matches.map((m) => ({ ...m }));
  state.knockoutSchedule = state.knockoutMatches.map((m) => ({ ...m }));
  state.scorers = legacy ? INITIAL_SCORERS.map((s) => ({ ...s, id: makeId() })) : [];
  state.cards = legacy ? INITIAL_CARDS.map((c) => ({ ...c, id: makeId() })) : [];
  state.players = [];
  state.matchMedia = [];
  state.lastNoticeHash = "";
  state.cardRules = { yellowThreshold: legacy ? 2 : 3 };
  try {
    const key = storageKey(year);
    // A practice draw or mock score can never stand in for published results.
    const raw = localStorage.getItem(state.mode === "offline" ? key + "_public" : key);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (parsed.season && parsed.season !== year) return false;
    if (Array.isArray(parsed.matchSchedule)) state.matchSchedule = parsed.matchSchedule;
    if (Array.isArray(parsed.knockoutSchedule)) state.knockoutSchedule = parsed.knockoutSchedule;
    if (Array.isArray(parsed.groupATeams)) state.groupATeams = parsed.groupATeams;
    if (Array.isArray(parsed.groupBTeams)) state.groupBTeams = parsed.groupBTeams;
    if (Array.isArray(parsed.matches)) state.matches = parsed.matches;
    if (Array.isArray(parsed.knockoutMatches)) state.knockoutMatches = parsed.knockoutMatches;
    if (Array.isArray(parsed.scorers)) state.scorers = parsed.scorers;
    if (Array.isArray(parsed.cards)) state.cards = parsed.cards;
    if (state.mode === "local" && Array.isArray(parsed.players)) state.players = parsed.players;
    if (parsed.cardRules) Object.assign(state.cardRules, parsed.cardRules);
    if (typeof parsed.lastNoticeHash === "string") state.lastNoticeHash = parsed.lastNoticeHash;
    if (Array.isArray(parsed.matchMedia)) state.matchMedia = parsed.matchMedia;
    return true;
  } catch { return false; }
}

function saveLocal() {
  if (state.mode === "offline") return;
  const shared = state.mode === "cloud";
  const key = storageKey(state.currentSeason) + (shared ? "_public" : "");
  const cache = {
    season: state.currentSeason,
    matchSchedule: state.matchSchedule,
    knockoutSchedule: state.knockoutSchedule,
    groupATeams: state.groupATeams,
    groupBTeams: state.groupBTeams,
    matches: state.matches,
    knockoutMatches: state.knockoutMatches,
    scorers: state.scorers,
    cards: state.cards,
    players: shared ? [] : state.players,
    matchMedia: state.matchMedia,
    cardRules: state.cardRules,
    lastNoticeHash: state.lastNoticeHash
  };
  try { localStorage.setItem(key, JSON.stringify(cache)); }
  catch (error) { if (!shared) throw error; }
}

function useOfflineSeason() {
  state.mode = "offline";
  state.supabase = null;
  cloudBaseline = null;
  clearAdminSession();
  const cached = loadLocal();
  const complete=!cached && state.currentSeason==="2026" && Spectator.fallback();
  const source = complete ? "2026 赛季档案 · 个人榜需联网" : cached ? "本机缓存，可能不是最新" : state.currentSeason === "2026" ? "历史资料，非实时赛果" : "暂无本机缓存";
  state.syncStatus = `云端不可用 · 只读 · ${source}`;
}

async function switchSeason(newSeason) {
  if (!/^\d{4}$/.test(newSeason) || state.cloudSaving) {
    renderSeasonSelector();
    return false;
  }
  const request = ++seasonRequest;
  const changedSeason = state.currentSeason !== newSeason;
  if (changedSeason) document.getElementById("cupNotice").hidden = true;
  cloudBaseline = null;
  state.currentSeason = newSeason;
  state.seasonLoading = true;
  if (state.mode === "cloud") {
    state.canEdit = false;
    state.syncStatus = `正在加载 ${newSeason} 赛季…`;
    updateModeUI();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15000);
    try {
      await loadCloudData(controller.signal);
      if (request !== seasonRequest) return false;
      state.canEdit = ["owner", "admin", "media_editor"].includes(state.adminRole);
    } catch {
      if (request !== seasonRequest) return false;
      useOfflineSeason();
    } finally { window.clearTimeout(timer); }
  } else if (state.mode === "offline") useOfflineSeason();
  else loadLocal();
  state.seasonLoading = false;
  const url = new URL(window.location.href);
  url.searchParams.set("season", newSeason);
  if (changedSeason) { url.searchParams.delete("team"); url.searchParams.delete("match"); }
  if (url.protocol !== "file:") window.history.replaceState(null, "", url);
  renderSeasonSelector();
  populateTeamSelects();
  if (changedSeason) {
    for (const id of ["playerForm", "scorerForm", "cardForm", "quickDeleteScorerForm", "quickDeleteCardForm", "mediaUploadForm"]) {
      document.getElementById(id)?.reset();
    }
    for (const id of ["groupStartDate", "planEnd", "planBlocked", "pastePlayersInput", "noticeInput", "excelFileInput", "importBackupInput"]) {
      const input = document.getElementById(id);
      if (input) input.value = "";
    }
    const force = document.querySelector("#forceParseNotice");
    if (force) force.checked = false;
    document.querySelectorAll("datalist, #seasonConfigResult, #playerPoolResult, #parseResult, #backupResult, #mediaUploadResult")
      .forEach((el) => { el.textContent = ""; });
  }
  const summary = document.querySelector("#summaryDate");
  if (summary) summary.value = state.matches.filter((m) => m.score).map((m) => m.date).sort().pop() || "";
  const mediaFilter = document.querySelector("#mediaDateFilter");
  if (mediaFilter) mediaFilter.value = "";
  renderAll();
  return state.mode !== "offline";
}

function hashText(text) {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash) + text.charCodeAt(i);
    hash |= 0;
  }
  return String(hash);
}

function dedupeScorers() {
  const map = new Map();
  state.scorers.forEach((s) => {
    const key = `${s.team}|${s.player}`;
    const goals = Number(s.goals) || 0;
    if (!map.has(key)) {
      map.set(key, { id: s.id || makeId(), team: s.team, player: s.player, goals });
    } else {
      // 去重时保留较大值，避免重复写入导致进球数翻倍
      map.get(key).goals = Math.max(map.get(key).goals, goals);
    }
  });
  state.scorers = [...map.values()];
}

function dedupeCards() {
  const map = new Map();
  state.cards.forEach((c) => {
    const key = `${c.team}|${c.player}`;
    const yellow = Number(c.yellow) || 0;
    const red = Number(c.red) || 0;
    const suspended = !!c.suspended;
    if (!map.has(key)) {
      map.set(key, { id: c.id || makeId(), team: c.team, player: c.player, yellow, red, suspended });
    } else {
      const row = map.get(key);
      row.yellow = Math.max(row.yellow, yellow);
      row.red = Math.max(row.red, red);
      row.suspended = row.suspended || suspended;
    }
  });
  state.cards = [...map.values()];
}

function normalizeState() {
  dedupeScorers();
  dedupeCards();
  autoUpdateSuspensions();
}

function updateModeUI() {
  const badge = document.querySelector("#modeBadge");
  const backendStatus = document.querySelector("#backendStatus");
  const adminOnly = document.querySelectorAll(".admin-only");
  const mediaEditorOnly = document.querySelectorAll(".media-editor-only");
  const adminManageForm = document.querySelector("#adminManageForm");
  const adminManageResult = document.querySelector("#adminManageResult");
  const email = state.currentUserEmail || "";
  const isFullAdmin = state.canEdit && !state.isMediaOnly;
  const label = state.mode === "local" ? "本机演示" : state.isMediaOnly ? "媒体编辑" :
    state.canManageAdmins ? "超级管理员" : "赛事管理员";
  badge.textContent = state.canEdit ? `${label} (${email})` : "只读浏览模式";
  backendStatus.textContent = state.syncStatus || (state.mode === "cloud" ? "已连接赛事数据库" : "本机演示");
  document.body.classList.toggle("is-admin", isFullAdmin);
  document.body.classList.toggle("can-media", state.canEdit);
  const sync = document.querySelector("#syncMessage");
  sync.hidden = !state.syncStatus;
  sync.textContent = state.syncStatus || "";
  if (state.mode === "offline") {
    const retry = document.createElement("button");
    retry.textContent = state.seasonLoading ? "连接中…" : "重新连接";
    retry.disabled = state.seasonLoading;
    retry.onclick = reconnectBoard;
    sync.append("　", retry);
  }
  document.querySelector("#adminLoginForm").hidden = state.mode !== "cloud";
  document.querySelector("#refreshScores").hidden = !canRefreshScores();
  ScoreFeed.sync();
  document.querySelector("#staffPanel").hidden = !state.canManageAdmins || !isFullAdmin;
  StaffInvites.sync();
  adminOnly.forEach((el) => el.classList.toggle("hidden", !isFullAdmin));
  mediaEditorOnly.forEach((el) => el.classList.toggle("hidden", !state.canEdit));
  if (adminManageForm) adminManageForm.classList.toggle("hidden", !state.canManageAdmins || !isFullAdmin);
  if (adminManageResult && !state.canManageAdmins) adminManageResult.textContent = isFullAdmin ? "仅超级管理员可管理管理员名单。" : "";
}

function teamStats(groupCode) {
  const teams = groupCode === "A" ? state.groupATeams : state.groupBTeams;
  if (!teams || teams.length === 0) return [];
  if (state.currentSeason !== "2026") {
    return Rankings.calculate(teams, state.matches.filter(m => m.group === groupCode), state.cardRules?.tieDecisions);
  }
  const map = Object.fromEntries(teams.map((t) => [t, { team: t, played: 0, win: 0, draw: 0, lose: 0, gf: 0, ga: 0, gd: 0, points: 0 }]));
  state.matches.filter((m) => m.group === groupCode && Array.isArray(m.score)).forEach((m) => {
    const [h, a] = m.score; const home = map[m.home]; const away = map[m.away];
    if (!home || !away) return; // 跳过球队名单中不存在的队伍
    home.played += 1; away.played += 1; home.gf += h; home.ga += a; away.gf += a; away.ga += h;
    if (h > a) { home.win += 1; away.lose += 1; home.points += 3; }
    else if (h < a) { away.win += 1; home.lose += 1; away.points += 3; }
    else { home.draw += 1; away.draw += 1; home.points += 1; away.points += 1; }
  });
  return Object.values(map).map((x) => ({ ...x, gd: x.gf - x.ga }))
    .sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf || a.team.localeCompare(b.team, "zh-CN"));
}

function renderStandings(groupCode, selector) {
  const tbody = document.querySelector(selector);
  const before = new Map();
  if (tbody.dataset.season===state.currentSeason && !state.seasonLoading) {
    tbody.querySelectorAll("[data-team]").forEach(button=>{
      before.set(button.dataset.team,Number(button.closest("tr").cells[0].textContent));
    });
  }
  tbody.dataset.season=state.currentSeason;
  const finished = isGroupComplete(groupCode);
  const rows = teamStats(groupCode);
  tbody.innerHTML = rows.map((r, i) => {
    const name = DomUtils.escapeHtml(r.team);
    const pending = r.pendingTie && finished;
    const rank = pending ? "待定" : (r.played || finished ? i + 1 : "–");
    const delta=before.get(r.team)-rank;
    const shift=delta ? ' class="rank-move '+(delta>0?"up":"down")+'" data-shift="'+(delta>0?"↑":"↓")+Math.abs(delta)+'" aria-label="第 '+rank+' 名，'+(delta>0?"上升":"下降")+Math.abs(delta)+' 位"' : "";
    return `<tr class="${i < 4 && r.played && !pending ? "qualify" : ""}">
    <td${shift}>${rank}</td><td><button class="team-link" data-team="${name}">${Cup.crest(r.team)}${name}</button></td>
    <td>${r.played}</td><td>${r.win}</td><td>${r.draw}</td><td>${r.lose}</td>
    <td>${r.gf}</td><td>${r.ga}</td><td>${r.gd > 0 ? "+" : ""}${r.gd}</td><td>${r.points}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="10" class="empty">等待公布分组</td></tr>';
}

function isGroupComplete(groupCode) {
  const teams = groupCode === "A" ? state.groupATeams : state.groupBTeams;
  return ScheduleUtils.completeRoundRobin(teams, state.matches.filter(m => m.group === groupCode));
}

function getMatchWinner(match) {
  if (!ScheduleUtils.validScore(match?.score)) return null;
  const [home, away] = match.score;
  const result = home === away ? match.penalty : match.score;
  if (!ScheduleUtils.validScore(result) || result[0] === result[1]) return null;
  return result[0] > result[1] ? { winner: "home", loser: "away" } : { winner: "away", loser: "home" };
}

function qualifiedSeeds() {
  const seeds = {};
  if (!isGroupComplete("A") || !isGroupComplete("B")) return seeds;
  for (const group of ["A", "B"]) {
    teamStats(group).slice(0, 4).forEach((row, i) => {
      if (!row.pendingTie) seeds[group + (i + 1)] = row.team;
    });
  }
  return Object.keys(seeds).length === 8 ? seeds : {};
}

// Only resolve a team when the prerequisite match has two known sides and a winner.
function getKnockoutMatchTeams(matchId, seeds = qualifiedSeeds()) {
  const match = state.knockoutMatches.find(m => m.id === matchId);
  if (!match) return { home: null, away: null };
  if (match.round === "QF") {
    return { home: seeds[match.homeSeed] || null, away: seeds[match.awaySeed] || null };
  }
  const previousRound = match.round === "SF" ? "QF" : "SF";
  return {
    home: resolveKnockoutTeam(match.homeFrom, seeds, previousRound),
    away: resolveKnockoutTeam(match.awayFrom, seeds, previousRound)
  };
}

function resolveKnockoutTeam(fromRef, seeds = qualifiedSeeds(), previousRound) {
  const ref = /^(.*)-(winner|loser)$/.exec(fromRef || "");
  if (!ref) return null;
  const match = state.knockoutMatches.find(m => m.id === ref[1]);
  if (!match || (previousRound && match.round !== previousRound)) return null;
  const result = getMatchWinner(match);
  if (!result) return null;
  const teams = getKnockoutMatchTeams(match.id, seeds);
  return teams.home && teams.away ? teams[result[ref[2]]] : null;
}

function knockoutSource(match, side) {
  if (match[side + "Seed"]) return match[side + "Seed"];
  return String(match[side + "From"] || "—").replace(/^\d{4}-/, "").replace(/-winner$/, "胜").replace(/-loser$/, "负");
}

function renderKnockout() {
  Finals.bracket();
  scheduleKnockoutArrowDraw();
}

function drawKnockoutArrows() {
  Finals.connect();
}

let knockoutArrowFrame = null;
function scheduleKnockoutArrowDraw() {
  if (knockoutArrowFrame !== null) return;
  knockoutArrowFrame = window.requestAnimationFrame(() => {
    knockoutArrowFrame = null;
    drawKnockoutArrows();
  });
}

function matchDateEditor(match, knockout = false) {
  if (!state.canEdit || state.isMediaOnly) return match.date ? DomUtils.escapeHtml(formatDate(match.date)) : "日期待定";
  const prefix = knockout ? "ko-" : "";
  const id = DomUtils.escapeHtml(match.id);
  const year = DomUtils.escapeHtml(state.currentSeason);
  const slot = state.cardRules.fixtures?.[match.id] || {};
  return `<div class="match-date-editor">
    <input type="date" class="match-date-input" id="${prefix}date-${id}" aria-label="比赛日期" min="${year}-01-01" max="${year}-12-31" value="${DomUtils.escapeHtml(match.date || "")}" />
    <input type="time" id="slot-time-${id}" aria-label="开球时间" value="${DomUtils.escapeHtml(slot.time||"")}" />
    <input id="slot-venue-${id}" aria-label="场地" maxlength="30" placeholder="场地" value="${DomUtils.escapeHtml(slot.venue||"")}" />
    <button type="button" class="secondary" data-action="save-${prefix}date" data-id="${id}">改期</button>
  </div>`;
}

function scoreInputs(match, disabled, knockout = false) {
  const prefix = knockout ? "ko-" : "";
  const id = DomUtils.escapeHtml(match.id);
  function pair(score, penalty) {
    return ["home", "away"].map((side, index) => {
      const label = (index ? "客队" : "主队") + (penalty ? "点球" : "比分");
      return `<input class="score-box${penalty ? " ko-penalty" : ""}" type="number" min="0" step="1" inputmode="numeric"
        id="${prefix}${penalty ? "pen-" : ""}${side}-${id}" aria-label="${label}" placeholder="${penalty ? "点球" : "—"}"
        value="${ScheduleUtils.validScore(score) ? score[index] : ""}" ${disabled ? "disabled" : ""} />`;
    }).join("");
  }
  const suggested=match.score ?? state.cardRules.fixtures?.[match.id]?.live?.score;
  return pair(suggested, false) + (knockout ? pair(match.penalty, true) : "");
}

function renderMatches() {
  const container = document.querySelector("#matchInputList");
  const rows = [...state.matches].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const editable = state.canEdit && !state.isMediaOnly;
  const locked = state.knockoutMatches.some(m => Array.isArray(m.score)||state.cardRules.fixtures?.[m.id]?.live);
  container.innerHTML = rows.map(m => {
    const played = ScheduleUtils.validScore(m.score);
    const id = DomUtils.escapeHtml(m.id);
    const ops = editable && !locked
      ? `<button data-action="save-match" data-id="${id}">保存</button>
         <button class="secondary" data-action="clear-match" data-id="${id}" ${played ? "" : "disabled"}>清除</button>`
      : `<span>${locked ? "淘汰赛已开始" : "只读"}</span>`;
    return `<div class="match-row">
      ${matchDateEditor(m)}<div>第${Number(m.round) || 0}轮 ${DomUtils.escapeHtml(m.group)}组</div><div>${DomUtils.escapeHtml(m.home)} vs ${DomUtils.escapeHtml(m.away)}</div>
      ${scoreInputs(m, !editable || locked)}
      <div>${ops} ${editable && (played || !locked) ? `<button class="secondary" data-record="${id}">${played?"事件":"临时比分"}</button>`:""} <span class="${played ? "tag-played" : "tag-pending"}">${played ? "已录入" : state.cardRules.fixtures?.[m.id]?.live?"进行中":"未开赛"}</span></div>
    </div>`;
  }).join("");
}

function renderUpcoming() {
  MatchCentre.render();
}

function renderMatchMedia() {
  const gallery = document.querySelector("#matchMediaGallery");
  const emptyHint = document.querySelector("#mediaEmptyHint");
  const dateFilter = document.querySelector("#mediaDateFilter");
  if (!gallery) return;

  if (state.mode === "cloud" && state.mediaStatus === "idle" && !state.seasonLoading &&
      !document.querySelector("#panel-media").classList.contains("hidden")) {
    loadMatchMediaCloud();
  }

  const filterDate = dateFilter.value;
  const filtered = state.matchMedia.filter(m => !filterDate || m.media_date === filterDate);
  if (filtered.length === 0) {
    emptyHint.style.display = "block";
    emptyHint.textContent = "暂无上传的图片或视频。";
    if (state.mode === "cloud" && state.mediaStatus === "loading") emptyHint.textContent = "正在读取比赛影像…";
    if (state.mode === "cloud" && state.mediaStatus === "error") {
      emptyHint.textContent = "影像暂时不可用。";
      const retry = document.createElement("button");
      retry.textContent = "重新加载";
      retry.onclick = () => { state.mediaStatus = "idle"; renderMatchMedia(); };
      emptyHint.append(retry);
    }
    gallery.innerHTML = "";
  } else {
    emptyHint.style.display = "none";
  }
  gallery.innerHTML = filtered.map((m) => {
    const publicUrl = DomUtils.escapeHtml(m.public_url);
    const description = DomUtils.escapeHtml(m.description || "");
    const id = DomUtils.escapeHtml(m.id);
    const mediaEl = m.media_type === "video"
      ? `<video src="${publicUrl}" preload="metadata" controls></video>`
      : `<img src="${publicUrl}" alt="${description}" loading="lazy" />`;
    const desc = m.description ? `<span class="media-card-desc">${description}</span>` : "";
    const delBtn = state.canEdit
      ? `<button class="media-delete-btn" data-action="delete-media" data-id="${id}">删除</button>`
      : "";
    return `<div class="media-card" data-media-id="${id}">
      ${mediaEl}
      <div class="media-card-body">
        ${desc}
        <span class="media-card-date">${DomUtils.escapeHtml(m.media_date)}</span>
        ${delBtn}
      </div>
    </div>`;
  }).join("");

  // Lightbox for images
  if (!gallery.dataset.bound) {
    gallery.dataset.bound = "1";
    gallery.addEventListener("click", (e) => {
      const img = e.target.closest("img");
      if (!img || img.closest(".media-delete-btn")) return;
      const overlay = document.createElement("div");
      overlay.className = "media-lightbox";
      const bigImg = document.createElement("img");
      bigImg.src = img.src;
      overlay.appendChild(bigImg);
      overlay.addEventListener("click", () => overlay.remove());
      document.body.appendChild(overlay);
    });
  }
}

async function uploadMatchMedia(file, mediaDate, description) {
  if (state.mode === "cloud" && state.supabase) {
    const ext = file.name.split(".").pop().toLowerCase();
    const mediaType = file.type.startsWith("video/") ? "video" : "image";
    const storagePath = `${state.currentSeason}/${mediaDate}/${makeId()}.${ext}`;

    const { error: uploadErr } = await state.supabase.storage
      .from("match-media")
      .upload(storagePath, file, { upsert: false });

    if (uploadErr) throw uploadErr;

    const { data: urlData } = state.supabase.storage
      .from("match-media")
      .getPublicUrl(storagePath);

    const record = {
      id: makeId(),
      season: state.currentSeason,
      media_date: mediaDate,
      media_type: mediaType,
      storage_path: storagePath,
      public_url: urlData.publicUrl,
      description: description || null
    };

    const { error: dbErr } = await state.supabase.from("match_media").insert(record);
    if (dbErr) throw dbErr;

    state.matchMedia.push(record);
    saveLocal();
    renderMatchMedia();
    return record;
  }

  // Local mode: read as data URL and store
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const mediaType = file.type.startsWith("video/") ? "video" : "image";
      const record = {
        id: makeId(),
        season: state.currentSeason,
        media_date: mediaDate,
        media_type: mediaType,
        storage_path: null,
        public_url: reader.result,
        description: description || null
      };
      state.matchMedia.push(record);
      saveLocal();
      renderMatchMedia();
      resolve(record);
    };
    reader.onerror = () => reject(new Error("文件读取失败"));
    reader.readAsDataURL(file);
  });
}

async function deleteMatchMedia(mediaId) {
  if (!confirm("确定删除这条媒体？")) return;
  const record = state.matchMedia.find((m) => m.id === mediaId);
  if (!record) return;

  if (state.mode === "cloud" && state.supabase && record.storage_path) {
    const { error: storageErr } = await state.supabase.storage
      .from("match-media")
      .remove([record.storage_path]);
    if (storageErr) console.warn("Storage delete failed:", storageErr);

    const { error: dbErr } = await state.supabase
      .from("match_media")
      .delete()
      .eq("id", mediaId)
      .eq("season", state.currentSeason);
    if (dbErr) console.warn("DB delete failed:", dbErr);
  }

  state.matchMedia = state.matchMedia.filter((m) => m.id !== mediaId);
  saveLocal();
  renderMatchMedia();
}

async function loadMatchMediaCloud() {
  const request = seasonRequest, season = state.currentSeason;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  state.mediaStatus = "loading";
  try {
    const { data, error } = await state.supabase.from("match_media").select("*")
      .eq("season", season).order("created_at", { ascending: false }).abortSignal(controller.signal);
    if (request !== seasonRequest || state.mode !== "cloud") return;
    if (error || !Array.isArray(data)) throw error || new Error("影像列表读取失败");
    // An upload may have finished while the gallery request was still running.
    const byId = new Map([...state.matchMedia, ...data].map(item => [item.id, item]));
    state.matchMedia = [...byId.values()];
    state.mediaStatus = "ready";
    saveLocal();
  } catch {
    if (request !== seasonRequest || state.mode !== "cloud") return;
    state.mediaStatus = "error";
  } finally { clearTimeout(timer); }
  renderMatchMedia();
}

function renderKnockoutInputs() {
  const container = document.querySelector("#knockoutInputList");
  const rounds = ["QF", "SF", "Third", "Final"];
  const labels = { QF: "八强赛", SF: "半决赛", Third: "季军赛", Final: "决赛" };
  const seeds = qualifiedSeeds();
  const editable = state.canEdit && !state.isMediaOnly;
  const sorted = [...state.knockoutMatches].sort((a, b) => rounds.indexOf(a.round) - rounds.indexOf(b.round));
  container.innerHTML = sorted.map(m => {
    const { home, away } = getKnockoutMatchTeams(m.id, seeds);
    const ready = !!(home && away);
    const played = ScheduleUtils.validScore(m.score);
    const id = DomUtils.escapeHtml(m.id);
    const ops = editable
      ? `<button data-action="save-ko" data-id="${id}" ${ready ? "" : "disabled"}>保存</button>
         <button class="secondary" data-action="clear-ko" data-id="${id}" ${played ? "" : "disabled"}>清除</button>`
      : "<span>只读</span>";
    const status = !ready ? "对阵待定" : played ? "已录入" : state.cardRules.fixtures?.[m.id]?.live?"进行中":"未开赛";
    return `<div class="match-row ko-input-row">
      <div class="ko-label">${labels[m.round] || "淘汰赛"} · ${DomUtils.escapeHtml(m.id.replace(/^\d{4}-/, ""))}${matchDateEditor(m, true)}</div>
      <div class="ko-teams"><span>${DomUtils.escapeHtml(home || knockoutSource(m, "home"))}</span><span class="vs">vs</span><span>${DomUtils.escapeHtml(away || knockoutSource(m, "away"))}</span></div>
      ${scoreInputs(m, !editable || !ready, true)}
      <div>${ops} ${editable && ready ? `<button class="secondary" data-record="${id}">${played?"事件":"临时比分"}</button>`:""} <span class="${played ? "tag-played" : "tag-pending"}">${status}</span></div>
    </div>`;
  }).join("");
}

function statSource(row, kind) {
  if (!state.canEdit) return "-";
  if (!row.manual) return '<span class="hint">来自比赛</span>';
  const action = row.linked.length ? "仅删手工" : "删除";
  return '<button class="danger" data-action="remove-'+kind+'" data-id="'+DomUtils.escapeHtml(row.id)+'">'+action+'</button>';
}

function renderScorers() {
  const tbody = document.querySelector("#scorersTable tbody");
  const sorted = SeasonStats.current().scorers;
  tbody.innerHTML = sorted.map((s, i) => `<tr>
    <td>${i + 1}</td><td>${Spectator.playerButton(s)}</td><td>${DomUtils.escapeHtml(s.team)}</td><td>${Number(s.goals) || 0}</td>
    <td>${statSource(s,"scorer")}</td>
  </tr>`).join("");
  Spectator.filterRanks("scorers");
}

function renderCards() {
  const tbody = document.querySelector("#cardsTable tbody");
  const threshold = state.cardRules?.yellowThreshold || 2;
  const is2026 = state.currentSeason === "2026";
  const sorted = SeasonStats.current().cards;
  tbody.innerHTML = sorted.map((c, i) => {
    let statusText;
    let rowClass = "";
    if (is2026) {
      // 2026: old style — just show yellow+red total
      statusText = c.yellow + c.red || "-";
    } else {
      // 2027+: suspension tracking
      const remaining = pendingReds(c);
      if (remaining) {
        statusText = "红牌停赛 " + remaining + " 场";
        rowClass = "row-suspended";
      } else if (c.suspended) {
        statusText = "累计黄牌停赛";
        rowClass = "row-suspended";
      } else if (c.yellow >= threshold) {
        statusText = "⚠️ 已达阈值（下场停赛）";
        rowClass = "row-warning";
      } else if (c.yellow === threshold - 1) {
        statusText = "差 1 黄停赛";
        rowClass = "row-warning";
      } else {
        statusText = "-";
      }
    }
    return `<tr class="${rowClass}">
      <td>${i + 1}</td><td>${Spectator.playerButton(c)}</td><td>${DomUtils.escapeHtml(c.team)}</td><td>${Number(c.yellow) || 0}</td><td>${Number(c.red) || 0}</td><td>${DomUtils.escapeHtml(statusText)}</td>
      <td>${statSource(c,"card")}</td>
    </tr>`;
  }).join("");
  Spectator.filterRanks("cards");
}

function pendingReds(card) {
  return Math.max(0, card.red - (state.cardRules?.servedReds?.[card.id] || 0) - (card.servedEventReds || 0));
}

// Auto-update suspension flags based on yellow count vs threshold
// Only enabled for new seasons (2027+), not 2026
function autoUpdateSuspensions() {
  if (state.currentSeason === "2026") return;
  const threshold = state.cardRules?.yellowThreshold || 2;
  state.cards.forEach((c) => {
    c.suspended = c.yellow >= threshold;
  });
}

// Clear suspensions for players whose teams just played
// Only active for new seasons (2027+), not 2026
function clearSuspensionsForTeams(homeTeam, awayTeam, fixtureId) {
  return SeasonStats.serve(state, MatchCentre.games(), [homeTeam,awayTeam], fixtureId);
}

function populateTeamSelects() {
  const allTeams = [...state.groupATeams, ...state.groupBTeams];
  const options = `<option value="">选择队伍</option>${allTeams.map((t) => `<option value="${DomUtils.escapeHtml(t)}">${DomUtils.escapeHtml(t)}</option>`).join("")}`;
  document.querySelector("#playerTeam").innerHTML = options;
  document.querySelector("#cardPlayerTeam").innerHTML = options;
  const qs = document.querySelector("#quickDeleteScorerTeam");
  const qc = document.querySelector("#quickDeleteCardTeam");
  if (qs) qs.innerHTML = options;
  if (qc) qc.innerHTML = options;
}

function renderSeasonSelector() {
  const sel = document.querySelector("#seasonSelector");
  if (!sel) return;
  const seasons = getKnownSeasons();
  sel.innerHTML = seasons.map((s) => `<option value="${DomUtils.escapeHtml(s)}" ${s === state.currentSeason ? "selected" : ""}>${DomUtils.escapeHtml(s)} 赛季</option>`).join("");
}

function renderAll() {
  normalizeState();
  renderStandings("A", "#tableA tbody");
  renderStandings("B", "#tableB tbody");
  renderKnockout();
  renderMatches();
  renderUpcoming();
  renderKnockoutInputs();
  renderScorers();
  renderCards();
  renderAdminUsers();
  renderPlayerPool();
  renderSeasonConfigLists();
  RosterReview.actions();
  renderCardRulesUI();
  renderMatchMedia();
  updateModeUI();
}

function renderAdminUsers() {
  const tbody = document.querySelector("#adminUsersTable tbody");
  if (!tbody) return;
  const rows = [...state.adminUsers].sort((a, b) => a.email.localeCompare(b.email, "zh-CN"));
  const roleLabel = { owner: "超级管理员", admin: "赛事管理员", media_editor: "媒体编辑" };
  tbody.innerHTML = rows.map((u) => {
    const protectedAccount = u.role === "owner" || u.email.toLowerCase() === state.currentUserEmail.toLowerCase();
    const action = u.is_active ? "禁用" : "启用";
    return `<tr>
      <td>${DomUtils.escapeHtml(u.email)}</td>
      <td>${DomUtils.escapeHtml(roleLabel[u.role] || u.role || "管理员")}</td>
      <td>${u.is_active ? "启用" : "禁用"}</td>
      <td><button data-action="toggle-admin" data-email="${DomUtils.escapeHtml(u.email)}" ${protectedAccount || !state.canManageAdmins ? "disabled" : ""}>${action}</button></td>
    </tr>`;
  }).join("");
}

// UI guard for accidental self-demotion. The database still enforces who may write.
async function changeStaff(email, role, active, existing) {
  const allowed = ["admin","media_editor"];
  if (typeof email !== "string" || !/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error("请核对登录邮箱。");
  if (state.mode !== "cloud" || !state.canManageAdmins || state.adminRole !== "owner" ||
      !state.currentUserEmail || !email || !allowed.includes(role) ||
      email.toLowerCase() === state.currentUserEmail.toLowerCase() ||
      (existing && (!allowed.includes(existing.role) || existing.email !== email))) {
    throw new Error("不能修改本人、超级管理员或未识别角色的权限。");
  }
  if (existing?.role === role && existing.is_active === active) throw new Error("权限未变化。");
  const title = role === "admin" ? "赛事管理员" : "媒体编辑";
  if (!window.confirm(`确认${active ? "授权" : "禁用"} ${email} 的${title}权限？`)) return false;
  const table = state.supabase.from("admin_users");
  const op = existing ? table.update({role, is_active:active}).eq("email",email)
    .eq("role",existing.role).eq("is_active",existing.is_active)
    : table.insert({email,role,is_active:active});
  const {data,error}=await op.select("email,role,is_active").maybeSingle();
  if (error || data?.email !== email || data.role !== role || data.is_active !== active) {
    throw new Error("无法确认本次授权，名单可能已变动。请刷新后核对。");
  }
  if (!state.canManageAdmins) return false;
  await loadAdminUsers();
  renderAdminUsers();
  return true;
}

function bindIfExists(selector, eventName, handler) {
  const el = document.querySelector(selector);
  if (!el) {
    console.warn(`Missing element: ${selector}`);
    return;
  }
  el.addEventListener(eventName, handler);
}

async function saveCloudAll(fixtureId) {
  if (state.mode === "local") return;
  if (state.mode !== "cloud" || !state.canEdit || state.isMediaOnly || state.seasonLoading ||
      state.currentSeason !== cloudBaseline?.season || !cloudBaseline.tables.players) {
    throw new Error("赛季数据未完整加载，不能保存，请刷新后重试。");
  }
  if (state.cloudSaving) throw new Error("上一笔操作尚未完成，请稍后再试。");
  normalizeState();
  const snapshot = CloudSync.buildSeasonSnapshot(state);
  state.cloudSaving = true;
  try {
    const original = snapshot.tables;
    await CloudSync.saveSeasonSnapshot(state.supabase, snapshot, cloudBaseline, fixtureId);
    if (snapshot.tables !== original) adoptRemoteResults(snapshot);
    cloudBaseline = snapshot;
  } catch (error) {
    if (error.code === "SEASON_CONFLICT" && error.current?.season === state.currentSeason) {
      cloudBaseline = error.current;
      adoptRemoteResults(cloudBaseline);
      renderAll();
      throw error;
    }
    // Multi-table operations may have only partially succeeded. Require a fresh
    // read instead of letting the next edit overwrite the other tables.
    cloudBaseline = null;
    throw error;
  } finally { state.cloudSaving = false; }
}

function adoptRemoteResults(snapshot) {
  const data = CloudSync.seasonData(snapshot, snapshot.season === "2026" ? CONFIG.knockoutMatches : []);
  Object.assign(state, data, {lastNoticeHash:data.cardRules.lastNoticeHash || ""});
  normalizeState();
}

async function loadCloudData(signal) {
  const request = seasonRequest;
  const season = state.currentSeason;
  const withPlayers = ["owner", "admin"].includes(state.adminRole);
  const snapshot = await CloudSync.readSeasonSnapshot(state.supabase, season, signal, withPlayers);
  if (request !== seasonRequest || season !== state.currentSeason) return false;
  if (signal?.aborted) throw new Error("读取赛季超时");
  const data = CloudSync.seasonData(snapshot, season === "2026" ? CONFIG.knockoutMatches : []);
  // Never use the static sample as a writeable baseline for a blank cloud.
  const noHistory = season === "2026" && !data.matches.length && !data.knockoutMatches.length &&
    !data.scorers.length && !data.cards.length && !data.players.length;
  Object.assign(state, data, { matchMedia: [], mediaStatus: "idle", lastNoticeHash: data.cardRules.lastNoticeHash || "",
    syncStatus: noHistory ? "云端暂无该赛季比赛记录" : "" });
  cloudBaseline = withPlayers ? snapshot : null;
  if (!withPlayers) ScoreFeed.accept(snapshot);
  normalizeState();
  saveLocal();
  return true;
}

async function loadAdminUsers(signal) {
  if (state.mode !== "cloud" || !state.supabase) {
    state.adminUsers = [];
    return;
  }
  let query = state.supabase
    .from("admin_users")
    .select("email,is_active,role");
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw error;
  state.adminUsers = data || [];
}

function normalizeText(text) {
  return text.replace(/\r/g, "").replace(/[：]/g, ":").replace(/[（]/g, "(").replace(/[）]/g, ")").replace(/[／]/g, "/").replace(/[ \t]+/g, " ");
}

function parseTeamPlayerLine(line, onEntry) {
  const m = line.match(/^([^:]+):\s*(.+)$/);
  if (!m) return;
  const team = normalizeTeamName(m[1]);
  m[2].split("/").map((x) => x.trim()).filter(Boolean).forEach((p) => onEntry(team, p));
}

function upsertScorer(team, player, goals) {
  const row = state.scorers.find((s) => s.team === team && s.player === player);
  if (row) {
    row.goals += goals;
  } else {
    state.scorers.push({ id: makeId(), team, player, goals });
  }
}

function upsertCard(team, player, type, count) {
  let row = state.cards.find((c) => c.team === team && c.player === player);
  if (!row) {
    row = { id: makeId(), team, player, yellow: 0, red: 0, suspended: false };
    state.cards.push(row);
  }
  row[type] += count;
}

function parseNotice(raw) {
  const text = normalizeText(raw);
  // 按"小组赛（X月X日）"分段
  const ds = [...text.matchAll(/小组赛[（(](\d{1,2})月(\d{1,2})日[）)]/g)];
  const sections = ds.map((d, i) => ({
    date: buildDateStr(Number(d[1]), Number(d[2])),
    content: text.slice(d.index + d[0].length, i + 1 < ds.length ? ds[i + 1].index : text.length)
  }));
  const keyToId = Object.fromEntries(state.matches.map((m) => [`${normalizeTeamName(m.home)}|${normalizeTeamName(m.away)}`, m.id]));

  // Reject the whole notice before processing any rows, including earlier dates.
  // A forced re-parse bypasses the text hash only, not a live fixture or its log.
  const matchRe = /(?:[东南西北]\S+\s+)?([^\s:，,。]+?)\s*:\s*([^\s:，,。]+?)\s+(\d+)\s*:\s*(\d+)/g;
  for (const sec of sections) {
    if (!ScheduleUtils.isMatchDate(sec.date,state.currentSeason)) return "公告日期无效："+sec.date;
    sec.scores=[...sec.content.matchAll(matchRe)];
    const pairs=new Set();
    for (const [,home,away,a,b] of sec.scores) {
      if (!ScheduleUtils.validScore([Number(a),Number(b)])) return "请核对公告中的比分。";
      const left=normalizeTeamName(home),right=normalizeTeamName(away);
      pairs.add(keyToId[left+"|"+right]||keyToId[right+"|"+left]);
    }
    const named=new Set(sec.content.split(/[\n/]/).flatMap(line=>line.split(":").slice(0,-1).map(normalizeTeamName)));
    for (const game of state.matches) {
      const slot=state.cardRules.fixtures?.[game.id];
      if (!slot?.live && !slot?.events?.length) continue;
      const namedOnDate=game.date===sec.date&&[game.home,game.away].some(t=>named.has(normalizeTeamName(t)));
      if (pairs.has(game.id)||namedOnDate) {
        return game.home+" vs "+game.away+" 已有直播或比赛事件。请在本场详情核对，移除公告中该场内容后再导入。";
      }
    }
  }
  sections.forEach((sec) => {
    // --- 比分行 ---
    // 格式：队名A:队名B  比分  [队名A胜/队名B胜/平]  例：计算机:机自  0 : 2  机自胜
    // 支持场地前缀如"南二  "、"北一  "，以及比分中间的空格如"0 : 2"
    sec.scores.forEach((x) => {
      const teamA = normalizeTeamName(x[1]);
      const teamB = normalizeTeamName(x[2]);
      const id = keyToId[`${teamA}|${teamB}`] || keyToId[`${teamB}|${teamA}`];
      if (!id) return;
      const match = state.matches.find((m) => m.id === id);
      if (!match) return;
      // 如果 id 是以 B|A 顺序匹配的，说明主客队要交换
      const isReversed = keyToId[`${teamA}|${teamB}`] !== id;
      if (!isReversed) {
        match.score = [Number(x[3]), Number(x[4])];
      } else {
        match.score = [Number(x[4]), Number(x[3])];
      }
      if (match.date !== sec.date) {
        const slots = state.cardRules.fixtures ??= {};
        const info = slots[id] ??= {};
        info.changes = Matchday.record(info, Matchday.slot(match.date,info.time,info.venue),
          Matchday.slot(sec.date,info.time,info.venue));
        match.date = sec.date;
        const original = state.matchSchedule.find(m=>m.id===id);
        if (original) original.date = sec.date;
      }
    });

    // --- 进球 ---
    // 格式：队名：号码 名字 1球/ 号码 名字 1球  例：机自：24号  夏午  1球/ 41号  经童  1球
    const goalBlockRe = /(?:^|\n)([^:：]+?)[：:]\s*([\s\S]*?)(?=\n(?:黄牌|红牌|进球队员)|$)/gm;
    let goalMatch;
    while ((goalMatch = goalBlockRe.exec(sec.content)) !== null) {
      const block = goalMatch[2];
      const team = normalizeTeamName(goalMatch[1]);
      // 切割每个球员段：用 "/" 分隔
      const players = block.split(/\s*\/\s*/);
      players.forEach((piece) => {
        piece = piece.trim();
        if (!piece || piece.includes("乌龙")) return;
        // 例：24号  夏午  1球  或  7号 周易 1球
        const m = piece.match(/(\d+)\s*号\s+(\S+)\s+(\d+)\s*球/);
        if (!m) return;
        const player = normalizePlayerName(m[2]);
        const goals = Number(m[3]);
        if (goals > 0) upsertScorer(team, player, goals);
      });
    }

    // --- 黄牌 ---
    // 格式：队名：号码 名字 / 号码 名字  例：计算机：4号  胡荣珅
    const yellowRe = /(?:^|\n)黄牌[：:]\s*([\s\S]*?)(?=\n(?:红牌|进球队员)|$)/gm;
    let yMatch;
    while ((yMatch = yellowRe.exec(sec.content)) !== null) {
      const block = yMatch[1];
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      lines.forEach((line) => {
        const parts = line.split(/\s*\/\s*/);
        parts.forEach((piece) => {
          piece = piece.trim();
          if (!piece) return;
          // 例：计算机：4号  胡荣珅  或  机自：22号 杨俊烨 / 7号 吴昊儒
          const teamColon = piece.match(/^([^:：]+?)[：:]?\s*(\d+)\s*号\s+(.+)$/);
          if (!teamColon) return;
          const team = normalizeTeamName(teamColon[1]);
          const player = normalizePlayerName(teamColon[3]);
          upsertCard(team, player, "yellow", 1);
        });
      });
    }

    // --- 红牌 ---
    // 格式：同黄牌
    const redRe = /(?:^|\n)红牌[：:]\s*([\s\S]*?)(?=\n(?:黄牌|进球队员)|$)/gm;
    let rMatch;
    while ((rMatch = redRe.exec(sec.content)) !== null) {
      const block = rMatch[1];
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      lines.forEach((line) => {
        const parts = line.split(/\s*\/\s*/);
        parts.forEach((piece) => {
          piece = piece.trim();
          if (!piece) return;
          const teamColon = piece.match(/^([^:：]+?)[：:]?\s*(\d+)\s*号\s+(.+)$/);
          if (!teamColon) return;
          const team = normalizeTeamName(teamColon[1]);
          const player = normalizePlayerName(teamColon[3]);
          upsertCard(team, player, "red", 1);
        });
      });
    }
  });
}

function mustAdmin() {
  if (state.seasonLoading || state.cloudSaving || state.mode === "offline") return false;
  if (state.canEdit && !state.isMediaOnly) return true;
  if (state.isMediaOnly) alert("当前是媒体编辑模式，无法进行此操作。");
  else alert("当前是只读模式，请先用管理员账号登录。");
  return false;
}

function mustMediaEditor() {
  if (state.seasonLoading || state.cloudSaving || state.mode === "offline") return false;
  if (state.canEdit) return true;
  alert("当前是只读模式，请先用管理员账号登录。");
  return false;
}

async function persistChanges(errorPrefix = "保存失败", fixtureId) {
  try {
    await saveCloudAll(fixtureId);
    saveLocal();
    renderAll();
    return true;
  } catch (error) {
    if (state.mode === "cloud" && !cloudBaseline && !state.seasonLoading) {
      useOfflineSeason();
      state.syncStatus = "写入未确认 · 只读，请刷新后核对云端数据";
      renderAll();
    }
    alert(`${errorPrefix}：${error.message}`);
    return false;
  }
}

async function exportStandingsImage() {
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "position:fixed;left:-9999px;top:0;width:1200px;background:#fff;padding:24px 28px;font-family:'Microsoft YaHei',Arial,sans-serif;";
  const title = `${state.currentSeason} 赛季 · 小组赛积分榜`;
  const dateStr = new Date().toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });

  const groupTables = ["A", "B"].map((g) => {
    const stats = teamStats(g);
    const rows = stats.map((r, i) => {
      const pending = r.pendingTie && isGroupComplete(g);
      const cls = i < 4 && !pending ? "font-weight:700;" : "";
      return `<tr><td style="text-align:center;padding:6px 14px;border:1px solid #d1d5db;${cls}">${pending ? "待定" : r.played ? i + 1 : "–"}</td>
        <td style="text-align:left;padding:6px 14px;border:1px solid #d1d5db;${cls}">${DomUtils.escapeHtml(r.team)}</td>
        <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${cls}">${r.played}</td>
        <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${cls}">${r.win}</td>
        <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${cls}">${r.draw}</td>
        <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${cls}">${r.lose}</td>
        <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${cls}">${r.gf}</td>
        <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${cls}">${r.ga}</td>
        <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${cls}">${r.gd}</td>
        <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${cls}">${r.points}</td></tr>`;
    }).join("");
    return `<div style="flex:1;min-width:340px;">
      <h3 style="margin:0 0 8px;font-size:17px;">${g} 组</h3>
      <table style="border-collapse:collapse;font-size:14px;width:100%;overflow-wrap:anywhere;">
        <thead style="white-space:nowrap;"><tr style="background:#e8efff;">
          <th style="padding:6px 14px;border:1px solid #d1d5db;">排名</th><th style="padding:6px 14px;border:1px solid #d1d5db;">队伍</th>
          <th style="padding:6px 10px;border:1px solid #d1d5db;">场次</th><th style="padding:6px 10px;border:1px solid #d1d5db;">胜</th>
          <th style="padding:6px 10px;border:1px solid #d1d5db;">平</th><th style="padding:6px 10px;border:1px solid #d1d5db;">负</th>
          <th style="padding:6px 10px;border:1px solid #d1d5db;">进球</th><th style="padding:6px 10px;border:1px solid #d1d5db;">失球</th>
          <th style="padding:6px 10px;border:1px solid #d1d5db;">净胜</th><th style="padding:6px 10px;border:1px solid #d1d5db;">积分</th>
        </tr></thead><tbody>${rows}</tbody>
      </table></div>`;
  }).join("");

  wrapper.innerHTML = `
    <h2 style="margin:0 0 4px;font-size:22px;">${DomUtils.escapeHtml(title)}</h2>
    <p style="margin:0 0 20px;color:#6b7280;font-size:13px;">导出时间：${DomUtils.escapeHtml(dateStr)}</p>
    <div style="display:flex;gap:24px;align-items:flex-start;">${groupTables}</div>
  `;
  document.body.appendChild(wrapper);

  try {
    const canvas = await html2canvas(wrapper, { scale: 2, backgroundColor: "#ffffff" });
    const link = document.createElement("a");
    link.download = `积分榜_${state.currentSeason}_${dateStr.replace(/\//g, "-")}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  } catch (err) {
    alert("导出失败：" + err.message);
  }
  document.body.removeChild(wrapper);
}

async function exportScorersImage() {
  const sorted = SeasonStats.current().scorers;
  if (sorted.length === 0) return alert("射手榜暂无数据。");

  const wrapper = document.createElement("div");
  wrapper.style.cssText = "position:fixed;left:-9999px;top:0;background:#fff;padding:24px 28px;font-family:'Microsoft YaHei',Arial,sans-serif;";
  const dateStr = new Date().toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });

  const rows = sorted.map((s, i) => {
    const top3 = i < 3 ? "font-weight:700;" : "";
    return `<tr><td style="text-align:center;padding:6px 14px;border:1px solid #d1d5db;${top3}">${i + 1}</td>
      <td style="text-align:left;padding:6px 14px;border:1px solid #d1d5db;${top3}">${DomUtils.escapeHtml(s.player)}</td>
      <td style="text-align:left;padding:6px 14px;border:1px solid #d1d5db;${top3}">${DomUtils.escapeHtml(s.team)}</td>
      <td style="text-align:center;padding:6px 14px;border:1px solid #d1d5db;${top3}">${s.goals}</td></tr>`;
  }).join("");

  wrapper.innerHTML = `
    <h2 style="margin:0 0 4px;font-size:22px;">${DomUtils.escapeHtml(state.currentSeason)} 赛季 · 射手榜</h2>
    <p style="margin:0 0 20px;color:#6b7280;font-size:13px;">导出时间：${DomUtils.escapeHtml(dateStr)}</p>
    <table style="border-collapse:collapse;font-size:14px;">
      <thead><tr style="background:#e8efff;">
        <th style="padding:6px 14px;border:1px solid #d1d5db;">排名</th>
        <th style="padding:6px 14px;border:1px solid #d1d5db;">球员</th>
        <th style="padding:6px 14px;border:1px solid #d1d5db;">队伍</th>
        <th style="padding:6px 14px;border:1px solid #d1d5db;">进球</th>
      </tr></thead><tbody>${rows}</tbody>
    </table>
  `;
  document.body.appendChild(wrapper);

  try {
    const canvas = await html2canvas(wrapper, { scale: 2, backgroundColor: "#ffffff" });
    const link = document.createElement("a");
    link.download = `射手榜_${state.currentSeason}_${dateStr.replace(/\//g, "-")}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  } catch (err) {
    alert("导出失败：" + err.message);
  }
  document.body.removeChild(wrapper);
}

async function exportCardsImage() {
  const sorted = SeasonStats.current().cards;
  if (sorted.length === 0) return alert("红黄牌榜暂无数据。");

  const wrapper = document.createElement("div");
  wrapper.style.cssText = "position:fixed;left:-9999px;top:0;background:#fff;padding:24px 28px;font-family:'Microsoft YaHei',Arial,sans-serif;";
  const dateStr = new Date().toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });

  const rows = sorted.map((c, i) => {
    const total = c.yellow + c.red;
    const top3 = i < 3 ? "font-weight:700;" : "";
    return `<tr><td style="text-align:center;padding:6px 14px;border:1px solid #d1d5db;${top3}">${i + 1}</td>
      <td style="text-align:left;padding:6px 14px;border:1px solid #d1d5db;${top3}">${DomUtils.escapeHtml(c.player)}</td>
      <td style="text-align:left;padding:6px 14px;border:1px solid #d1d5db;${top3}">${DomUtils.escapeHtml(c.team)}</td>
      <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${top3}">${c.yellow}</td>
      <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${top3}">${c.red}</td>
      <td style="text-align:center;padding:6px 10px;border:1px solid #d1d5db;${top3}">${total}</td></tr>`;
  }).join("");

  wrapper.innerHTML = `
    <h2 style="margin:0 0 4px;font-size:22px;">${DomUtils.escapeHtml(state.currentSeason)} 赛季 · 红黄牌榜</h2>
    <p style="margin:0 0 20px;color:#6b7280;font-size:13px;">导出时间：${DomUtils.escapeHtml(dateStr)}</p>
    <table style="border-collapse:collapse;font-size:14px;">
      <thead><tr style="background:#fff3cd;">
        <th style="padding:6px 14px;border:1px solid #d1d5db;">排名</th>
        <th style="padding:6px 14px;border:1px solid #d1d5db;">球员</th>
        <th style="padding:6px 14px;border:1px solid #d1d5db;">队伍</th>
        <th style="padding:6px 10px;border:1px solid #d1d5db;">🟡 黄牌</th>
        <th style="padding:6px 10px;border:1px solid #d1d5db;">🔴 红牌</th>
        <th style="padding:6px 10px;border:1px solid #d1d5db;">总计</th>
      </tr></thead><tbody>${rows}</tbody>
    </table>
  `;
  document.body.appendChild(wrapper);

  try {
    const canvas = await html2canvas(wrapper, { scale: 2, backgroundColor: "#ffffff" });
    const link = document.createElement("a");
    link.download = `红黄牌榜_${state.currentSeason}_${dateStr.replace(/\//g, "-")}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  } catch (err) {
    alert("导出失败：" + err.message);
  }
  document.body.removeChild(wrapper);
}


function generateMatchSummary(dateStr) {
  const games = MatchCentre.games().filter(m => m.date === dateStr && m.played);
  if (!games.length) return "所选日期没有已录入比分的比赛。";
  const lines = games.map(m => `${m.label}　${m.home} ${m.score.join(":")} ${m.away}${m.penalty ? "（点球 " + m.penalty.join(":") + "）" : ""}`);
  return [`【${formatDate(dateStr)}学院杯赛果简报】`, ...lines].join("\n");
}

function getBackupPayload() {
  return {
    version: 2,
    season: state.currentSeason,
    exportedAt: new Date().toISOString(),
    cardRules: state.cardRules,
    lastNoticeHash: state.lastNoticeHash,
    groupATeams: state.groupATeams,
    groupBTeams: state.groupBTeams,
    matchSchedule: state.matchSchedule,
    knockoutSchedule: state.knockoutSchedule,
    matches: state.matches,
    knockoutMatches: state.knockoutMatches,
    scorers: state.scorers,
    cards: state.cards,
    players: state.players
  };
}

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function validateBackup(payload) {
  if (!payload || payload.season !== state.currentSeason) {
    throw new Error(`备份赛季缺失或与当前 ${state.currentSeason} 赛季不符，未修改数据。`);
  }
  const arrays = ["matches", "knockoutMatches", "matchSchedule", "knockoutSchedule", "scorers", "cards", "players"];
  const hasText = (value) => typeof value === "string" && !!value.trim();
  const nonnegative = (value) => Number.isSafeInteger(value) && value >= 0;
  for (const name of arrays) {
    const rows = payload[name];
    if (!Array.isArray(rows) || rows.some((r) => !hasText(r?.id) || (r.season && r.season !== payload.season)) ||
        new Set(rows.map((r) => r.id)).size !== rows.length) throw new Error("备份记录缺失、重复或赛季不符");
  }
  if (!Array.isArray(payload.groupATeams) || !Array.isArray(payload.groupBTeams)) throw new Error("备份文件结构不完整");
  const teams = [...payload.groupATeams, ...payload.groupBTeams];
  if (!teams.every(hasText) || new Set(teams).size !== teams.length) throw new Error("备份队名为空或重复");
  if (payload.cardRules != null && (typeof payload.cardRules !== "object" || Array.isArray(payload.cardRules) ||
      (payload.cardRules.yellowThreshold != null && (!nonnegative(payload.cardRules.yellowThreshold) || payload.cardRules.yellowThreshold < 1)))) {
    throw new Error("备份纪律规则无效");
  }
  if (Object.hasOwn(payload.cardRules || {}, "_pendingUntil")) throw new Error("备份来自未完成的保存，请重新导出。");
  for (const slot of Object.values(payload.cardRules?.fixtures || {})) {
    if (slot?.changes != null && (!Array.isArray(slot.changes) || !slot.changes.every(c=>Matchday.validChange(c) &&
      [c.before,c.after].every(p=>!p.date || ScheduleUtils.isMatchDate(p.date,payload.season))))) {
      throw new Error("备份含无效的赛程调整记录");
    }
  }
  for (const [base, results] of [[payload.matchSchedule, payload.matches], [payload.knockoutSchedule, payload.knockoutMatches]]) {
    const ids = new Set(base.map((m) => m.id));
    if (base.length !== results.length || results.some((m) => !ids.has(m.id))) throw new Error("备份赛程与赛果编号不一致");
  }
  if (payload.scorers.some((r) => !hasText(r.player) || !hasText(r.team) || !nonnegative(r.goals)) ||
      payload.cards.some((r) => !hasText(r.player) || !hasText(r.team) || !nonnegative(r.red) || !nonnegative(r.yellow)) ||
      payload.players.some((r) => !hasText(r.player_name) || !hasText(r.team_name) || (r.jersey_number != null && !nonnegative(r.jersey_number)))) {
    throw new Error("备份含无效的球员、进球或红黄牌记录");
  }
  for (const m of [...payload.matches, ...payload.knockoutMatches, ...payload.matchSchedule, ...payload.knockoutSchedule]) {
    if (typeof m?.id !== "string" || (/^\d{4}-/.test(m.id) && !m.id.startsWith(payload.season + "-")) ||
        (m.date && !ScheduleUtils.isMatchDate(m.date, payload.season))) throw new Error("备份含其他赛季的比赛或无效日期");
    if (m.score != null && !ScheduleUtils.validScore(m.score)) throw new Error("备份含无效比分");
  }
  for (const m of [...payload.matches, ...payload.matchSchedule]) {
    const group = m.group === "A" ? payload.groupATeams : m.group === "B" ? payload.groupBTeams : [];
    if (!m.date || !Number.isInteger(m.round) || m.round < 1 || !group.includes(m.home) || !group.includes(m.away) || m.home === m.away) {
      throw new Error("备份分组与比赛不符");
    }
  }
  for (const m of [...payload.knockoutMatches, ...payload.knockoutSchedule]) {
    if (!["QF", "SF", "Third", "Final"].includes(m.round)) throw new Error("淘汰赛轮次无效");
    if (m.penalty != null && (!ScheduleUtils.validScore(m.penalty) || m.penalty[0] === m.penalty[1] ||
        !m.score || m.score[0] !== m.score[1])) throw new Error("备份含无效点球比分");
  }
}

function applyBackupPayload(payload) {
  validateBackup(payload);
  state.cardRules = { yellowThreshold: state.currentSeason === "2026" ? 2 : 3, ...payload.cardRules };
  state.lastNoticeHash = payload.lastNoticeHash || state.cardRules.lastNoticeHash || "";
  for (const field of ["groupATeams", "groupBTeams", "matchSchedule", "knockoutSchedule", "matches", "knockoutMatches", "scorers", "cards", "players"]) {
    state[field] = payload[field];
  }
}

function updatePlayerDatalist(teamSelectId, datalistId) {
  const team = document.querySelector(teamSelectId)?.value;
  const datalist = document.querySelector(datalistId);
  if (!datalist) return;
  if (!team) { datalist.innerHTML = ""; return; }
  const players = PlayerPool.getByTeam(state, team);
  datalist.innerHTML = players.map(p=>{
    const name=PlayerPool.displayName(state,p);
    return `<option value="${DomUtils.escapeHtml(name)}" label="${p.jersey_number==null?"":Number(p.jersey_number)+" 号"}">`;
  }).join("");
}

function renderPlayerPool() {
  PlayerPool.render(state, "#playersTable");
  const teamSelect = document.querySelector("#newPlayerTeam");
  if (!teamSelect) return;
  const teams = [...new Set([...state.groupATeams, ...state.groupBTeams, ...PlayerPool.getTeams(state)])]
    .sort((a, b) => a.localeCompare(b, "zh-CN"));
  const selected = teamSelect.dataset.season === state.currentSeason ? teamSelect.value : "";
  if (teamSelect.dataset.season !== state.currentSeason) {
    document.querySelector("#newPlayerName").value = "";
    document.querySelector("#newPlayerNumber").value = "";
  }
  teamSelect.dataset.season = state.currentSeason;
  teamSelect.innerHTML = `<option value="">选择队伍</option>${teams.map(t => `<option value="${DomUtils.escapeHtml(t)}">${DomUtils.escapeHtml(t)}</option>`).join("")}`;
  teamSelect.value = teams.includes(selected) ? selected : "";
}

async function importPlayers(source) {
  if (!source || !mustAdmin() || state.seasonLoading || state.cloudSaving) return false;
  const request = seasonRequest;
  const result = document.querySelector("#playerPoolResult");
  const pasted = typeof source === "string";
  if (!pasted && !/\.xlsx?$/i.test(source.name)) {
    result.textContent = "请选择 .xlsx 或 .xls 文件。";
    return false;
  }
  result.textContent = "正在解析名单…";
  try {
    const parsed = pasted ? PlayerPool.parsePastedText(source) : await PlayerPool.parseExcelFile(source,true);
    const preview = !Array.isArray(parsed);
    let rows=preview ? parsed.entries : parsed;
    if (request !== seasonRequest || state.seasonLoading || state.cloudSaving || !mustAdmin()) return false;
    if (!rows.length) {
      result.textContent = "没有识别到球员。请检查姓名列，队名可写在球队列或工作表名中。" + (parsed.notes?.slice(0,4).join("；") || "");
      return false;
    }
    const original=state.players.slice();
    const total=rows.length;
    if (preview) {
      rows=await RosterReview.review(parsed);
      if (request !== seasonRequest || !mustAdmin()) return false;
      if (!rows) { result.textContent="已取消导入。"; return false; }
    }
    const teams = new Set([...state.groupATeams, ...state.groupBTeams]);
    const unknown = [...new Set(rows.map(r => r.team).filter(t => teams.size && !teams.has(t)))];
    const note = unknown.length ? `\n下列队名与分组不一致：${unknown.join("、")}。请先核对，或确认保留原队名。` : "";
    const consent = state.mode === "cloud" ? "\n队名、姓名和球衣号将保存到云端，可能被公开读取。请确认有权上传。" : "";
    if (!preview && !window.confirm(`${state.currentSeason} 赛季识别到 ${rows.length} 条球员记录。同队同名跳过，保留已有号码。${note}${consent}\n确定导入？`)) {
      result.textContent = "已取消导入。";
      return false;
    }
    const count = rows.filter(r => PlayerPool.add(state, r.name, r.number, r.team, r.separate)).length;
    if (!count) {
      result.textContent = "未新增球员，名单中的同队同名记录已存在。";
      return false;
    }
    if (!await persistChanges("导入球员失败")) {
      if (request===seasonRequest && state.mode==="local") { state.players=original; renderPlayerPool(); }
      result.textContent = "导入未确认，请刷新后核对球员库。";
      return false;
    }
    result.textContent = `已新增 ${count} 名球员，跳过 ${total - count} 条记录。球员库共 ${PlayerPool.getTeams(state).length} 队、${state.players.length} 人。`;
    return true;
  } catch (error) {
    if (request === seasonRequest) result.textContent = `导入失败：${error.message}`;
    return false;
  }
}

function renderCardRulesUI() {
  const is2026 = state.currentSeason === "2026";
  const thresholdLabel = document.querySelector("#yellowThresholdInput")?.closest("label");
  const resetBtn = document.querySelector("#resetYellowCardsBtn")?.closest(".form-row");
  if (thresholdLabel) thresholdLabel.style.display = is2026 ? "none" : "";
  if (resetBtn) resetBtn.style.display = is2026 ? "none" : "";
  const el = document.querySelector("#yellowThresholdInput");
  if (el) el.value = state.cardRules?.yellowThreshold || 2;
  // Update hint text for 2026
  const hint = document.querySelector("#panel-cards .hint.admin-only");
  if (hint) {
    hint.textContent = is2026
      ? "管理员登录后：表格每行右侧有「删除」；也可用下方按姓名删除。2026 赛季使用经典模式（总计=黄牌+红牌）。"
      : "管理员登录后：表格每行右侧有「删除」；也可用下方按姓名删除。修改阈值后自动保存。半决赛前点「清零黄牌」：未达阈值的清零，已达阈值的保留（继续停赛）。";
  }
}

function renderSeasonConfigLists() {
  const taA = document.querySelector("#teamNamesInputA");
  const taB = document.querySelector("#teamNamesInputB");
  if (taA) taA.value = state.groupATeams.join("\n");
  if (taB) taB.value = state.groupBTeams.join("\n");
  MatchCentre.estimate();
}

function canChangeGroupResults() {
  if (!state.knockoutMatches.some(m => Array.isArray(m.score)||state.cardRules.fixtures?.[m.id]?.live)) return true;
  alert("淘汰赛已有比分，不能更改小组赛结果。请先核实并从后往前清除相关淘汰赛比分。");
  return false;
}

function knockoutDependsOn(match, id) {
  return [match.homeFrom, match.awayFrom].some(ref => ref === id + "-winner" || ref === id + "-loser");
}

function validateFixtureDate(match, date, knockout) {
  if (!ScheduleUtils.isMatchDate(date, state.currentSeason)) return "请选择本赛季内有效的比赛日期。";
  if (!knockout) {
    const teams = [match.home, match.away];
    if (state.matches.some(m => m.id !== match.id && m.date === date && (teams.includes(m.home) || teams.includes(m.away)))) {
      return "该日期已有同队比赛，请另选日期。";
    }
    if (state.knockoutMatches.some(m => m.date && m.date <= date)) return "小组赛须早于淘汰赛。";
  } else {
    if (state.matches.some(m => m.date >= date)) return "淘汰赛须晚于全部小组赛。";
    for (const m of state.knockoutMatches) {
      if (!m.date) continue;
      if (knockoutDependsOn(match, m.id) && m.date >= date) return "比赛日期须晚于对应的上一轮比赛。";
      if (knockoutDependsOn(m, match.id) && m.date <= date) return "比赛日期须早于对应的下一轮比赛。";
    }
  }
  return "";
}

function readResultInputs(match, knockout) {
  const prefix = knockout ? "ko-" : "";
  const values = kind => ["home", "away"].map(side => {
    const field = document.getElementById(`${prefix}${kind}${side}-${match.id}`);
    return field.validity?.badInput ? NaN : field.value.trim() || null;
  });
  const raw = values("");
  const score = raw.map(n => n === null ? NaN : Number(n));
  if (!ScheduleUtils.validScore(score)) {
    alert("请填写双方完整比分，须为非负整数。");
    return null;
  }
  let penalty = null;
  if (knockout) {
    const pair = values("pen-");
    if (score[0] === score[1]) {
      penalty = pair.map(n => n === null ? NaN : Number(n));
      if (!ScheduleUtils.validScore(penalty) || penalty[0] === penalty[1]) {
        alert("淘汰赛战平时，请填写能分出胜负的双方点球比分。");
        return null;
      }
    } else if (pair.some(n => n !== null)) {
      alert("常规比分已分出胜负，请清空点球栏。");
      return null;
    }
  }
  return { score, penalty };
}

async function handleFixtureAction(event, knockout) {
  const button = event.target.closest("button");
  if (!button || !mustAdmin()) return;
  const { id, action } = button.dataset;
  const match = (knockout ? state.knockoutMatches : state.matches).find(m => m.id === id);
  if (!match) return;
  const changeDate = action === (knockout ? "save-ko-date" : "save-date");
  const saving = action === (knockout ? "save-ko" : "save-match");
  const clearing = action === (knockout ? "clear-ko" : "clear-match");
  if (!saving && !clearing && !changeDate) return;
  const dateField = document.getElementById((knockout ? "ko-date-" : "date-") + id);
  const date = dateField?.value || "";
  const dateChanged = !clearing && date !== (match.date || "");
  const slot = state.cardRules.fixtures?.[id] || {};
  const previousSlot = Matchday.slot(match.date, slot.time, slot.venue);
  const time = document.getElementById("slot-time-"+id)?.value || "";
  const venue = document.getElementById("slot-venue-"+id)?.value.trim() || "";
  const slotChanged = !clearing && (time !== (slot.time||"") || venue !== (slot.venue||""));
  if (changeDate || dateChanged || slotChanged) {
    const error = validateFixtureDate(match, date, knockout) || PitchPlan.checkSlot([...state.matches, ...state.knockoutMatches],
      state.cardRules.fixtures || {}, id, date, time, venue, state.cardRules.minRestDays);
    if (error) return alert(error);
  }
  if (!changeDate) {
    if (!knockout && !canChangeGroupResults()) return;
    const teams = knockout ? getKnockoutMatchTeams(id) : match;
    if (saving && (!teams.home || !teams.away)) return alert("本场参赛队伍尚未确定，暂不能录入比分。");
    const next = saving ? readResultInputs(match, knockout) : { score: null, penalty: null };
    if (!next) return;
    const played = Array.isArray(match.score);
    const changed = String(match.score || "") !== String(next.score || "") ||
      (knockout && String(match.penalty || "") !== String(next.penalty || ""));
    if (changed && knockout && getMatchWinner(match)?.winner !== getMatchWinner(next)?.winner &&
        state.knockoutMatches.some(m => knockoutDependsOn(m, id) && (Array.isArray(m.score)||state.cardRules.fixtures?.[m.id]?.live))) {
      return alert("后续比赛已有比分，请先核实并清除对应的后续赛果，再改变晋级队伍。");
    }
    if (changed && played && !window.confirm(`确定${clearing ? "清除" : "更改"} ${teams.home || knockoutSource(match, "home")} vs ${teams.away || knockoutSource(match, "away")} 的原比分 ${match.score.join(":")} 吗？`)) return;
    if (changed && slot.events?.length && MatchLog.exceeds(slot.events,next.score)) return alert("比分与本场记录不符。请先核对本场事件。");
    if (saving && slot.live && !played &&
        !window.confirm("确定以 "+next.score.join(" : ")+" 作为完场比分？保存后将更新积分或晋级，并结束直播。")) return;
    if (changed) {
      if (saving && slot.live) delete slot.live;
      match.score = next.score;
      if (knockout) match.penalty = next.penalty;
      if (!played && saving) clearSuspensionsForTeams(teams.home, teams.away, id);
    }
    if (!changed && !dateChanged && !slotChanged) return;
  }
  if (dateChanged) {
    match.date = date;
    const base = (knockout ? state.knockoutSchedule : state.matchSchedule).find(m => m.id === id);
    if (base) base.date = date;
  }
  if (slotChanged || dateChanged) {
    state.cardRules.fixtures ??= {};
    const changes = Matchday.record(slot, previousSlot, Matchday.slot(date,time,venue));
    state.cardRules.fixtures[id] = {...slot, time, venue, changes};
  }
  if (!changeDate || dateChanged || slotChanged) await persistChanges(changeDate ? "改期失败" : "保存比分失败", id);
}

function bindEvents() {
  // --- Season selector ---
  bindIfExists("#seasonSelector", "change", async (e) => {
    await switchSeason(e.target.value);
  });

  bindIfExists("#addSeasonBtn", "click", async () => {
    if (!mustAdmin()) return;
    const newSeason = prompt("请输入新赛季年份（如 2027）：");
    if (newSeason === null) return;
    if (!newSeason || !/^\d{4}$/.test(newSeason)) return alert("请输入有效的四位年份。");
    const seasons = getKnownSeasons();
    if (seasons.includes(newSeason)) return switchSeason(newSeason);
    seasons.push(newSeason);
    seasons.sort();
    saveKnownSeasons(seasons);
    renderSeasonSelector();
    document.querySelector("#seasonSelector").value = newSeason;
    await switchSeason(newSeason);
  });

  bindIfExists("#deleteSeasonBtn", "click", async () => {
    if (!mustAdmin()) return;
    const season = state.currentSeason;
    const seasons = getKnownSeasons();
    if (seasons.length <= 1) return alert("至少保留一个赛季，无法删除。");
    if (!window.confirm(`仅移除此浏览器中的 ${season} 赛季缓存和列表项，不删除云端记录。确认继续？`)) return;

    // Remove localStorage data
    localStorage.removeItem(storageKey(season) + (state.mode === "cloud" ? "_public" : ""));
    // Remove from seasons list
    const updated = seasons.filter((s) => s !== season);
    saveKnownSeasons(updated);
    // Switch to first remaining season
    await switchSeason(updated.at(-1));
    renderSeasonSelector();
  });

  // --- Player pool events ---
  bindIfExists("#pickRoster", "click", () => document.getElementById("excelFileInput").click());
  bindIfExists("#playerForm", "submit", async e => {
    e.preventDefault();
    if (!mustAdmin() || state.cloudSaving || state.seasonLoading) return;
    const name = document.querySelector("#newPlayerName");
    const number = document.querySelector("#newPlayerNumber");
    const team = document.querySelector("#newPlayerTeam").value;
    if (!name.value.trim() || !team) return alert("请输入姓名和队伍。");
    if (number.value && !/^\d{1,3}$/.test(number.value)) return alert("请输入 0 至 999 的球衣号码，或留空。");
    if (state.mode === "cloud" && !window.confirm("队名、姓名和球衣号将保存到云端，可能被公开读取。确认有权上传并继续？")) return;
    if (!PlayerPool.add(state, name.value, number.value, team)) return alert("该队已有同名球员，未重复添加。");
    if (!await persistChanges("保存球员失败")) return;
    name.value = "";
    number.value = "";
    name.focus();
  });

  bindIfExists("#playersTable", "click", async e => {
    const btn = e.target.closest("button");
    if (!btn || !mustAdmin() || state.cloudSaving || state.seasonLoading) return;
    if (btn.dataset.action !== "remove-player") return;
    const p = state.players.find(row => row.id === btn.dataset.id);
    if (!p || !window.confirm(`确定从 ${state.currentSeason} 赛季球员库移除 ${p.team_name} 的 ${p.player_name}？`)) return;
    PlayerPool.remove(state, p.id);
    await persistChanges("删除球员失败");
  });

  bindIfExists("#clearPlayersBtn", "click", async () => {
    if (!mustAdmin() || state.cloudSaving || state.seasonLoading || !state.players.length) return;
    if (!window.confirm(`确定清空 ${state.currentSeason} 赛季球员库中的 ${state.players.length} 名球员？`)) return;
    state.players = [];
    await persistChanges("清空球员库失败");
  });

  const dropZone = document.querySelector("#excelDropZone");
  if (dropZone) {
    dropZone.addEventListener("dragover", e => { e.preventDefault(); dropZone.classList.add("drag-over"); });
    dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
    dropZone.addEventListener("drop", async e => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
      await importPlayers(e.dataTransfer.files[0]);
    });
  }

  bindIfExists("#excelFileInput", "change", async e => {
    const file = e.target.files[0];
    e.target.value = "";
    await importPlayers(file);
  });

  bindIfExists("#parsePastePlayersBtn", "click", async () => {
    const field = document.querySelector("#pastePlayersInput");
    const text = field.value;
    if (!text.trim()) return alert("请粘贴表格数据。");
    if (await importPlayers(text) && field.value === text) field.value = "";
  });

  // --- Season config events ---
  async function createSchedule(smart) {
    if (!mustAdmin()) return;
    const readGroup = selector => document.querySelector(selector).value.split(/\r?\n/).map(t => t.trim()).filter(Boolean);
    const teamsA = readGroup("#teamNamesInputA");
    const teamsB = readGroup("#teamNamesInputB");
    const problem = ScheduleUtils.validateCup(teamsA, teamsB);
    if (problem) return alert(problem);
    if (state.matches.some(m => Array.isArray(m.score)) || state.knockoutMatches.some(m => Array.isArray(m.score)) ||
        state.scorers.length || state.cards.length ||
        Object.values(state.cardRules.fixtures || {}).some(slot=>slot.live || slot.events?.length)) {
      return alert("本赛季已有比赛记录，不能直接重新生成。调整日期请使用单场改期，新一届请新建赛季。");
    }
    const teams = new Set([...teamsA, ...teamsB]);
    if (state.players.some(p => !teams.has(p.team_name))) return alert("球员库中存在未列入分组的球队，请先核对队名。");
    const startDate = document.querySelector("#groupStartDate").value || `${state.currentSeason}-03-23`;
    if (!ScheduleUtils.isMatchDate(startDate, state.currentSeason)) return alert("请选择本赛季内有效的开赛日期。");

    let prepared;
    if (smart) {
      const season = state.currentSeason;
      try { prepared = await PitchPlan.preview(season, teamsA, teamsB, startDate); }
      catch (err) { return alert(err.message); }
      if (!prepared || state.currentSeason !== season || !mustAdmin()) return;
    }
    const matches = prepared?.matches || [
      ...ScheduleUtils.generateRoundRobin(teamsA, "A", state.currentSeason, startDate),
      ...ScheduleUtils.generateRoundRobin(teamsB, "B", state.currentSeason, startDate)
    ];
    if (matches.some(m => !ScheduleUtils.isMatchDate(m.date, state.currentSeason))) return alert("排赛日期超出本赛季，请提前开赛日期。");
    const msg = `即将生成 ${state.currentSeason} 赛季：\nA 组（${teamsA.length} 队）：${teamsA.join("、")}\nB 组（${teamsB.length} 队）：${teamsB.join("、")}\n\n${startDate} 开始，共 ${matches.length} 场小组赛、8 场淘汰赛。系统按每两天一轮初排，生成后可逐场改期。将替换本赛季未开赛的赛程，保留球员库。确定继续？`;
    if (!smart && !window.confirm(msg)) return;

    state.groupATeams = teamsA;
    state.groupBTeams = teamsB;
    state.matchSchedule = matches;
    state.cardRules.fixtures = prepared?.fixtures || {};
    state.cardRules.minRestDays = prepared?.gap || 0;
    delete state.cardRules.tieDecisions;
    state.knockoutSchedule = prepared?.ko || ScheduleUtils.generateKnockoutBracket(state.currentSeason);
    state.matches = matches.map(m => ({ ...m }));
    state.knockoutMatches = state.knockoutSchedule.map(m => ({ ...m }));
    const result = document.querySelector("#seasonConfigResult");
    result.textContent = "";
    if (!await persistChanges("保存赛季配置失败")) return;
    populateTeamSelects();
    result.textContent = `赛程已生成：A 组 ${teamsA.length} 队，B 组 ${teamsB.length} 队，共 ${matches.length} 场小组赛、8 场淘汰赛。`;
    drawKnockoutArrows();
  }
  bindIfExists("#generateScheduleBtn", "click", () => createSchedule(false));
  bindIfExists("#previewPlan", "click", () => createSchedule(true));

  bindIfExists("#resetSeasonBtn", "click", async () => {
    if (!mustAdmin()) return;
    if (!window.confirm("确定清空当前赛季所有数据（包括比分、射手、红黄牌、球员库、赛程配置）？")) return;
    state.matchSchedule = [];
    state.knockoutSchedule = [];
    state.matches = [];
    state.knockoutMatches = [];
    state.scorers = [];
    state.cards = [];
    state.players = [];
    state.groupATeams = [];
    state.groupBTeams = [];
    state.lastNoticeHash = "";
    state.cardRules = { yellowThreshold: state.currentSeason === "2026" ? 2 : 3 };
    if (!await persistChanges("重置赛季数据失败")) return;
    populateTeamSelects();
    renderSeasonConfigLists();
    renderPlayerPool();
    document.querySelector("#teamNamesInputA").value = "";
    document.querySelector("#teamNamesInputB").value = "";
    document.querySelector("#seasonConfigResult").textContent = "赛季数据已重置。";
    drawKnockoutArrows();
  });

  // --- Datalist update on team select ---
  ["#playerTeam", "#cardPlayerTeam", "#quickDeleteScorerTeam", "#quickDeleteCardTeam"].forEach((selId) => {
    const el = document.querySelector(selId);
    if (!el) return;
    el.addEventListener("change", () => {
      if (selId.includes("Scorer")) updatePlayerDatalist("#quickDeleteScorerTeam", "#quickDeleteScorerSuggestions");
      else if (selId.includes("Card")) updatePlayerDatalist("#quickDeleteCardTeam", "#quickDeleteCardSuggestions");
      else if (selId === "#playerTeam") updatePlayerDatalist("#playerTeam", "#playerNameSuggestions");
      else if (selId === "#cardPlayerTeam") updatePlayerDatalist("#cardPlayerTeam", "#cardPlayerNameSuggestions");
    });
  });

  // --- Match results ---
  bindIfExists("#matchInputList", "click", e => handleFixtureAction(e, false));

  bindIfExists("#scorerForm", "submit", async (e) => {
    e.preventDefault(); if (!mustAdmin()) return;
    const p = normalizePlayerName(document.querySelector("#playerName").value.trim());
    const t = document.querySelector("#playerTeam").value; const g = Number(document.querySelector("#playerGoals").value);
    if (!p || !t || !Number.isInteger(g) || g <= 0) return alert("请输入完整信息");
    const row = state.scorers.find((x) => x.player === p && x.team === t);
    if (row) row.goals += g; else state.scorers.push({ id: makeId(), player: p, team: t, goals: g });
    e.target.reset();
    await persistChanges("保存射手榜失败");
  });

  bindIfExists("#scorersTable", "click", async (e) => {
    const btn = e.target.closest('[data-action="remove-scorer"]'); if (!btn || !mustAdmin()) return;
    if (!window.confirm("确定删除该条射手记录？")) return;
    state.scorers = state.scorers.filter((x) => x.id !== btn.dataset.id);
    await persistChanges("删除射手失败");
  });

  bindIfExists("#quickDeleteScorerForm", "submit", async (e) => {
    e.preventDefault();
    if (!mustAdmin()) return;
    const t = document.querySelector("#quickDeleteScorerTeam").value;
    const p = normalizePlayerName(document.querySelector("#quickDeleteScorerName").value.trim());
    if (!t || !p) return alert("请选择队伍并填写球员姓名。");
    const before = state.scorers.length;
    state.scorers = state.scorers.filter((x) => !(x.team === t && x.player === p));
    if (state.scorers.length === before) return alert("没有对应的手工记录。自动统计请在本场事件中更正。");
    e.target.reset();
    await persistChanges("删除射手失败");
  });

  bindIfExists("#cardForm", "submit", async (e) => {
    e.preventDefault(); if (!mustAdmin()) return;
    const p = normalizePlayerName(document.querySelector("#cardPlayerName").value.trim());
    const t = document.querySelector("#cardPlayerTeam").value;
    const ct = document.querySelector("#cardType").value;
    const c = Number(document.querySelector("#cardCount").value);
    if (!p || !t || !ct || !Number.isInteger(c) || c <= 0) return alert("请输入完整信息");
    let row = state.cards.find((x) => x.player === p && x.team === t);
    if (!row) { row = { id: makeId(), player: p, team: t, yellow: 0, red: 0, suspended: false }; state.cards.push(row); }
    row[ct] += c;
    e.target.reset();
    await persistChanges("保存红黄牌失败");
  });

  bindIfExists("#cardsTable", "click", async (e) => {
    const btn = e.target.closest('[data-action="remove-card"]'); if (!btn || !mustAdmin()) return;
    if (!window.confirm("确定删除该条红黄牌记录？")) return;
    state.cards = state.cards.filter((x) => x.id !== btn.dataset.id);
    await persistChanges("删除红黄牌失败");
  });

  bindIfExists("#quickDeleteCardForm", "submit", async (e) => {
    e.preventDefault();
    if (!mustAdmin()) return;
    const t = document.querySelector("#quickDeleteCardTeam").value;
    const p = normalizePlayerName(document.querySelector("#quickDeleteCardName").value.trim());
    if (!t || !p) return alert("请选择队伍并填写球员姓名。");
    const before = state.cards.length;
    state.cards = state.cards.filter((x) => !(x.team === t && x.player === p));
    if (state.cards.length === before) return alert("没有对应的手工记录。自动统计请在本场事件中更正。");
    e.target.reset();
    await persistChanges("删除红黄牌失败");
  });

  bindIfExists("#parseNoticeBtn", "click", async () => {
    if (!mustAdmin()) return;
    if (state.parseInProgress || !canChangeGroupResults()) return;
    const text = document.querySelector("#noticeInput").value.trim();
    if (!text) return alert("请先粘贴公告");
    const noticeHash = hashText(text);
    const forceParse = document.querySelector("#forceParseNotice")?.checked;
    if (!forceParse && state.lastNoticeHash === noticeHash) {
      document.querySelector("#parseResult").textContent = "检测到与上次相同公告，已拦截重复解析。如需再解析一次，请勾选「强制重新解析」。";
      return;
    }
    try {
      state.parseInProgress = true;
      if (!/小组赛[(（]\d{1,2}月\d{1,2}日[)）]/.test(text)) return alert("未找到小组赛日期，请按“小组赛（3月15日）”格式分段。");
      if (!confirm("本操作会更新匹配场次的比分，并累加公告中的进球及红黄牌，请确认没有重复录入。")) return;
      const conflict = parseNotice(text);
      if (conflict) {
        document.querySelector("#parseResult").textContent = conflict;
        return;
      }
      state.lastNoticeHash = noticeHash;
      const saved = await persistChanges("公告解析保存失败");
      document.querySelector("#parseResult").textContent = saved ? "解析完成（增量更新，不会清空未提及场次）。" : "保存未确认，请先检查原记录。";
    } finally {
      state.parseInProgress = false;
    }
  });

  for (const [button, render] of [
    ["#exportStandingsBtn", exportStandingsImage],
    ["#exportScorersBtn", exportScorersImage], ["#exportCardsBtn", exportCardsImage]
  ]) {
    bindIfExists(button, "click", async ({ currentTarget }) => {
      if (state.seasonLoading || currentTarget.disabled) return;
      const request = seasonRequest;
      const label = currentTarget.textContent;
      currentTarget.disabled = true;
      currentTarget.textContent = "准备图片…";
      try {
        await DomUtils.loadTool("html2canvas");
        if (request === seasonRequest && !state.seasonLoading) await render();
      } catch (error) {
        alert("导出失败：" + error.message);
      } finally {
        currentTarget.textContent = label;
        currentTarget.disabled = false;
      }
    });
  }

  bindIfExists("#generateSummaryBtn", "click", () => {
    const dateEl = document.querySelector("#summaryDate");
    const dateStr = dateEl?.value;
    if (!dateStr) return alert("请先选择日期。");
    const text = generateMatchSummary(dateStr);
    navigator.clipboard.writeText(text).then(() => {
      alert("赛果简报已复制到剪贴板！\n\n" + text);
    }).catch(() => {
      alert(text);
    });
  });

  bindIfExists("#yellowThresholdInput", "change", async (e) => {
    if (!mustAdmin()) return;
    const val = Number(e.target.value);
    if (!Number.isInteger(val) || val < 1 || val > 5) return alert("阈值请设为 1-5 之间。");
    state.cardRules.yellowThreshold = val;
    await persistChanges("保存阈值失败");
    renderCards();
  });

  bindIfExists("#resetYellowCardsBtn", "click", async () => {
    if (!mustAdmin()) return;
    const threshold = state.cardRules?.yellowThreshold || 2;
    if (MatchCentre.games().some(m=>m.live)) return alert("还有比赛正在进行，请在完赛后清零。");
    const {cards} = SeasonStats.current();
    const cleared = cards.filter((c) => c.yellow < threshold && c.yellow > 0);
    const kept = cards.filter((c) => c.yellow >= threshold);
    if (cleared.length === 0) {
      return alert("没有需要清零的球员。所有有黄牌的球员均已达到停赛阈值。");
    }
    const msg = `即将执行半决赛前黄牌清零：\n\n阈值：${threshold} 张停赛\n清零球员（黄牌 < ${threshold}）：${cleared.length} 人\n${cleared.map((c) => `  ${c.player}(${c.team}) ${c.yellow}黄→0`).join("\n")}\n${kept.length > 0 ? `\n保留球员（已达阈值，继续停赛）：${kept.length} 人\n${kept.map((c) => `  ${c.player}(${c.team}) ${c.yellow}黄 — 停赛`).join("\n")}` : ""}\n\n此操作不可恢复，确定继续？`;
    if (!window.confirm(msg)) return;
    cleared.forEach(c=>SeasonStats.consumeYellow(c,c.yellow));
    await persistChanges("清零黄牌失败");
  });

  bindIfExists("#resetResultsBtn", "click", async () => {
    if (state.matches.some(m=>state.cardRules.fixtures?.[m.id]?.events?.length||state.cardRules.fixtures?.[m.id]?.live)) return alert("请先核对并处理本场事件和临时比分。");
    if (!mustAdmin() || !canChangeGroupResults() || !confirm("确定清空本赛季全部小组比分及同分排名确认？请先备份。")) return;
    delete state.cardRules.tieDecisions;
    state.matches.forEach((m) => { m.score = null; });
    await persistChanges("清空比分失败");
  });

  bindIfExists("#clearScorersBtn", "click", async () => {
    if (!mustAdmin() || !confirm("清空本赛季手工进球记录？比赛事件产生的数据会保留。")) return;
    state.scorers = [];
    await persistChanges("清空射手榜失败");
  });
  bindIfExists("#clearCardsBtn", "click", async () => {
    if (!mustAdmin() || !confirm("清空本赛季手工红黄牌及对应停赛记录？比赛事件产生的数据会保留。")) return;
    delete state.cardRules.servedReds;
    state.cards = [];
    await persistChanges("清空红黄牌榜失败");
  });

  bindIfExists("#knockoutInputList", "click", e => handleFixtureAction(e, true));

  bindIfExists("#resetKnockoutBtn", "click", async () => {
    if (state.knockoutMatches.some(m=>state.cardRules.fixtures?.[m.id]?.events?.length||state.cardRules.fixtures?.[m.id]?.live)) return alert("请先核对并处理淘汰赛事件和临时比分。");
    if (!mustAdmin() || !confirm("确定清空本赛季全部淘汰赛比分和点球结果？请先备份。")) return;
    state.knockoutMatches.forEach((m) => { m.score = null; m.penalty = null; });
    await persistChanges("清空淘汰赛比分失败");
  });

  bindIfExists("#adminLoginForm", "submit", async (e) => {
    e.preventDefault();
    if (state.mode !== "cloud") return alert("请先配置 Supabase 才能启用管理员登录。");
    if (state.seasonLoading || state.cloudSaving || state.accountEmail) return;
    const submit = e.currentTarget.querySelector("button[type=submit]");
    if (submit.disabled) return;
    submit.disabled=true;
    try {
    const email = document.querySelector("#adminEmail").value.trim();
    const password = document.querySelector("#adminPassword").value;
    // 直接用 REST API 登录，绕过 supabase-js 的兼容问题
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        "apikey": SUPABASE_ANON_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email, password })
    });
    const authData = await res.json();
    if (!res.ok) {
      return alert(`登录失败：${authData.error_description || authData.msg || authData.error || "未知错误"}`);
    }
    const login = await state.supabase.auth.setSession({
      access_token: authData.access_token,
      refresh_token: authData.refresh_token
    });
    if (login.error) throw login.error;
    document.getElementById("adminLoginForm").reset();
    await refreshAuth();
    } catch {
      alert("登录未完成，请检查网络后重试。");
    } finally { submit.disabled=false; }
  });

  bindIfExists("#adminLogoutBtn", "click", async () => {
    if (state.mode !== "cloud") return;
    if (state.cloudSaving || state.seasonLoading) return;
    const {error} = await state.supabase.auth.signOut({scope:"local"});
    if (error) return alert("退出未完成，请重试。");
    for (const id of ["changePasswordForm","resetPasswordForm","adminLoginForm","adminManageForm"]) document.getElementById(id).reset();
    document.getElementById("passwordManageResult").textContent = "";
    await refreshAuth();
  });

  bindIfExists("#changePasswordForm", "submit", async (e) => {
    e.preventDefault();
    if (!mustMediaEditor()) return;
    if (state.mode !== "cloud") return alert("仅云端模式支持修改密码。");
    const newPassword = document.querySelector("#newPasswordInput").value;
    if (!newPassword || newPassword.length < 6) return alert("新密码至少 6 位。");
    const { error } = await state.supabase.auth.updateUser({ password: newPassword });
    if (error) return alert(`修改密码失败：${error.message}`);
    document.querySelector("#newPasswordInput").value = "";
    document.querySelector("#passwordManageResult").textContent = "密码修改成功。";
  });

  bindIfExists("#resetPasswordForm", "submit", async (e) => {
    e.preventDefault();
    if (!mustAdmin()) return;
    if (state.mode !== "cloud") return alert("仅云端模式支持密码重置邮件。");
    const inputEmail = document.querySelector("#resetEmailInput").value.trim().toLowerCase();
    const targetEmail = inputEmail || (state.currentUserEmail || "").toLowerCase();
    if (!targetEmail) return alert("请输入目标邮箱，或先登录账号。");
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { error } = await state.supabase.auth.resetPasswordForEmail(targetEmail, { redirectTo });
    if (error) return alert(`发送失败：${error.message}`);
    document.querySelector("#resetEmailInput").value = "";
    document.querySelector("#passwordManageResult").textContent = `重置邮件已发送至：${targetEmail}`;
  });

  bindIfExists("#adminManageForm", "submit", async (e) => {
    e.preventDefault();
    if (!mustAdmin()) return;
    if (!state.canManageAdmins) return alert("仅超级管理员可添加管理员。");
    if (state.mode !== "cloud") return alert("仅云端模式可管理管理员。");
    const email = document.querySelector("#newAdminEmail").value.trim().toLowerCase();
    if (!email) return alert("请输入管理员邮箱。");
    const role = document.querySelector("#newAdminRole").value;
    const existing = state.adminUsers.find(u=>u.email.toLowerCase()===email);
    try {
      if (!await changeStaff(existing?.email || email, role, true, existing)) return;
    } catch (error) { return alert(error.message); }
    document.querySelector("#newAdminEmail").value = "";
    const roleLabel = role === "media_editor" ? "媒体编辑" : "赛事管理员";
    document.querySelector("#adminManageResult").textContent = `已授权${roleLabel}：${email}`;
  });

  bindIfExists("#adminUsersTable", "click", async (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (!mustAdmin()) return;
    if (!state.canManageAdmins) return alert("仅超级管理员可禁用/启用管理员。");
    if (state.mode !== "cloud") return alert("仅云端模式可管理管理员。");
    if (btn.dataset.action !== "toggle-admin") return;
    const email = btn.dataset.email;
    const row = state.adminUsers.find((u) => u.email === email);
    if (!row) return;
    try {
      if (!await changeStaff(email, row.role, !row.is_active, row)) return;
    } catch (error) { return alert(error.message); }
    document.querySelector("#adminManageResult").textContent = `已${row.is_active ? "禁用" : "启用"}管理员：${email}`;
  });

  bindIfExists("#exportBackupBtn", "click", () => {
    if (!mustAdmin()) return;
    const now = new Date();
    const filename = `football-backup-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}.json`;
    downloadJson(filename, getBackupPayload());
    document.querySelector("#backupResult").textContent = "备份已导出。";
  });

  bindIfExists("#importBackupInput", "change", async (e) => {
    if (!mustAdmin()) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const request = seasonRequest;
      const text = await file.text();
      const payload = JSON.parse(text);
      if (request !== seasonRequest || !mustAdmin() || state.cloudSaving) return;
      validateBackup(payload);
      const target = state.mode === "cloud" ? "云端" : "本机";
      if (!window.confirm(`将覆盖${target} ${payload.season} 赛季的赛程、赛果、球员及纪律数据（共 ${payload.matches.length} 场小组赛），请确认已备份。继续？`)) return;
      applyBackupPayload(payload);
      if (!await persistChanges("恢复失败")) return;
      populateTeamSelects();
      document.querySelector("#backupResult").textContent = "备份恢复成功。";
    } catch (error) {
      alert(`恢复失败：${error.message}`);
    } finally {
      e.target.value = "";
    }
  });

  bindIfExists("#reloadCloudBtn", "click", async () => {
    if (!mustAdmin()) return;
    if (state.mode !== "cloud") return alert("当前不是云端模式。");
    try {
      if (!await switchSeason(state.currentSeason)) return;
      document.querySelector("#backupResult").textContent = "已从云端重新读取。";
    } catch (error) {
      alert(`读取云端失败：${error.message}`);
    }
  });

  // Media upload
  bindIfExists("#mediaUploadForm", "submit", async (e) => {
    e.preventDefault();
    if (!mustMediaEditor()) return;
    const fileInput = document.querySelector("#mediaFileInput");
    const file = fileInput.files?.[0];
    if (!file) return alert("请选择文件。");
    const maxSize = file.type.startsWith("video/") ? 200 * 1024 * 1024 : 20 * 1024 * 1024;
    if (file.size > maxSize) return alert(`文件过大。${file.type.startsWith("video/") ? "视频" : "图片"}最大 ${maxSize / 1024 / 1024}MB。`);
    const dateEl = document.querySelector("#mediaUploadDate");
    if (!dateEl.value) dateEl.value = new Date().toISOString().slice(0, 10);
    const mediaDate = dateEl.value;
    const description = document.querySelector("#mediaDescription").value.trim();
    const resultEl = document.querySelector("#mediaUploadResult");
    resultEl.textContent = "上传中...";
    try {
      await uploadMatchMedia(file, mediaDate, description);
      fileInput.value = "";
      document.querySelector("#mediaDescription").value = "";
      resultEl.textContent = "上传成功！";
    } catch (err) {
      resultEl.textContent = `上传失败：${err.message}`;
    }
  });

  // Date filter
  bindIfExists("#mediaDateFilter", "change", () => renderMatchMedia());

  // Delete media
  bindIfExists("#matchMediaGallery", "click", (e) => {
    const btn = e.target.closest("[data-action='delete-media']");
    if (!btn) return;
    if (!mustMediaEditor()) return;
    deleteMatchMedia(btn.dataset.id);
  });

  // Init media upload date to today
  const mediaDateEl = document.querySelector("#mediaUploadDate");
  if (mediaDateEl) mediaDateEl.value = new Date().toISOString().slice(0, 10);
}

function clearAdminSession() {
  state.canEdit = false;
  state.isMediaOnly = false;
  state.canManageAdmins = false;
  state.accountEmail = "";
  state.currentUserEmail = "";
  state.adminRole = "";
  state.adminUsers = [];
  state.players = [];
  cloudBaseline = null;
}

async function refreshAuth(signal) {
  if (state.mode !== "cloud") return;
  clearAdminSession();
  const request = ++seasonRequest;
  state.seasonLoading = true;
  updateModeUI();
  let accessMessage = "";
  try {
    const { data, error } = await state.supabase.auth.getSession();
    if (error) throw error;
    const email = data?.session?.user?.email;
    if (email) {
      if (request !== seasonRequest) return;
      state.accountEmail = email;
      let query = state.supabase.from("admin_users").select("email,is_active,role")
        .eq("email", email.toLowerCase()).eq("is_active", true);
      if (signal) query = query.abortSignal(signal);
      const result = await query.maybeSingle();
      if (result.error) throw result.error;
      if (request !== seasonRequest) return;
      if (["owner", "admin", "media_editor"].includes(result.data?.role)) {
        state.currentUserEmail = email;
        state.adminRole = result.data.role;
        if (state.adminRole === "owner") await loadAdminUsers(signal);
      } else accessMessage = "当前账号没有管理权限，仅可浏览";
    }
  } catch {
    if (request !== seasonRequest) return;
    clearAdminSession();
    accessMessage = "管理员身份验证失败，仅可浏览";
  }
  if (request !== seasonRequest) return;
  try {
    if (!await loadCloudData(signal)) return;
    state.isMediaOnly = state.adminRole === "media_editor";
    state.canEdit = state.isMediaOnly || !!cloudBaseline;
    state.canManageAdmins = state.adminRole === "owner" && state.canEdit;
    if (accessMessage) state.syncStatus = accessMessage;
  } catch {
    if (request !== seasonRequest) return;
    useOfflineSeason();
  }
  state.seasonLoading = false;
  if (!signal) {
    populateTeamSelects();
    renderAll();
  }
}

function requestedSeason() {
  const year = new URLSearchParams(window.location.search).get("season");
  return /^\d{4}$/.test(year) ? year : null;
}

async function tryInitSupabase() {
  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  const demo = new URLSearchParams(window.location.search).get("demo") === "1";
  if (window.location.protocol === "file:" || (localHost && demo)) {
    state.mode = "local";
    state.syncStatus = "本机演示 · 不同步到云端";
    state.currentUserEmail = "local-admin";
    state.canEdit = true;
    state.adminRole = "owner";
    loadLocal();
    return;
  }
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !window.supabase) {
    useOfflineSeason();
    return;
  }
  const controller = new AbortController();
  let timeoutId = window.setTimeout(() => controller.abort(), 8000);
  let readingSeasons = true;
  try {
    boardCloudClient ??= window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false
      }
    });
    state.supabase = boardCloudClient;
    state.mode = "cloud";
    const { data, error } = await state.supabase.from("season_config")
      .select("season,group_a_teams,group_b_teams").abortSignal(controller.signal);
    if (controller.signal.aborted || error || !Array.isArray(data)) throw error || new Error("无法读取赛季列表");
    readingSeasons = false;
    // Give the season itself a full timeout after a slow initial connection.
    window.clearTimeout(timeoutId);
    timeoutId = window.setTimeout(() => controller.abort(), 15000);
    const configured = cleanSeasons(data.filter((c) => c.group_a_teams?.length && c.group_b_teams?.length).map((c) => c.season));
    state.currentSeason = requestedSeason() || configured.at(-1) || "2026";
    saveKnownSeasons(["2026", "2027", state.currentSeason, ...data.map((c) => c.season)]);
    state.syncStatus = `正在加载 ${state.currentSeason} 赛季…`;
    await refreshAuth(controller.signal);
  } catch {
    useOfflineSeason();
    // Reconnect only for the initial public read deadline, never for permissions or a write.
    return readingSeasons && controller.signal.aborted && window.navigator?.onLine !== false;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

// Re-read the current board without reloading or persisting a one-time invitation.
// Never retry a write, login or approval when recovering from a network error.
async function reconnectBoard() {
  if (state.mode !== "offline" || state.cloudSaving || state.seasonLoading) return;
  const selector = document.getElementById("seasonSelector");
  selector.disabled = true;
  state.seasonLoading = true;
  updateModeUI();
  try {
    if (!window.supabase) {
      // The deployed SDK is served locally by the same static build.
      await new Promise((resolve, reject) => {
        const sdk = document.createElement("script");
        const timer = setTimeout(reject, 10000);
        sdk.onload = () => { clearTimeout(timer); resolve(); };
        sdk.onerror = () => { clearTimeout(timer); reject(); };
        sdk.src = "./vendor/supabase.js";
        document.head.append(sdk);
      });
    }
    await tryInitSupabase();
  } catch {
    useOfflineSeason();
  } finally {
    state.seasonLoading = false;
    selector.disabled = false;
    renderSeasonSelector();
    populateTeamSelects();
    renderAll();
  }
}

async function init() {
  AccountRecovery.bind(() => window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false,
      storageKey:"sufa-recovery", flowType:"implicit" }
  }).auth);
  try { migrateV3toV4(); } catch { /* A blocked local cache must not break cloud reads. */ }
  state.currentSeason = requestedSeason() || "2026";
  saveKnownSeasons([...getKnownSeasons(), state.currentSeason]);
  const retryInitialRead = await tryInitSupabase();
  populateTeamSelects();
  // Set summary date to last match date or today
  const summaryDateEl = document.querySelector("#summaryDate");
  if (summaryDateEl) {
    const playedDates = state.matches.filter((m) => Array.isArray(m.score)).map((m) => m.date).sort();
    summaryDateEl.value = playedDates.length > 0 ? playedDates[playedDates.length - 1] : new Date().toISOString().slice(0, 10);
  }

  renderSeasonSelector();
  renderAll();
  bindEvents();
  initTabSwitch();
  StaffInvites.bind();
  drawKnockoutArrows();
  window.addEventListener("resize", scheduleKnockoutArrowDraw);
  if (retryInitialRead) await reconnectBoard();
}

function initTabSwitch() {
  MatchCentre.bind();
  document.getElementById("refreshScores").onclick = refreshScores;
}

function canRefreshScores() {
  return state.mode === "cloud" && !!state.supabase && !state.canEdit && !state.currentUserEmail &&
    !state.adminRole && !state.cloudSaving && !state.seasonLoading;
}

// Viewers can keep the current team / stage filters. A failed read leaves the last good view intact.
async function refreshScores(options = {}) {
  const automatic = options.automatic === true;
  const button = document.getElementById("refreshScores");
  if (!canRefreshScores() || button.disabled) return;
  const request = seasonRequest, season = state.currentSeason;
  const current = () => request === seasonRequest && season === state.currentSeason && canRefreshScores() &&
    (!automatic || options.isValid());
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  button.disabled = true;
  if (!automatic) button.textContent = "刷新中…";
  try {
    const snapshot = await CloudSync.readSeasonSnapshot(state.supabase, season, controller.signal, false);
    if (!current()) return;
    if (controller.signal.aborted) throw new Error("timeout");
    const data = CloudSync.seasonData(snapshot, season === "2026" ? CONFIG.knockoutMatches : []);
    if ((!data.matches.length && state.matches.length) || (!data.knockoutMatches.length && state.knockoutMatches.length)) {
      throw new Error("incomplete");
    }
    ScoreFeed.label("自动更新中");
    if (!ScoreFeed.accept(snapshot) && automatic) return;
    Object.assign(state, data, {lastNoticeHash: data.cardRules.lastNoticeHash || ""});
    if (state.syncStatus === "云端暂无该赛季比赛记录" && data.matches.length) state.syncStatus = "";
    renderAll();
    saveLocal();
    if (!automatic) Cup.message("已更新至 " + new Date().toLocaleTimeString("zh-CN", { timeZone:"Asia/Shanghai", hour12:false }));
  } catch {
    if (current()) {
      ScoreFeed.label("上次比分 · 自动重试中");
      if (!automatic) Cup.message("刷新失败，保留上次比分，请稍后重试。");
    }
  } finally {
    window.clearTimeout(timer);
    button.disabled = false;
    button.textContent = "刷新比分";
  }
}

init();
