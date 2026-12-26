// Server only. The Netlify wrapper stays closed until explicitly enabled.
const Cloud = require("../cloud-sync");
const {project} = require("./public-feed");
const season="2027";
const columns={
  season_config:"season,updated_at,group_a_teams,group_b_teams,card_rules",
  matches:"id,season,match_date,round_no,group_code,home_team,away_team,home_score,away_score",
  knockout_matches:"id,season,round,home_seed,away_seed,home_from,away_from,home_score,away_score,penalty",
  scorers:"id,season,player_name,team_name,goals",
  cards:"id,season,player_name,team_name,yellow_cards,red_cards"
};
async function readFeed(client,names,signal,matchday=false) {
  async function read(table) {
    const result=await client.from(table).select(columns[table],{count:"exact"})
      .eq("season",season).abortSignal(signal);
    const rows=result.data;
    if(result.error || !Array.isArray(rows) || rows.length!==result.count || rows.some(r=>r.season!==season))
      throw Error("incomplete read");
    if((table==="matches" || table==="knockout_matches") &&
      rows.some(row=>(row.home_score==null)!==(row.away_score==null)))throw Error("partial score");
    return rows;
  }
  async function config(){
    const result=await read("season_config");
    if(!result.length)return null;
    if(result.length!==1 || !Number.isFinite(Date.parse(result[0].updated_at)) ||
        Object.hasOwn(result[0].card_rules || {},"_pendingUntil"))
      throw Error("snapshot unavailable");
    return result[0];
  }
  const first=await config();
  if(!first)return null;
  const tables={scorers:[],cards:[]};
  const allowed=["matches","knockout_matches"];
  if(names) allowed.push("scorers","cards");
  await Promise.all(allowed.map(async k=>{tables[k]=await read(k);}));
  const last=await config();
  if(!last || last.updated_at!==first.updated_at)throw Error("snapshot changed");
  if(!tables.matches.length && !tables.knockout_matches.length &&
      !first.group_a_teams?.length && !first.group_b_teams?.length)return null;
  const data=Cloud.seasonData({season,seasonConfig:first,tables});
  return project({season,...data},{names,updated:first.updated_at,matchday});
}
function approvedPairs(env) {
  if(env.SUFA_CUP_DISPLAY_NAMES!=="approved")return false;
  try{
    const pairs=JSON.parse(env.SUFA_CUP_NAME_ALLOWLIST);
    if(!Array.isArray(pairs) || !pairs.length || pairs.length>500 ||
      pairs.some(row=>!Array.isArray(row) || row.length!==2 ||
        row.some(v=>typeof v!=="string" || !v.trim() || v.length>60)))return false;
    return new Set(pairs.map(row=>JSON.stringify(row)));
  }catch{return false;}
}
async function handler(event,env=process.env,createClient) {
  const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",
    "X-Content-Type-Options":"nosniff"};
  const error=statusCode=>({statusCode,headers,body:'{"available":false}'});
  if(event.httpMethod!=="GET")return {...error(405),headers:{...headers,Allow:"GET"}};
  if(env.SUFA_CUP_FEED!==season)return error(503);
  const url=env.SUFA_PUBLIC_URL, key=env.SUFA_PUBLISHABLE_KEY;
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url||"") ||
     !key?.startsWith("sb_publishable_"))return error(503);
  try {
    const client=(createClient || require("@supabase/supabase-js").createClient)(url,key,{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const names=approvedPairs(env);
    const feed=await readFeed(client,names,AbortSignal.timeout(6500),env.SUFA_CUP_MATCHDAY==="enabled");
    if(!feed)return {statusCode:200,headers,body:JSON.stringify({version:1,season,status:"upcoming"})};
    if(!names)headers["Netlify-CDN-Cache-Control"]="public, max-age=5";
    return {statusCode:200,headers,body:JSON.stringify(feed)};
  } catch(e){return error(503);}
}
module.exports={handler,readFeed};
