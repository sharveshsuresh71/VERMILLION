const $ = (id) => document.getElementById(id);

async function refresh() {
  const { on = false, steps = [], server = "", token = "", title = "" } = await chrome.storage.local.get(["on", "steps", "server", "token", "title"]);
  $("toggle").textContent = on ? "Stop recording" : "Start recording";
  $("server").value = server; $("token").value = token; $("title").value = title;
  $("steps").innerHTML = steps.map(s => `<li>${s.action} ${s.target}${s.value != null ? ` = ${s.value}` : ""}</li>`).join("");
  return { on, steps };
}

$("toggle").onclick = async () => {
  const { on } = await refresh();
  await chrome.runtime.sendMessage({ type: "set-state", on: !on, clear: !on });
  refresh();
};
$("clear").onclick = async () => { await chrome.storage.local.set({ steps: [] }); refresh(); };

$("save").onclick = async () => {
  const server = $("server").value.trim().replace(/\/$/, "");
  const token = $("token").value.trim();
  const title = $("title").value.trim();
  await chrome.storage.local.set({ server, token, title });
  const { steps = [] } = await chrome.storage.local.get("steps");
  if (!server || !token || !title || steps.length === 0) { $("msg").textContent = "Need a title, URL, token and at least one step."; return; }
  const res = await fetch(`${server}/api/recordings`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ title, steps }),
  });
  const data = await res.json().catch(() => ({}));
  $("msg").textContent = res.ok ? `Saved. Recording id: ${data.id}` : `Failed: ${data.error || res.status}`;
  if (res.ok) { await chrome.storage.local.set({ steps: [] }); refresh(); }
};

refresh();
