"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const endpoint = mode === "login" ? "/api/auth/password-login" : "/api/auth/register";
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, name }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Request failed");
      router.replace("/"); router.refresh();
    } catch (err) { setError(err.message || "Something went wrong."); }
    finally { setBusy(false); }
  }

  return <main className="hero" style={{ maxWidth: 520, margin: "64px auto" }}>
    <p className="eyebrow">VERMILION ACCESS</p>
    <h1 className="wordmark" style={{ fontSize: "clamp(42px, 9vw, 76px)" }}>{mode === "login" ? "SIGN IN" : "CREATE ACCOUNT"}</h1>
    <section className="card" style={{ marginTop: 24 }}>
      <form onSubmit={submit}>
        {mode === "register" && <label style={{ display: "block", marginBottom: 8 }}>Name<input required value={name} onChange={e=>setName(e.target.value)} autoComplete="name" style={{ display:"block", width:"100%", marginTop:6 }} /></label>}
        <label style={{ display: "block", marginBottom: 12 }}>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" style={{ display:"block", width:"100%", marginTop:6 }} /></label>
        <label style={{ display: "block", marginBottom: 12 }}>Password<input required type="password" minLength={mode === "register" ? 10 : 1} value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} style={{ display:"block", width:"100%", marginTop:6 }} /></label>
        {mode === "register" && <p className="help">Use at least 10 characters. The first registered account becomes the admin.</p>}
        {error && <p className="msg" role="alert">{error}</p>}
        <button className="btn" disabled={busy} style={{ width:"100%", marginTop:16 }}>{busy ? "PLEASE WAIT..." : mode === "login" ? "SIGN IN" : "CREATE ACCOUNT"}</button>
      </form>
      <p className="help" style={{ marginTop:16 }}>{mode === "login" ? "New to Vermilion?" : "Already have an account?"} <button type="button" className="btn ghost" onClick={()=>{setMode(mode === "login" ? "register" : "login");setError("");}}>{mode === "login" ? "Create account" : "Sign in"}</button></p>
    </section>
  </main>;
}
