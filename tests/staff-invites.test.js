const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {readLink,issue,reason}=require("../staff-invites");

const migration=path.join(__dirname,"..","supabase-staff-invites.sql");
test("staff upgrade checks all eight tables in one block, without temporary relations",{
  skip: !fs.existsSync(migration) && "Private migration is not part of the web release"
},()=>{
  const sql=fs.readFileSync(migration,"utf8");
  assert.doesNotMatch(sql,/\b(?:sufa_upgrade_check|pg_temp)\b|create\s+temp(?:orary)?\s+table/i);
  const parts=sql.split("$sufa_upgrade$");
  assert.equal(parts.length,3);
  assert.match(parts[0],/begin;[\s\S]*do\s+$/i);
  assert.match(parts[2],/^;\s*commit;\s*select 'SUFA_INVITES_OK'/i);
  const names=parts[1].match(/board_tables constant text\[\] := array\[(.*?)\]/)[1].replaceAll("'","").split(",");
  assert.deepEqual(names.sort(),["admin_users","cards","knockout_matches","match_media","matches","players","scorers","season_config"]);
  assert.equal(parts[1].match(/foreach board_table in array board_tables loop/g).length,2);
  assert.match(parts[1],/raise exception 'Board data changed during upgrade/);
});

test("invite links carry a different single fragment, never the season, match or application data",()=>{
  const links=Array.from({length:40},()=>issue("https://example.invalid/index.html?match=old&season=2026#old"));
  assert.equal(new Set(links.map(l=>l.token)).size,links.length);
  for(const {url,token} of links) {
    const parsed=readLink(url);
    assert.match(token,/^[0-9a-f]{64}$/);
    assert.equal(parsed.token,token);
    assert.equal(parsed.clean,"https://example.invalid/index.html");
    assert.equal(new URL(url).search,"");
  }
});
test("invalid links fail closed and unrelated hashes are left alone",()=>{
  for(const bad of ["","x".repeat(64),"a".repeat(63),"a".repeat(65),"a".repeat(64)+"&role=admin","%3Cscript%3E"]) {
    const parsed=readLink("https://example.invalid/#invite="+bad);
    assert.equal(parsed.token,"");
    assert.equal(parsed.clean,"https://example.invalid/");
  }
  for(const suffix of ["#settings","?invite=wrong","#foo=invite","#"]) assert.equal(readLink("https://example.invalid/"+suffix),null);
  assert.throws(()=>issue("http://example.invalid/"),/HTTPS_ONLY/);
  assert.throws(()=>issue("file:///draw.html"),/HTTPS_ONLY/);
  assert.ok(issue("http://localhost:8080/").url.startsWith("http://localhost:8080/#invite="));
});
test("messages avoid echoing raw server responses",()=>{
  assert.match(reason({code:"PGRST202"}),/未启用/);
  assert.match(reason({message:"OWNER_REQUIRED"}),/超级管理员/);
  for(const message of ["unexpected-address","toString","constructor"]) {
    assert.equal(typeof reason({message}),"string");
    assert.ok(!reason({message}).includes(message));
  }
});
