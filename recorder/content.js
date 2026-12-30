// Captures clicks, submits and typed values while recording is on.
// Password fields are never recorded: they become {{placeholders}} that the operator fills per run.
(() => {
  if (window.__vermilionRecording) return;
  window.__vermilionRecording = true;

  const send = (step) => chrome.runtime.sendMessage({ type: "step", step }).catch(() => {});
  let on = false;
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "rec-state") {
      on = msg.on;
      if (on) send({ action: "open", target: location.href, value: null });
    }
  });
  chrome.runtime.sendMessage({ type: "get-state" }).then(r => { on = !!r?.on; }).catch(() => {});

  function selectorFor(el) {
    if (el.id && /^[A-Za-z][\w-]*$/.test(el.id)) return `#${el.id}`;
    if (el.name) return `[name="${CSS.escape(el.name)}"]`;
    const parts = [];
    let n = el;
    while (n && n.nodeType === 1 && n !== document.body && parts.length < 6) {
      let part = n.tagName.toLowerCase();
      const same = [...n.parentNode.children].filter(c => c.tagName === n.tagName);
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(n) + 1})`;
      parts.unshift(part);
      n = n.parentNode;
    }
    return parts.join(" > ");
  }

  const isSubmit = (el) =>
    (el.tagName === "BUTTON" && (el.type === "submit" || !el.getAttribute("type"))) ||
    (el.tagName === "INPUT" && el.type === "submit");

  document.addEventListener("click", (e) => {
    if (!on) return;
    const el = e.target.closest("button, a, input, [role=button]");
    if (!el) return;
    send({ action: isSubmit(el) ? "submit" : "click", target: selectorFor(el), value: null });
  }, true);

  document.addEventListener("change", (e) => {
    if (!on) return;
    const el = e.target;
    if (!["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
    if (el.type === "checkbox" || el.type === "radio" || el.type === "file") return;
    if (el.type === "password") {
      const name = (el.name || el.id || "password").replace(/\W/g, "_");
      send({ action: "fill", target: selectorFor(el), value: `{{${name}}}` });
      return;
    }
    send({ action: el.tagName === "SELECT" ? "select" : "fill", target: selectorFor(el), value: el.value ?? "" });
  }, true);
})();
