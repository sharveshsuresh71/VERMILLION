"use client";
import { useState } from "react";

export default function TeamAdmin({ teams }) {
  const [name, setName] = useState("");
  const [teamId, setTeamId] = useState(teams[0]?.id || "");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  async function post(path, body) {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    setMsg(res.ok ? "Saved. Reload to see changes." : data.error);
  }
  return (
    <section className="card" style={{ marginTop: 16 }}>
      <h2>New team</h2>
      <div className="row"><input placeholder="Team name" value={name} onChange={e => setName(e.target.value)} />
        <button className="btn" onClick={() => post("/api/teams", { name })}>Create</button></div>
      <h2 style={{ marginTop: 16 }}>Add a member</h2>
      <div className="row">
        <select value={teamId} onChange={e => setTeamId(e.target.value)}>
          {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <input placeholder="person@example.com" value={email} onChange={e => setEmail(e.target.value)} />
        <button className="btn" onClick={() => post(`/api/teams/${teamId}/members`, { email })}>Add</button>
      </div>
      <p className="help">The person must have signed in once. Only people on ALLOWED_EMAILS can sign in.</p>
      {msg && <p className="msg">{msg}</p>}
    </section>
  );
}
