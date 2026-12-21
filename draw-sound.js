// Original short cues, synthesised in the page. Start only on a user gesture.
const DrawSound=(()=>{
  const $=id=>document.getElementById(id);
  const enabled=$("drawSounds"), volume=$("soundLevel"), mute=$("stageMute");
  const support=window.AudioContext || window.webkitAudioContext;
  const pref="sufa:draw-sound:v1";
  let context,master;
  const voices=new Set();
  try {
    const saved=JSON.parse(localStorage.getItem(pref));
    if (saved && typeof saved.on==="boolean" && Number.isInteger(saved.level) && saved.level>=0 && saved.level<=100) {
      enabled.checked=saved.on;
      volume.value=String(saved.level);
    }
  } catch { /* It's fine to use defaults. */ }
  const audible=()=>!!support && enabled.checked && Number(volume.value)>0;
  function refresh(persist=true) {
    if(!support) enabled.checked=false;
    enabled.disabled=volume.disabled=mute.disabled=!support;
    $("trySound").disabled=!support;
    mute.textContent=!support?"无音频":audible()?"静音":"开声音";
    mute.setAttribute("aria-pressed",String(!audible()));
    $("volumeLabel").textContent=volume.value+"%";
    if(master) master.gain.setTargetAtTime(audible()?Number(volume.value)/100:0,context.currentTime,.009);
    if(!audible()) stop();
    if(persist) try {localStorage.setItem(pref,JSON.stringify({on:enabled.checked,level:Number(volume.value)}));} catch {}
  }
  function stop() {
    for (const v of voices) { try {v.stop();}catch{} }
    voices.clear();
  }
  function prepare() {
    if (!audible()) return false;
    try {
      if(!context) {
        context=new support();
        master=context.createGain();
        master.gain.value=Number(volume.value)/100;
        master.connect(context.destination);
      }
      if(context.state==="suspended") context.resume().catch(disable);
      return true;
    } catch { disable();return false; }
  }
  function disable(){
    enabled.checked=false;
    refresh(false);
    $("soundFeedback").textContent="声音暂不可用，仍可正常抽签。";
  }
  function tone(time,freq,to,len,peak,wave) {
    const osc=context.createOscillator(), env=context.createGain();
    const at=context.currentTime+time;
    osc.type=wave;
    osc.frequency.setValueAtTime(freq,at);
    osc.frequency.exponentialRampToValueAtTime(to,at+len*.74);
    env.gain.setValueAtTime(.0001,at);
    env.gain.exponentialRampToValueAtTime(peak,at+.008);
    env.gain.exponentialRampToValueAtTime(.0001,at+len);
    osc.connect(env);env.connect(master);
    voices.add(osc);
    osc.onended=()=>{voices.delete(osc);osc.disconnect();env.disconnect();};
    osc.start(at);osc.stop(at+len+.02);
  }
  function cue(kind,delay=0) {
    if (!prepare()) return;
    try {
      if(kind==="spin") {
        [0,.26,.49,.68,.84,.96,1.04].forEach((d,i)=>{
          tone(delay+d,175+i*21,65+i*4,.24,.31,"sine");
          tone(delay+d,740+i*65,270,.065,.055,"triangle");
        });
        tone(delay+.67,148,760,.53,.06,"sine");
      } else {
        const notes=kind==="final"?[392,493.88,587.33,783.99,987.77,1174.66,1567.98]:[523.25,783.99,1046.5];
        tone(delay,157,76,.32,.29,"sine");
        notes.forEach((f,i)=>{
          tone(delay+i*.085,f,f,.59,.17,"sine");
          tone(delay+i*.085,f*2,f*2,.28,.037,"triangle");
        });
      }
    } catch {disable();}
  }
  enabled.onchange=()=>refresh();
  volume.oninput=()=>{enabled.checked=true;refresh();};
  mute.onclick=()=>{
    enabled.checked=!audible();
    if(enabled.checked && !Number(volume.value)) volume.value="35";
    refresh();
    if(audible()) cue("open");
  };
  $("trySound").onclick=()=>{
    stop();enabled.checked=true;
    if(!Number(volume.value)) volume.value="35";
    refresh();cue("spin");cue("open",1.18);
  };
  refresh(false);
  return {prepare,cue,stop};
})();
