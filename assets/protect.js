/* Copy protection for the portfolio.
   Deterrence only: view-source is always possible. */
(() => {
  "use strict";

  const inField = (target) =>
    target instanceof Element && Boolean(target.closest("input, textarea, select"));

  const block = (event) => {
    if (window.__allowCopy || inField(event.target)) return;
    event.preventDefault();
    return false;
  };

  ["copy", "cut", "contextmenu", "dragstart", "selectstart"].forEach((type) => {
    document.addEventListener(type, block, { capture: true, passive: false });
  });

  document.addEventListener(
    "keydown",
    (event) => {
      if (inField(event.target)) return;
      const key = (event.key || "").toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const plain = ["c", "x", "a", "u", "s", "p"];
      const shifted = ["i", "j", "c"];
      if (plain.includes(key) || (event.shiftKey && shifted.includes(key))) {
        event.preventDefault();
      }
    },
    { capture: true }
  );
})();
