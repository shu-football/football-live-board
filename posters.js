// Compose shareable PNGs from the currently displayed public fixtures, never from the roster.
const Posters = (() => {
  async function picture(src) {
    const img = new Image();
    img.src=window.drawImages?.[src] || src;
    await img.decode();
    return img;
  }
  const loadText = (ctx,text,size,x,y,width,color,align="left",bold=800) => {
    ctx.font=bold+' '+size+'px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillStyle=color;
    ctx.textAlign=align;
    ctx.fillText(text,x,y,width);
  };
  async function render(rows,season) {
    const first=rows[0];
    const titleGame=rows.length===1 && first.played && first.round==="Final";
    const [cover,icon]=await Promise.all([picture(titleGame?"./assets/trophy.webp":"./assets/kick.webp"),picture("./assets/sufa-logo.png")]);
    const canvas=document.createElement("canvas");
    canvas.width=1080;
    canvas.height=540+Math.max(1,rows.length)*260+(rows.length===1?105:0);
    const ctx=canvas.getContext("2d");
    const ink="#071e4f",blue="#082dda",yellow="#fff000";
    const label=(...args)=>loadText(ctx,...args);
    function rect(color,x,y,w,h) { ctx.fillStyle=color;ctx.fillRect(x,y,w,h); }
    rect("white",0,0,1080,canvas.height);
    const subject=titleGame?first[getMatchWinner(first).winner]+"夺冠":
      rows.length===1?first.label:rows.every(m=>m.played)?"比赛日战报":"比赛日赛程";
    const h=392;
    const scale=h/cover.naturalHeight;
    const w=cover.naturalWidth*scale;
    if(titleGame) rect(ink,0,0,1080,h);
    ctx.drawImage(cover,1080-w,0,w,h);
    label("学院杯  "+season,54,54,104,465,titleGame?"white":blue);
    if(!titleGame) rect(yellow,38,139,485,117);
    label(subject,76,53,226,455,titleGame?"#ffe18c":blue);
    label(MatchCentre.day(first.date),36,52,333,470,titleGame?"white":ink,"left",600);
    rect(blue,0,h,1080,8);
    for(const [i,m] of rows.entries()) {
      const y=h+14+i*260;
      const single=rows.length===1;
      const result=m.played?m.score:m.live?.score;
      const status=m.played?"完场":m.live?.phase||"待赛";
      const info=[single?"":m.label,m.time,m.venue,status].filter(Boolean).join("   ·   ");
      label(info,31,540,y+63,980,"#405679","center",600);
      const cy=y+(single?202:157);
      label(m.home,single?66:48,221,cy,370,ink,"center");
      label(m.away,single?66:48,859,cy,370,ink,"center");
      label(result?result.join(" : "):"VS",single?86:66,540,cy,230,blue,"center");
      let caption=ScheduleUtils.validScore(m.penalty)?"点球 "+m.penalty.join(" : "):"";
      if(single&&m.events?.length){
        const goals=m.events.filter(e=>e.type==="goal");
        if(goals.length&&goals.length<=4) caption+="   "+goals.map(e=>e.player+" "+e.minute+"′").join("   ");
      }
      if(caption) label(caption,30,540,cy+65,960,ink,"center",600);
      rect("#ccd7f2",52,y+(single?346:246),976,2);
    }
    const end=canvas.height;
    ctx.drawImage(icon,50,end-101,68,68);
    label("上海大学足球协会",31,133,end-56,540,ink);
    label("SUFA   /   COLLEGE CUP",24,1025,end-58,350,blue,"right",700);
    return canvas;
  }
  async function groups(groups,season) {
    const canvas=document.createElement("canvas");
    canvas.width=1080; canvas.height=1280;
    const ctx=canvas.getContext("2d");
    const label=(...args)=>loadText(ctx,...args);
    const [ground,logo,ball]=await Promise.all(["stadium.webp","sufa-logo.png","ball.webp"].map(file=>picture("./assets/"+file)));
    ctx.fillStyle="#001444";ctx.fillRect(0,0,1080,1280);
    ctx.drawImage(ground,0,0,1080,660);
    ctx.drawImage(ball,797,18,234,234);
    label("学院杯"+(season?"  "+season:""),48,54,88,648,"white");
    label("小组抽签结果",82,48,198,720,"#ffef15");
    for(const [j,group] of ["A","B"].entries()) {
      const x=50+504*j;
      ctx.fillStyle=j?"#ffed12":"#084aec";ctx.fillRect(x,275,476,95);
      label(group+" 组",48,x+32,338,300,j?"#03185d":"white");
      const list=groups["group"+group];
      for(const [i,team] of list.entries()){
        const y=370+87*i;
        ctx.fillStyle=i%2?"#102d67":"#092057";
        ctx.fillRect(x,y,476,87);
        label(group+(i+1),31,x+32,y+57,69,"#ffed12");
        label(team,38,x+116,y+57,330,"white");
      }
    }
    label(ScheduleUtils.sizeSummary(groups.groupA.length,groups.groupB.length),31,540,1138,970,"white","center",600);
    ctx.drawImage(logo,52,1177,66,66);
    label("上海大学足球协会",31,134,1222,600,"white");
    label("SUFA   /   COLLEGE CUP",24,1025,1220,380,"#d0e4ff","right");
    return canvas;
  }
  async function save(promise,button,title) {
    if(button.disabled) return;
    const status=document.getElementById("copyStatus")||document.getElementById("dialogStatus");
    const notify=msg=>{
      if(status && (status.id==="copyStatus"||status.closest("dialog")?.open)) status.textContent=msg;
      else Cup.message(msg);
    };
    button.disabled=true;
    try {
      const canvas=await promise;
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if(!blob) throw Error("image");
      const target=URL.createObjectURL(blob);
      const a=document.createElement("a");
      a.href=target;
      a.download=title+".png";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(target),30000);
      notify("已生成 PNG，请查看浏览器下载。");
    } catch {
      notify(location.protocol==="file:"?"请从网站打开后保存海报，也可先复制结果。":"海报生成失败，请检查图片是否加载后再试。");
    } finally { button.disabled=false; }
  }
  const match=(m,b)=>save(render([m],state.currentSeason),b,"学院杯_"+state.currentSeason+"_"+m.id);
  const daily=(rows,b)=>save(render(rows,state.currentSeason),b,"学院杯_"+rows[0].date);
  const draw=(data,season,b)=>save(groups(data,season),b,"学院杯_"+(season||"")+"分组结果");
  async function graphic(kind,season,slots,awards,title) {
    const [field,logo]=await Promise.all([picture("./assets/finals.webp"),picture("./assets/sufa-logo.png")]);
    const canvas=document.createElement("canvas");
    const wide=kind==="bracket";
    const w=canvas.width=wide?1920:1080;
    const list=kind==="boot"?awards.boot:kind==="star"?awards.star:null;
    const h=canvas.height=wide?1080:list?Math.max(1350,960+list.length*94):1350;
    const ctx=canvas.getContext("2d"),navy="#071f46",gold="#ffdf56",white="#ffffff",ice="#e5f1ff";
    const write=(text,size,x,y,width,color=navy,align="center")=>loadText(ctx,String(text),size,x,y,width,color,align);
    function block(x,y,b,d,bg,r=0) {
      ctx.fillStyle=bg;ctx.beginPath();ctx.roundRect(x,y,b,d,r);ctx.fill();
    }
    block(0,0,w,h,wide?ice:"#02132e");
    const picW=wide?w:w*2.7;
    ctx.drawImage(field,(w-picW)/2,wide?-455:h-picW/3,picW,picW/3);
    if(wide) block(0,0,w,185,"rgba(1,17,47,.55)");
    block(48,40,74,74,white,3);
    ctx.drawImage(logo,51,43,68,68);
    write("上海大学足球协会",29,144,74,390,white,"left");
    write("SHANGHAI UNIVERSITY FOOTBALL ASSOCIATION",15,144,99,465,ice,"left");
    write("学院杯  /  "+season,32,w-54,92,400,white,"right");
    if(wide) {
      write(title,72,w/2,272,1300);
      const coords={QF1:[54,364],QF2:[54,698],QF3:[1556,364],QF4:[1556,698],
        SF1:[429,524],SF2:[1181,524],Final:[805,365],Third:[805,720]};
      ctx.lineWidth=5;ctx.strokeStyle="#839aba";
      for(const [key,[x,y]] of Object.entries(coords)) slots[key].rows.forEach((row,i)=>{
        if(!Object.hasOwn(coords,row.from)) return;
        const [px,py]=coords[row.from],forward=px<x;
        const x1=px+(forward?310:0),x2=x+(forward?0:310),mid=x1+(x2-x1)*(key==="Third"?.35:.58);
        ctx.beginPath();ctx.moveTo(x1,py+130);ctx.lineTo(mid,py+130);
        ctx.lineTo(mid,y+93+i*76);ctx.lineTo(x2,y+93+i*76);ctx.stroke();
      });
      for(const [key,[x,y]] of Object.entries(coords)) {
        const slot=slots[key];
        block(x,y,310,208,white,12);
        block(x,y,310,56,navy,[12,12,0,0]);
        write(slot.name,26,x+16,y+38,145,white,"left");
        write(slot.live?.phase||(slot.played?"完场":slot.time||"待赛"),19,x+294,y+36,130,ice,"right");
        slot.rows.forEach((r,i)=>{
          const top=y+57+76*i;
          if(r.winner) block(x+4,top+2,302,69,"#fff1a5",7);
          write(r.team||r.seed,30,x+16,top+48,192,navy,"left");
          write(r.score,30,x+293,top+48,77,navy,"right");
        });
        if(key==="Final"&&slot.winner) write("冠军 · "+slot.winner,32,x+155,y+260,400,"#805510");
      }
      write("括号内为点球决胜比分",25,w/2,1025,1120,"#445f84");
      return canvas;
    }
    write(title,90,540,287,980,gold);
    block(478,342,124,5,gold);
    const winner=list?.length===1 && awards.portraits?.[kind];
    const portrait=winner && await picture(winner.photo).catch(()=>null);
    if(portrait) {
      // Keep the full supplied artwork, including the boot caption and the MVP's number.
      const scale=Math.min(858/portrait.naturalWidth,534/portrait.naturalHeight);
      const pw=Math.round(portrait.naturalWidth*scale), ph=Math.round(portrait.naturalHeight*scale);
      const left=Math.round((w-pw)/2),top=Math.round(654-ph/2);
      block(left-3,top-3,pw+6,ph+6,gold);
      ctx.drawImage(portrait,left,top,pw,ph);
      write(winner.player,86,540,1030,985,white);
      write(winner.team+"  /  "+winner.shirt+" 号"+(winner.goals?"  /  "+winner.goals+" 球":""),42,540,1104,920,gold);
    } else if(list) {
      const size=list.length===1?108:list.length<4?72:49;
      const step=Math.min(185,Math.floor((h-780)/list.length));
      const middle=(h+50)/2;
      list.forEach((entry,i)=>{
        const y=middle+(i-(list.length-1)/2)*step;
        write(entry.player,size,540,y,960,white);
        write(entry.team+(entry.goals?"    /    "+entry.goals+" 球":""),list.length<4?45:29,540,y+(list.length<4?82:43),935,gold);
      });
    } else if(kind==="podium") {
      ["冠军","亚军","季军"].forEach((name,i)=>{
        const y=472+i*212;
        write("—  "+name+"  —",40,540,y,530,[gold,"#e0edff","#ffc796"][i]);
        write(awards.podium[i],i===0?104:73,540,y+108,930,white);
      });
    } else {
      const ids=kind==="eight"?["QF1","QF2","QF3","QF4"]:["SF1","SF2"];
      ids.forEach((id,i)=>{
        const slot=slots[id],y=(kind==="eight"?432:544)+i*(kind==="eight"?152:225);
        write(slot.name,30,540,y,520,ice);
        block(54,y+22,972,88,"#f1f6ff",6);
        write(slot.rows[0].team,44,286,y+82,397);
        write("VS",35,540,y+80,90,"#0647b1");
        write(slot.rows[1].team,44,791,y+82,397);
      });
    }
    return canvas;
  }
  function finals(kind,slots,d,button) {
    const title={eight:"八强对阵",four:"四强对阵",bracket:"淘汰赛对阵图",podium:"冠亚季军",boot:"金靴奖",star:"最佳球员"}[kind];
    return save(graphic(kind,state.currentSeason,slots,d,title),button,"学院杯_"+state.currentSeason+"_"+title);
  }
  return {match,daily,draw,finals};
})();
