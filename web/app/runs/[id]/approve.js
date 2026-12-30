"use client";
import { useState } from "react";

// Approves only the step shown, by sending its stepId and payloadHash back to the server.
export default function ApproveButton({ runId, pending }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function approve() {
    setBusy(true); setMsg("");
    const res = await fetch(`/api/runs/${runId}/approve`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stepId: pending.stepId, payloadHash: pending.payloadHash }),
    });
    if (res.ok) location.reload();
    else { setMsg((await res.json()).error); setBusy(false); }
  }

  async function rerun() {
    setBusy(true);
    const res = await fetch(`/api/runs/${runId}/rerun`, { method: "POST" });
    const data = await res.json();
    location.href = `/runs/${data.id}`;
  }

  return (
    <div className="row">
      {pending && <button className="btn" onClick={approve} disabled={busy}>Approve this step</button>}
      <button className="btn ghost" onClick={rerun} disabled={busy}>Rerun with same inputs</button>
      {msg && <p className="msg">{msg}</p>}
    </div>
  );
}
