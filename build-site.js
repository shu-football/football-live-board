// Only these assets belong on the public site. Keep tests, SQL and working notes out.
const fs = require("node:fs");
const path = require("node:path");
const output = "dist";
const runtime = [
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
let html = fs.readFileSync("index.html", "utf8");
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
console.log("Published",runtime.length+4,"files to dist.");
