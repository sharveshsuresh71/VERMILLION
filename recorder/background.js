// Keeps recording state and the captured steps across page loads.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    const { on = false, steps = [] } = await chrome.storage.local.get(["on", "steps"]);
    if (msg.type === "get-state") return reply({ on });
    if (msg.type === "step" && on) {
      steps.push(msg.step);
      await chrome.storage.local.set({ steps });
      return reply({ ok: true });
    }
    if (msg.type === "set-state") {
      await chrome.storage.local.set({ on: msg.on, ...(msg.clear ? { steps: [] } : {}) });
      const tabs = await chrome.tabs.query({});
      for (const t of tabs) chrome.tabs.sendMessage(t.id, { type: "rec-state", on: msg.on }).catch(() => {});
      return reply({ ok: true });
    }
    reply({});
  })();
  return true;   // keep the channel open for the async reply
});
