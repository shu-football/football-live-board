// Only these assets belong on the public site. Keep tests, SQL and working notes out.
const fs = require("node:fs");
const path = require("node:path");
const output = "dist";
const runtime = [
  "spectator.js", "spectator.css",
  "recovery.js", "matchday.js", "matchday.css",
  "staff-invites.js", "staff-invites.css",
  "finals.css", "finals.js",
  "season-stats.js", "match-log.js", "score-feed.js", "assets/finals.webp",
  "draw-sound.js",
  "posters.js",
  "draw-engine.js", "ceremony.js", "ceremony.css", "assets/stadium.webp", "assets/ball.webp",
  "planner.js",
  "roster.js",
  "cup.js", "cup.css", "assets/trophy.webp", "assets/kick.webp",
  "styles.css", "dom-utils.js", "schedule-utils.js", "match-centre.js", "app.js", "rankings.js",
  "player-pool.js", "cloud-sync.js", "draw.html", "draw.js", "draw.css", "assets/hero.svg", "assets/sufa-logo.png"
];
const scripts = {
  "html2canvas": "html2canvas/dist/html2canvas.min.js",
  "xlsx": "xlsx/dist/xlsx.full.min.js",
  "@supabase/supabase-js": "@supabase/supabase-js/dist/umd/supabase.js"
};
function publish(source, target = source) {
  const dest = path.join(output, target);
  fs.mkdirSync(path.dirname(dest), { recursive:true });
  fs.copyFileSync(source,dest);
}
runtime.forEach(file=>publish(file));
// Only these five images and two award credits belong in the website review.
// Never read the private player archive or a registration sheet here.
const portraits = ["2026-gold.jpg", "2026-silver.jpg", "2026-bronze.jpg"];
const awards = {
  boot:{team:"文法体",player:"艾力西尔",shirt:10,goals:11,file:"2026-boot.jpg"},
  star:{team:"机自",player:"吴昊儒",shirt:7,file:"2026-mvp.png"}
};
function honourPhoto(file) {
  const photo = "assets/honours/"+file;
  publish("student/archive/"+file,photo);
  return "./"+photo;
}
function publicReview() {
  const source = require("./student/archive/2026.json");
  const cup = require("./student/archive/core")(source);
  require("./student/archive/public").attachReports(cup);
  const games = cup.games.map(g=>{
    const id = g.id.replace(/^2026-/,"");
    const row = {id,home:g.home,away:g.away,date:g.date,score:g.score,penalty:g.penalty || null};
    if (g.bulletin) {
      const counts = [0,1].map(i=>{
        const team = i ? g.away : g.home;
        const items = g.bulletin.entries.filter(e=>e.team===team);
        return ["goal","own","yellow","red"].map(type=>
          items.reduce((n,e)=>n+(e.type===type?e.count:0),0));
      });
      row.report = {counts,forfeit:g.bulletin.forfeit};
    }
    return row;
  });
  const podium = portraits.map((file,i)=>{
    const row = cup.archive.wall[i];
    if (path.basename(row.photo)!==file) throw Error("领奖照片与名次不符");
    return {team:row.team,college:row.college,photo:honourPhoto(file)};
  });
  const personal = Object.fromEntries(Object.entries(awards).map(([kind,{file,...row}])=>{
    if (!cup.teams.includes(row.team)) throw Error("个人荣誉的学院不在本届参赛名单中");
    return [kind,{...row,photo:honourPhoto(file)}];
  }));
  return {season:source.season,games,podium,personal};
}
let html = fs.readFileSync("index.html", "utf8");
const placeholder = '<script type="application/json" id="seasonReview"></script>';
if (!html.includes(placeholder)) throw Error("Missing season review marker");
const review = JSON.stringify(publicReview()).replace(/</g,"\\u003c");
html = html.replace(placeholder,()=>placeholder.replace("</script>",()=>review+"</script>"));
// UI availability only. Supabase still verifies accounts and enforces permissions.
// Never put mail credentials in the build environment or browser bundle.
if (process.env.SUFA_INVITE_SIGNUP === "verified") {
  const marker = '<meta name="sufa-invite-signup" content="off" />';
  if (!html.includes(marker)) throw Error("Missing invite registration marker");
  html = html.replace(marker, '<meta name="sufa-invite-signup" content="verified" />');
}
for (const [pkg, file] of Object.entries(scripts)) {
  const dest = "vendor/" + path.basename(file);
  publish("node_modules/" + file, dest);
  const prefix = "https://cdn.jsdelivr.net/npm/" + pkg + "@";
  const start = html.indexOf(prefix);
  if (start === -1) throw Error("Missing dependency: " + pkg);
  html = html.slice(0,start) + "./" + dest + html.slice(html.indexOf('"',start));
}
fs.writeFileSync(path.join(output, "index.html"), html);
console.log("Published",runtime.length+portraits.length+Object.keys(awards).length+4,"files to dist.");
