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

  return { escapeHtml };
})();

if (typeof module !== "undefined" && module.exports) module.exports = DomUtils;
