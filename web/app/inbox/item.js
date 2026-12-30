"use client";
import { useState } from "react";

export default function InboxItem({ runId, status, pending, canAct }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(path, body) {
    setBusy(true); setMsg("");
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) location.reload();
    else { setMsg((await res.json()).error); setBusy(false); }
  }

  const details = pending && (
    <p>
      <code>{pending.stepId}</code>: {pending.action} on <code>{pending.target}</code>
      {pending.value != null && <> with <code>{String(pending.value)}</code></>}
      {pending.reason && <><br /><span className="help">{pending.reason}</span></>}
    </p>
  );

  if (status === "awaiting_approval") {
    return (
      <>
        {details}
        {canAct
          ? <button className="btn" disabled={busy} onClick={() => call(`/api/runs/${runId}/approve`, { stepId: pending.stepId, payloadHash: pending.payloadHash })}>Approve this step</button>
          : <p className="help">Only an approver can approve this.</p>}
        {msg && <p className="msg">{msg}</p>}
      </>
    );
  }
  return (
    <>
      {details}
      <p className="help">The outcome of this step is unknown. Check the target system first, then choose.</p>
      {canAct && (
        <div className="row">
          <button className="btn" disabled={busy} onClick={() => call(`/api/runs/${runId}/resolve`, { decision: "sent" })}>It was sent: mark done</button>
          <button className="btn ghost" disabled={busy} onClick={() => call(`/api/runs/${runId}/resolve`, { decision: "not_sent" })}>Not sent: allow retry</button>
        </div>
      )}
      {msg && <p className="msg">{msg}</p>}
    </>
  );
}
