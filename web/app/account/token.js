"use client";
import { useState } from "react";
export default function TokenForm() {
  const [token, setToken] = useState("");
  const [err, setErr] = useState("");
  async function create() {
    setErr("");
    const res = await fetch("/api/tokens", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "recorder" }) });
    const data = await res.json();
    if (res.ok) setToken(data.token); else setErr(data.error);
  }
  return (
    <>
      <button className="btn" onClick={create}>Create token</button>
      {token && <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{token}</pre>}
      {err && <p className="msg">{err}</p>}
    </>
  );
}
