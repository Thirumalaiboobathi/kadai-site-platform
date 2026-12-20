"use client";
import { useState } from "react";
import { backend } from "../../lib/backendClient";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    const { error } = await backend().auth.signIn.email({ email, password });
    if (error) {
      setBusy(false);
      setMsg(error.status === 0 ? "Can't reach the server. Try again." : "Wrong email or password.");
      return;
    }
    window.location.href = "/dashboard";
  }

  return (
    <main className="narrow">
      <h1>Kadai Site</h1>
      <p className="muted">Sign in to change your shop website. <span lang="ta">உங்கள் கடை இணையதளத்தை மாற்ற உள்நுழையுங்கள்.</span></p>
      <form onSubmit={submit} className="stack">
        <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
        <label>Password<input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
        <button disabled={busy}>{busy ? "Signing in..." : "Sign in"}</button>
        {msg && <p className="err" role="alert">{msg}</p>}
      </form>
      <p className="muted small"><a href="/how-it-works">How it works <span lang="ta">· இது எப்படி வேலை செய்கிறது</span></a></p>
    </main>
  );
}
