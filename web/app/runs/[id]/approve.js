"use client";
import { useState } from "react";

export default function ApproveButton({ runId }) {
  const [busy, setBusy] = useState(false);
  async function approve() {
    setBusy(true);
    await fetch(`/api/runs/${runId}/approve`, { method: "POST" });
    location.reload();
  }
  async function rerun() {
    setBusy(true);
    const res = await fetch(`/api/runs/${runId}/rerun`, { method: "POST" });
    const data = await res.json();
    location.href = `/runs/${data.id}`;
  }
  return (
    <div className="row">
      <button className="btn" onClick={approve} disabled={busy}>Approve pending action</button>
      <button className="btn ghost" onClick={rerun} disabled={busy}>Rerun with same inputs</button>
    </div>
  );
}
