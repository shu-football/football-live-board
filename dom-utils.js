const DomUtils = (() => {
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  // Keep large optional tools out of the initial scoreboard request. Share an
  // in-flight download across buttons; a failed request must be retryable.
  const pending = new Map();
  async function loadTool(name) {
    if (window[name]) return window[name];
    if (pending.has(name)) return pending.get(name);
    const src = document.getElementById("tool-" + name)?.dataset.src;
    if (!src) throw new Error("工具地址缺失，请刷新页面。");
    const script = document.createElement("script");
    let timer;
    const ready = new Promise((resolve, reject) => {
      const fail = () => reject(new Error("工具加载失败，请检查网络后重试。"));
      timer = setTimeout(fail, 25000);
      script.onload = () => window[name] ? resolve(window[name]) : fail();
      script.onerror = fail;
      script.src = src;
      document.head.appendChild(script);
    });
    pending.set(name, ready);
    try { return await ready; }
    finally { clearTimeout(timer); pending.delete(name); script.remove(); }
  }

  return { escapeHtml, loadTool };
})();

if (typeof module !== "undefined" && module.exports) module.exports = DomUtils;
