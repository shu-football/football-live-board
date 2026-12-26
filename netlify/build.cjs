const fs = require("node:fs");
const path = require("node:path");

// Keep the existing site build exactly as it is. Resolve the site's public
// connection once at build time, not from a Lambda-specific working directory.
function prepare() {
  const source=fs.readFileSync(path.join(__dirname,"../app.js"),"utf8");
  const url=source.match(/^const SUPABASE_URL\s*=\s*["'](https:\/\/[a-z0-9]+\.supabase\.co)["'];/m)?.[1];
  const key=source.match(/^const SUPABASE_ANON_KEY\s*=\s*["'](sb_publishable_[a-zA-Z0-9_-]+)["'];/m)?.[1];
  if(!url || !key) throw Error("Cannot verify the board's public configuration.");
  const folder=path.join(__dirname,".runtime");
  fs.mkdirSync(folder,{recursive:true});
  const settings={SUFA_PUBLIC_URL:url,SUFA_PUBLISHABLE_KEY:key};
  fs.writeFileSync(path.join(folder,"cup-source.mjs"),"export default "+JSON.stringify(settings)+";\n");
}
if(require.main===module){
  require("../build-site.js");
  prepare();
}
module.exports=prepare;
