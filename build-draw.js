// One-file backup for venues without network access. Uses only public draw code and assets.
const fs = require("node:fs");
const path = require("node:path");
const text = file=>fs.readFileSync(path.join(__dirname,file),"utf8");
const output=process.argv[2];
const year=process.argv[3]||"2027";
if(!output||!/^\d{4}$/.test(year)||!output.endsWith(".html")) throw Error("Usage: node build-draw.js <output.html> [year]");
const images={};
for(const file of ["assets/stadium.webp","assets/ball.webp","assets/sufa-logo.png"]) {
  images["./"+file]="data:image/"+file.split(".").pop()+";base64,"+fs.readFileSync(path.join(__dirname,file)).toString("base64");
}
function script(file) {return "<script>"+text(file).replace(/<\/script/gi,"<\\/script")+"</script>";}
const html=text("draw.html")
  .replace("<body>",'<body data-season="'+year+'">')
  .replaceAll('href="./index.html"','href="#drawHeading"')
  .replace("← 返回看板",year+" · 离线版")
  .replace("抽签后可复制结果或返回排赛。","仅提取队名，不会上传报名表。")
  .replace(/<p class="note">.*?<\/p>/,'<p class="note">离线版不联网。请在关闭标签页前保存分组图或复制分组结果。</p>')
  .replace(/<link rel="stylesheet" href="\.\/([\w.-]+)" \/>/g,(_,file)=>"<style>"+text(file)+"</style>")
  .replace(/\.\/assets\/[\w.-]+/g,file=>images[file]||file)
  .replace(/<script src="\.\/([\w.-]+)"><\/script>/g,(_,file)=>script(file))
  .replace(/<template id="tool-XLSX".*?<\/template>/,()=>script("node_modules/xlsx/dist/xlsx.full.min.js")+
    "<script>window.drawImages="+JSON.stringify(images)+"</script>");
if(/<script src=|href="https?:|src="https?:|supabase\.co/i.test(html)) throw Error("Offline bundle contains unexpected external dependency");
// During an update, require an exact match to a previous generated build.
const previous=process.argv[4];
const refresh=previous && path.resolve(previous)!==path.resolve(output) && fs.existsSync(output)
  && fs.readFileSync(previous).equals(fs.readFileSync(output));
fs.writeFileSync(output,html,{flag:refresh?"w":"wx"});
console.log("Offline draw created:",fs.statSync(output).size,"bytes");
