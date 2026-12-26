// Same public connection as the existing board. Never accept credentials,
// season, columns, table names, or name permissions from a visitor.
import connection from "../.runtime/cup-source.mjs";
import {createClient} from "@supabase/supabase-js";
import bridge from "../../student/bridge.js";

export default async function cup(request) {
  const enabled=new URL(request.url).origin==="https://sufafootball.netlify.app" &&
    (process.env.SUFA_CUP_FEED===undefined || process.env.SUFA_CUP_FEED==="2027");
  const env=enabled && request.method==="GET"
    ? {...connection,SUFA_CUP_FEED:"2027",SUFA_CUP_MATCHDAY:"enabled"} : {};
  // This release is anonymous even if a development allowlist was left set.
  const {statusCode,headers,body}=await bridge.handler({httpMethod:request.method},env,createClient);
  if(statusCode===503 && enabled)headers["Retry-After"]="30";
  return new Response(body,{status:statusCode,headers});
}
