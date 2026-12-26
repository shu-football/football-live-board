// Same public connection as the existing board. Never accept credentials,
// season, columns, table names, or name permissions from a visitor.
import {readFileSync} from "node:fs";
import {join} from "node:path";
import bridge from "../../student/bridge.js";

function connection() {
  // The board already ships these two public values. Read its exact declarations
  // from the deployed file, without evaluating browser code or printing them.
  try {
    const source=readFileSync(join(process.cwd(),"app.js"),"utf8");
    const url=source.match(/^const SUPABASE_URL\s*=\s*["'](https:\/\/[a-z0-9]+\.supabase\.co)["'];/m)?.[1];
    const key=source.match(/^const SUPABASE_ANON_KEY\s*=\s*["'](sb_publishable_[a-zA-Z0-9_-]+)["'];/m)?.[1];
    if(url && key)return {SUFA_PUBLIC_URL:url,SUFA_PUBLISHABLE_KEY:key};
  } catch { /* Missing build input: return the normal unavailable response. */ }
  return {};
}

export default async function cup(request) {
  const enabled=new URL(request.url).origin==="https://sufafootball.netlify.app" &&
    (process.env.SUFA_CUP_FEED===undefined || process.env.SUFA_CUP_FEED==="2027");
  const env=enabled && request.method==="GET"
    ? {...connection(),SUFA_CUP_FEED:"2027",SUFA_CUP_MATCHDAY:"enabled"} : {};
  // This release is anonymous even if a development allowlist was left set.
  const {statusCode,headers,body}=await bridge.handler({httpMethod:request.method},env);
  return new Response(body,{status:statusCode,headers});
}
