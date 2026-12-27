// Read the implicit recovery fragment before initializing the normal login client.
// The invite flow owns #invite; a magic link is not a password recovery request.
const AccountRecovery = (() => {
  function readLink(href) {
    const url = new URL(href);
    const values = new URLSearchParams(url.hash.slice(1));
    const keys = ["access_token","refresh_token","error_code","error","error_description","token_hash","code","type","expires_in","expires_at","token_type"];
    if (!keys.some(k => values.has(k) || url.searchParams.has(k))) return null;
    const type = values.get("type");
    const valid = type === "recovery" && !values.has("error") && !values.has("error_code") &&
      ["access_token","refresh_token","type"].every(k => values.getAll(k).length === 1 && !!values.get(k));
    url.hash = "";
    for (const key of keys) url.searchParams.delete(key);
    return {
      clean: url.pathname + url.search,
      session: valid ? {access_token:values.get("access_token"), refresh_token:values.get("refresh_token")} : null
    };
  }

  function validate(first, second) {
    if (first.length < 8 || !first.trim()) return "请设置至少 8 位的新密码，不能全为空格。";
    return first !== second ? "两次输入的密码不一致，请重新确认。" : "";
  }

  if (typeof document === "undefined") return {readLink, validate};
  let link = readLink(location.href);
  if (link) {
    try { history.replaceState(history.state, "", link.clean); }
    catch { location.replace(link.clean); link = null; }
  }

  function bind(createAuth) {
    const el = id => document.getElementById(id);
    const dialog = el("recoveryDialog"), title = el("recoveryTitle"), intro = el("recoveryIntro");
    const request = el("requestRecovery"), reset = el("setRecovery"), status = el("recoveryStatus");
    const close = el("closeRecovery"), retry = el("retryRecovery"), send = request.querySelector("button");
    const save = reset.querySelector("button");
    const supported = location.protocol === "https:" ||
      (["localhost","127.0.0.1","[::1]"].includes(location.hostname) && !new URLSearchParams(location.search).has("demo"));
    let sessionAuth, generation = 0, cooldown = 0, timer;
    function clear() {
      ++generation;
      sessionAuth = null;
      clearInterval(timer);
      request.reset();
      reset.reset();
      request.hidden = reset.hidden = retry.hidden = true;
      close.disabled = save.disabled = send.disabled = false;
      status.textContent = intro.textContent = "";
    }
    dialog.oncancel = e => { if (close.disabled) e.preventDefault(); };
    dialog.onclose = clear;
    close.onclick = () => dialog.close();
    function invalid() {
      title.textContent = "链接不可用";
      intro.textContent = "链接可能已过期、已使用或不完整。请从最新的密码重设邮件中打开链接。";
      retry.hidden = !supported;
    }
    function remaining() {
      const seconds = Math.max(0, Math.ceil((cooldown - Date.now()) / 1000));
      send.disabled = seconds > 0;
      send.textContent = seconds ? seconds + " 秒后可重发" : "发送重设链接";
      if (!seconds) clearInterval(timer);
    }
    function start() {
      clear();
      title.textContent = "找回密码";
      intro.textContent = "填写已有账号的邮箱。请由账号本人打开邮件中的链接，不要转发。";
      request.hidden = false;
      el("recoveryEmail").value = el("adminEmail").value.trim();
      remaining();
      if (send.disabled) timer = setInterval(remaining, 1000);
      if (!dialog.open) dialog.showModal();
      el("recoveryEmail").focus();
    }
    el("forgotPassword").hidden = !supported;
    el("forgotPassword").onclick = retry.onclick = start;
    request.onsubmit = async e => {
      e.preventDefault();
      if (!supported || send.disabled || request.hidden || !request.reportValidity()) return;
      const id = generation;
      send.disabled = true;
      status.textContent = "正在提交…";
      try {
        const { error } = await createAuth().resetPasswordForEmail(el("recoveryEmail").value.trim(), {
          redirectTo: location.origin + location.pathname
        });
        if (id !== generation) return;
        if (error && (error.status === 429 || error.status >= 500)) throw error;
        status.textContent = "如果账号存在且允许投递，请查收重设邮件（包括垃圾箱）。收不到请联系协会核对发信设置。";
      } catch {
        if (id !== generation) return;
        status.textContent = "邮件服务暂不可用或请求过于频繁，请稍后重试，或联系协会。";
      }
      cooldown = Date.now() + 60000;
      remaining();
      timer = setInterval(remaining, 1000);
    };
    reset.onsubmit = async e => {
      e.preventDefault();
      if (save.disabled || !sessionAuth || reset.hidden) return;
      const password = el("recoveryPassword").value;
      status.textContent = validate(password, el("recoveryRepeat").value);
      if (status.textContent) return;
      save.disabled = close.disabled = true;
      status.textContent = "正在保存…";
      try {
        const { data, error } = await sessionAuth.updateUser({password});
        if (error || !data?.user) throw error;
        clear();
        title.textContent = "密码已更新";
        intro.textContent = "请关闭此窗口，使用新密码登录。原有赛事权限不变。";
        close.focus();
      } catch {
        status.textContent = "未能确认修改。请检查网络、使用不同的新密码，或重新申请链接。";
        retry.hidden = false;
      } finally { save.disabled = close.disabled = false; }
    };

    async function verify(credentials) {
      const id = generation;
      title.textContent = "重设密码";
      intro.textContent = "正在核验邮件链接…";
      dialog.showModal();
      if (!supported || !credentials) return invalid();
      try {
        const auth = createAuth();
        const result = await auth.setSession(credentials);
        if (generation !== id) return;
        if (result.error || !result.data?.session) return invalid();
        const {data,error} = await auth.getUser();
        if (generation !== id) return;
        if (error || !data?.user?.email || data.user.id !== result.data.session.user?.id) return invalid();
        sessionAuth = auth;
        intro.textContent = "正在为 " + data.user.email.replace(/^(.).*@/, "$1***@") + " 设置新密码。";
        reset.hidden = false;
        el("recoveryPassword").focus();
      } catch { if (generation === id) invalid(); }
    }
    if (link) {
      verify(link.session);
      link = null;
    }
  }
  return {bind};
})();

if (typeof module !== "undefined" && module.exports) module.exports = AccountRecovery;
