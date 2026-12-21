// One-use links are held in this tab's memory, never in the board, a backup, or browser storage.
const StaffInvites = (() => {
  const titles = { admin:"赛事管理员", media_editor:"媒体编辑" };
  const labels = { open:"待认领", pending:"待审批", approved:"已通过", rejected:"已拒绝", revoked:"已撤销", expired:"已过期" };
  function readLink(href) {
    const url=new URL(href);
    if(!url.hash.startsWith("#invite=")) return null;
    const token=url.hash.slice(8);
    url.hash="";
    return {token:/^[a-f0-9]{64}$/.test(token)?token:"",clean:url.href};
  }
  function issue(href) {
    const url=new URL(href);
    if(url.protocol!=="https:" && !(url.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(url.hostname)))
      throw Error("HTTPS_ONLY");
    const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");
    url.search="";
    url.hash="invite="+token;
    return {token,url:url.href};
  }
  function when(date) {
    return new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",month:"numeric",day:"numeric",
      hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(date));
  }
  const hints={
    OWNER_REQUIRED:"请用超级管理员账号登录。",
    LOGIN_REQUIRED:"请先完成邮箱验证，再登录。",
    LINK_CLOSED:"邀请已失效或已被认领，请联系邀请人。",
    INVALID_NAME:"请填写 1–32 个字符的姓名。",
    STAFF_EXISTS:"此账号已有管理员记录，请在管理员名单中核实状态。",
    ALREADY_PENDING:"已有待审批申请，请先查看申请进度。",
    CHECK_FAILED:"核对码已变化，请刷新申请列表。",
    ACCOUNT_UNAVAILABLE:"对方账号无法核实，未授权。",
    HTTPS_ONLY:"请在正式 HTTPS 网站生成邀请。",
    MIGRATION:"当前站点未启用邀请功能。原有账号仍可登录。",
    TIMEOUT:"请求超时，请刷新状态后再确认，避免重复操作。"
  };
  function reason(error) {
    if(["PGRST202","42883"].includes(error?.code)) return hints.MIGRATION;
    return Object.hasOwn(hints,error?.message)?hints[error.message]:"暂时无法确认结果，请检查网络并刷新状态。";
  }
  if(typeof module!=="undefined" && module.exports) return {readLink,issue,reason};
  const $=id=>document.getElementById(id);
  const esc=DomUtils.escapeHtml;
  const viewer=$("staffApplicant"), panel=$("staffInvites");
  const allowSignup=document.querySelector('meta[name="sufa-invite-signup"]')?.content==="verified";
  let link=readLink(location.href);
  if(link) history.replaceState(history.state,"",link.clean);
  let bound=false, version=0, identity, generated=null, pending=[];
  const locked=()=>state.seasonLoading || state.cloudSaving;
  const owner=()=>state.mode==="cloud" && state.canManageAdmins && state.adminRole==="owner";

  async function rpc(op,params={}) {
    const request = op==="preview" ? state.supabase.rpc("sufa_invite_info",params) :
      state.supabase.rpc("sufa_staff",{p_op:op,...params});
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),14000);
    try {
      const {data,error}=await request.abortSignal(controller.signal);
      if(controller.signal.aborted) throw Error("TIMEOUT");
      if(error || !data) throw error || Error("EMPTY");
      return data;
    } finally {clearTimeout(timer);}
  }
  const retry='<button type="button" class="secondary" data-staff="progress">刷新状态</button>';
  function say(id,text,bad=false) {
    const el=$(id);
    if(el){el.textContent=text;el.classList.toggle("staff-error",bad);}
  }
  function applicant(html) {
    viewer.hidden=false;
    viewer.innerHTML=html+'<p id="joinStatus" role="status"></p>';
  }
  // Only an explicit click after an invited signup can request another email.
  // Keep the intended address in this form's closure, never in the invite URL.
  function verification(item,email) {
    showAccount(item,false);
    const form=$("inviteAuth"),field=form.elements.email,stamp=version;
    field.value=email;
    const button=document.createElement("button");
    button.type="button";
    button.id="resendInvite";
    button.className="staff-text";
    form.after(button);
    say("joinStatus","请查收验证邮件（含垃圾箱），验证后回来登录。若本页已关闭，请重开原邀请链接。已有账号可直接登录。");
    let next=Date.now()+60000, busy=false;
    const active=()=>stamp===version && button.isConnected && link && !state.accountEmail;
    function tick() {
      if(!active()) return;
      const seconds=Math.ceil((next-Date.now())/1000);
      button.hidden=field.value.trim()!==email;
      button.disabled=busy||seconds>0;
      button.textContent=busy?"正在请求…":seconds>0?"重新发送验证邮件（"+seconds+" 秒）":"重新发送验证邮件";
      if(seconds>0) setTimeout(tick,1000);
    }
    field.addEventListener("input",()=>{button.hidden=field.value.trim()!==email;});
    button.onclick=async()=>{
      if(!active()||!allowSignup||locked()||form.dataset.busy||busy||Date.now()<next||field.value.trim()!==email) return;
      if(!(Date.parse(item.expires_at)>Date.now())) return say("joinStatus","邀请已过期，请索取新的邀请链接。",true);
      busy=true;
      button.disabled=true;
      button.textContent="正在请求…";
      try {
        const {error}=await state.supabase.auth.resend({type:"signup",email,options:{emailRedirectTo:location.origin+"/"}});
        if(error) throw error;
        if(active()) say("joinStatus","已请求重新发送。请检查收件箱和垃圾箱，验证后回来登录。");
      } catch {
        if(active()) say("joinStatus","未能确认发送，请稍后重试或请邀请人检查发信设置。",true);
      } finally {
        busy=false;
        next=Date.now()+60000;
        tick();
      }
    };
    tick();
  }
  function showAccount(item,register=false) {
    applicant('<h3>加入赛事团队</h3><p>受邀角色：<strong>'+titles[item.role]+'</strong>　'+when(item.expires_at)+' 前有效</p>'+
      '<form id="inviteAuth" class="staff-form">'+
      '<label>个人邮箱<input name="email" type="email" autocomplete="username" placeholder="使用自己的邮箱" required></label>'+
      '<label>'+(register?"设置密码":"密码")+'<input type="password" name="password" autocomplete="'+(register?"new-password":"current-password")+
        '" required '+(register?'minlength="8" placeholder="至少 8 位"':'placeholder="输入登录密码"')+'></label>'+
      '<button type="submit">'+(register?"注册账号":"登录并继续")+'</button></form>'+
      (allowSignup?'<button type="button" id="switchAuth" class="staff-text">'+(register?"已有账号？直接登录":"没有账号？自行注册")+'</button>':
        '<p class="hint">目前仅支持已验证的赛事账号。还没有账号？请联系邀请人，暂时无需等待邮件。</p>')+
      '<p class="hint">登录后还需填写姓名，由超级管理员审核。请勿将密码发给他人。</p>');
    const toggle=$("switchAuth");
    if(toggle) toggle.onclick=()=>{
      const email=$("inviteAuth").elements.email.value;
      showAccount(item,!register);
      $("inviteAuth").elements.email.value=email;
    };
    $("inviteAuth").onsubmit=async e=>{
      e.preventDefault();
      const form=e.currentTarget, stamp=version;
      if(locked() || form.dataset.busy) return;
      if(register && !(Date.parse(item.expires_at)>Date.now())) return say("joinStatus","邀请已过期，请索取新的邀请链接。",true);
      form.dataset.busy="yes";
      const credentials={email:form.elements.email.value.trim(),password:form.elements.password.value};
      form.querySelector("button").disabled=true;
      if(toggle) toggle.disabled=true;
      say("joinStatus",register?"正在注册…":"正在登录…");
      try {
        const api=state.supabase.auth;
        const {data,error}=register?
          await api.signUp({...credentials,options:{emailRedirectTo:location.origin+"/"}}):
          await api.signInWithPassword(credentials);
        if(stamp!==version) return;
        if(error) {
          const msg=register?(error.code==="weak_password"?"密码不符合要求，请换用更长的密码。":
            "注册未完成，请检查邮箱、密码或稍后重试。若无法收信，请联系邀请人核实发信设置。"):
            "登录未完成，请确认邮箱、密码及邮箱验证状态。";
          say("joinStatus",msg,true);
          return;
        }
        if(!data?.session) {
          if(register && allowSignup) verification(item,credentials.email);
          else say("joinStatus","未完成登录，请验证邮箱后再试。",true);
          return;
        }
        await refreshAuth();
      } catch { if(stamp===version) say("joinStatus","暂时无法登录，请稍后重试。",true); }
      finally {
        delete form.dataset.busy;
        form.elements.password.value="";
        if(form.isConnected) form.querySelector("button").disabled=false;
        if(toggle?.isConnected) toggle.disabled=false;
      }
    };
  }
  function submitted(item) {
    applicant('<h3>等待超级管理员审核</h3><p>'+esc(item.name)+' · '+titles[item.role]+'</p>'+
      '<p>请把核对码私发给邀请人，审核通过前只能浏览。</p><div class="staff-line">'+
      '<strong class="check-code">'+esc(item.code)+'</strong>'+retry+'</div>'+
      '<p class="hint">'+when(item.expires_at)+' 前需完成审核，过期后请索取新邀请。</p>');
  }

  function showClaim(item) {
    applicant('<h3>申请加入赛事团队</h3><p>受邀角色：<strong>'+titles[item.role]+'</strong>　'+when(item.expires_at)+' 前有效</p>'+
      '<p>请核对登录邮箱：'+esc(state.accountEmail)+'</p><form id="claimInvitation" class="staff-form">'+
      '<label>姓名<input name="applicant" autocomplete="name" maxlength="32" required placeholder="填写本人姓名"></label>'+
      '<button type="submit">提交申请</button></form><p class="hint">提交后该邀请将绑定当前账号。请将核对码私发给邀请人。</p>');
    $("claimInvitation").onsubmit=async e=>{
      e.preventDefault();
      const form=e.currentTarget,button=form.querySelector("button"),stamp=version;
      if(locked() || button.disabled || !link?.token || !state.accountEmail) return;
      const name=form.elements.applicant.value.trim();
      if(!name) return say("joinStatus",hints.INVALID_NAME,true);
      button.disabled=true;
      try {
        const row=await rpc("claim",{p_name:name,p_token:link.token});
        if(stamp!==version) return;
        if(row.status!=="pending") throw Error("INVALID");
        link=null;
        submitted(row);
      } catch(error) {
        if(stamp===version) {
          say("joinStatus",reason(error),true);
          if(!viewer.querySelector('[data-staff="progress"]')) viewer.insertAdjacentHTML("beforeend",retry);
        }
      } finally {button.disabled=false;}
    };
  }
  async function join(stamp) {
    if(state.adminRole){
      if(link) {
        applicant('<h3>当前账号已有管理角色</h3><p>无需再次申请。若邀请发给了其他同学，请退出后由本人登录。</p>');
      }
      return;
    }
    if(state.accountEmail) {
      const mine=await rpc("mine");
      if(stamp!==version) return;
      if(mine.status==="pending") return submitted(mine);
      if(!link) {
        if(mine.status==="none") return;
        const msg=mine.status==="approved"?"申请曾获批，当前无可用权限，请联系超级管理员。":
          "申请"+(labels[mine.status]||"已结束")+"，如需继续请索取新邀请。";
        return applicant('<h3>申请状态</h3><p>'+msg+'</p>'+retry);
      }
    }

    if(!link) return;
    const item=link.token?await rpc("preview",{p_token:link.token}):null;
    if(stamp!==version) return;
    if(item?.status!=="open" || !Object.hasOwn(titles,item.role)) {
      return applicant('<h3>邀请不可用</h3><p>链接已失效、已被认领或不完整。若已申请，请登录查看状态。</p>'+
        '<button class="secondary" type="button" data-staff="exit">返回登录</button>');
    }
    if(state.accountEmail) showClaim(item);
    else showAccount(item);
  }

  function inviteRow(row) {
    const wait=row.status==="pending",open=row.status==="open";
    const time=wait||open?when(row.expires_at)+" 到期":when(row.closed_at||row.expires_at);
    const action=(op,title,style="secondary")=>'<button type="button" class="'+style+'" data-staff="'+op+'" data-row="'+esc(row.id)+'">'+title+'</button>';
    return '<li class="staff-line"><div class="staff-info"><strong>'+
      (row.name?esc(row.name)+" · ":"")+titles[row.role]+'</strong>'+
      '<small>'+time+' · 邀请 '+esc(row.id.slice(0,6).toUpperCase())+'</small></div>'+
      (wait?'<span>核对码 <strong class="check-code">'+esc(row.code)+'</strong></span>':'')+
      '<span class="staff-state">'+labels[row.status]+'</span>'+
      (wait?'<div class="staff-buttons">'+action("approve","核对通过","primary")+action("reject","拒绝","danger")+'</div>':
      open?action("revoke","撤销邀请"):"")+'</li>';
  }

  function renderQueue(rows) {
    pending=rows;
    const current=rows.filter(r=>["open","pending"].includes(r.status));
    const past=rows.filter(r=>!["open","pending"].includes(r.status));
    $("invitationList").innerHTML=(current.length?
      '<ul class="invite-list">'+current.map(inviteRow).join("")+'</ul>':
      '<p class="hint">暂无待处理的邀请。</p>')+
      (past.length?'<details><summary>近七天已处理或过期的邀请（'+past.length+'）</summary>'+
        '<ul class="invite-list">'+past.map(inviteRow).join("")+'</ul></details>':"");
    if(generated&&!current.some(r=>r.id===generated.id && r.status==="open")) {
      generated=null;
      $("inviteReady").replaceChildren();
    }
  }

  function setBusy(busy) {
    panel.setAttribute("aria-busy",String(busy));
    for(const b of panel.querySelectorAll("button,select")) b.disabled=busy;
  }
  async function list(stamp) {
    const rows=await rpc("list");
    if(stamp!==version || !owner()) return;
    if(!Array.isArray(rows)) throw Error("INVALID");
    renderQueue(rows);
    $("makeInvite").hidden=false;
  }
  async function initialize(stamp) {
    panel.hidden=false;
    panel.innerHTML='<div class="staff-line"><h3>邀请管理员</h3>'+
      '<button type="button" class="secondary" data-staff="list">刷新申请</button></div>'+
      '<p class="hint">每条链接限一人，24 小时有效。请通过微信私发，核对姓名和核对码后再批准。</p>'+
      (allowSignup?'':'<p class="hint">新账号注册尚未开放。请先确认对方已有验证过邮箱的赛事账号。</p>')+
      '<form id="makeInvite" class="staff-form" hidden><label>授予角色<select name="inviteRole">'+
      '<option value="media_editor">媒体编辑 · 管理赛事影像</option>'+
      '<option value="admin">赛事管理员 · 管理赛程、比分和名单</option></select></label>'+
      '<button type="submit">生成邀请链接</button></form>'+
      '<div id="inviteReady"></div><p id="inviteNotice" role="status"></p><div id="invitationList"></div>';
    $("makeInvite").onsubmit=e=>{e.preventDefault();act("create");};
    setBusy(true);
    try {await list(stamp);}
    catch(error){if(stamp===version) say("inviteNotice",reason(error),true);}
    finally {if(stamp===version) setBusy(false);}
  }

  async function make() {
    const role=$("makeInvite").elements.inviteRole.value;
    if(!Object.hasOwn(titles,role)) throw Error("INVALID_ROLE");
    const fresh=issue(location.href);
    const row=await rpc("create",{p_token:fresh.token,p_role:role});
    if(row.status!=="open"||row.role!==role||!row.id) throw Error("INVALID");
    return {row,url:fresh.url};
  }
  function showLink() {
    $("inviteReady").innerHTML='<div class="staff-line staff-ready"><div class="staff-info"><strong>'+
      titles[generated.role]+' · 邀请 '+esc(generated.id.slice(0,6).toUpperCase())+'</strong>'+
      '<small>'+when(generated.expires)+' 到期 · 离开页面后无法再次复制</small></div>'+
      '<button type="button" data-staff="copy">复制邀请链接</button></div>';
  }
  async function copy(stamp) {
    if(!generated) return;
    if(Date.now()>=Date.parse(generated.expires)) throw Error("LINK_CLOSED");
    try {
      await navigator.clipboard.writeText(generated.url);
      if(stamp===version) say("inviteNotice","已复制，请单独发给受邀人。");
    } catch {
      if(stamp!==version) return;
      let field=$("copyStaffLink");
      if(!field){
        field=document.createElement("input");
        field.id="copyStaffLink";field.readOnly=true;
        field.setAttribute("aria-label","邀请链接，手动复制");
        $("inviteReady").append(field);
      }
      field.value=generated.url;
      field.select();
      say("inviteNotice","浏览器未允许复制，请长按或使用 Ctrl+C 手动复制。");
    }
  }
  async function act(op,id) {
    if(!owner() || locked() || panel.getAttribute("aria-busy")==="true") return;
    const stamp=version;
    let success="";
    setBusy(true);
    try {
      say("inviteNotice","");
      if(op==="copy") return await copy(stamp);
      if(op==="create") {
        if(generated && !confirm("另建邀请后，旧链接仍然有效但不能再次复制。确认继续？")) return;
        const fresh=await make();
        if(stamp!==version) return;
        generated={id:fresh.row.id, role:fresh.row.role, expires:fresh.row.expires_at, url:fresh.url};
        renderQueue([fresh.row,...pending]);
        showLink();
        say("inviteNotice","链接已生成，尚未授予权限。");
        return;
      }

      if(["approve","reject","revoke"].includes(op)) {
        const row=pending.find(r=>r.id===id);
        if(!row) return;
        const prompt=op==="approve"?"已向本人核对姓名「"+row.name+"」与核对码 "+row.code+"，确认授予"+titles[row.role]+"权限？":
          op==="reject"?"拒绝「"+row.name+"」的申请？原链接将失效。":"撤销这条"+titles[row.role]+"邀请？原链接将失效。";
        if(!confirm(prompt)) return;
        const result=await rpc(op,{p_id:id,...(op==="approve"?{p_code:row.code}:{})});
        if(stamp!==version) return;
        success="邀请"+labels[result.status]+"。";
        renderQueue(pending.map(r=>r.id===id?result:r));
        setBusy(true);
        if(op==="approve") {
          await loadAdminUsers();
          if(stamp!==version) return;
          renderAdminUsers();
          success="已授权，请对方点击「刷新状态」。";
        }
      }
      await list(stamp);
      if(stamp===version) say("inviteNotice",success || "已刷新申请列表。");
    } catch(error) {
      if(stamp===version) say("inviteNotice",success?success+" 列表刷新失败，请重新核对。":reason(error),true);
    } finally {
      if(stamp===version) setBusy(false);
    }
  }

  function sync(force=false) {
    if(!bound) return;
    const cloud=state.mode==="cloud";
    const logged=cloud && !!state.accountEmail;
    const next=[state.mode,state.accountEmail,state.adminRole,owner(),!!state.seasonLoading].join("|");
    $("staffSession").hidden=!logged;
    $("staffIdentity").textContent=logged?(state.adminRole?"":"已登录 · "+state.accountEmail):"";
    $("adminLoginForm").hidden=!cloud || logged || !!link || !!state.seasonLoading;
    if(!force && identity===next) return;
    identity=next;
    const stamp=++version;
    viewer.hidden=panel.hidden=true;
    viewer.replaceChildren();
    panel.replaceChildren();
    pending=[];
    generated=null;
    if(state.seasonLoading) return;
    if(!cloud) {
      if(link) applicant('<h3>暂时无法核实邀请</h3><p>联网后点「重新连接」继续。若已关闭此页，请重新打开原邀请链接。</p>'+
        '<button type="button" class="secondary" data-staff="reconnect">重新连接</button>');
      return;
    }
    if(owner()) initialize(stamp);
    if(link || (logged&&!state.adminRole)) {
      if(link) applicant("<h3>正在核实邀请…</h3>");
      join(stamp).catch(error=>{
        if(stamp===version) applicant('<h3>暂时无法核实申请</h3><p>'+esc(reason(error))+'</p>'+retry+
          (link?' <button type="button" data-staff="exit" class="secondary">返回登录</button>':''));
      });
    }
  }

  function bind() {
    if(bound) return;
    bound=true;
    panel.addEventListener("click",e=>{
      const btn=e.target.closest("button[data-staff]");
      if(btn) act(btn.dataset.staff,btn.dataset.row);
    });
    viewer.addEventListener("click",async e=>{
      const op=e.target.closest("button")?.dataset.staff;
      if(locked()) return;
      if(op==="reconnect") {
        await reconnectBoard();
      } else if(op==="progress") {
        if(state.accountEmail) await refreshAuth();
        else sync(true);
      } else if(op==="exit") {
        link=null;
        sync(true);
      }
    });
    function focusInvitation() {
      $("operations").hidden=false;
      viewer.closest("details").open=true;
      $("adminToggle").setAttribute("aria-expanded","true");
      $("operations").scrollIntoView({block:"start"});
    }
    window.addEventListener("hashchange",()=>{
      const incoming=readLink(location.href);
      if(!incoming) return;
      link=incoming;
      history.replaceState(history.state,"",link.clean);
      sync(true);
      focusInvitation();
    });
    sync();
    if(link) focusInvitation();
  }
  return {bind,sync};
})();
if(typeof module!=="undefined" && module.exports) module.exports=StaffInvites;
