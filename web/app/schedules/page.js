"use client";
import { useEffect, useState } from "react";

export default function Schedules() {
  const [rows, setRows] = useState([]);
  const [recordingId, setRecordingId] = useState("");
  const [cron, setCron] = useState("0 8 * * 1");
  const [msg, setMsg] = useState("");

  useEffect(() => { fetch("/api/schedules").then((r) => r.json()).then(setRows).catch(() => setRows([])); }, []);

  async function add() {
    const res = await fetch("/api/schedules", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ recordingId, cron }) });
    const data = await res.json();
    setMsg(res.ok ? "Schedule saved." : data.error);
    if (res.ok) fetch("/api/schedules").then((r) => r.json()).then(setRows);
  }

  return (
    <main>
      <p className="eyebrow">Autopilot</p>
      <h1 className="wordmark" style={{ fontSize: "clamp(40px, 8vw, 84px)" }}>SCHEDULES</h1>
      <section className="card" style={{ marginTop: 24 }}>
        <h2>New schedule</h2>
        <div className="row"><input placeholder="Recording ID" value={recordingId} onChange={(e) => setRecordingId(e.target.value)} /></div>
        <div className="row">
          <input value={cron} onChange={(e) => setCron(e.target.value)} />
          <button className="btn" onClick={add} disabled={!recordingId}>Add schedule</button>
        </div>
        <p className="help">Cron format: minute hour * * weekday (0 = Sunday). Example: 0 8 * * 1 runs Mondays at 08:00.</p>
        <p className="msg">{msg}</p>
        <ul className="list">
          {rows.map((r) => (<li key={r.id}><span>{r.title}</span><span className="tag ok">{r.cron}</span></li>))}
        </ul>
      </section>
    </main>
  );
}
