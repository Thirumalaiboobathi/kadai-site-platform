"use client";
import { useState } from "react";
import { backend } from "../../lib/backendClient";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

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

  // The server signs in as the shared demo account; the password never reaches the browser.
  async function tryDemo() {
    setDemoBusy(true); setMsg("");
    try {
      const res = await fetch("/api/demo-login", { method: "POST" });
      if (res.ok) { window.location.href = "/dashboard"; return; }
      setMsg("The live demo is not available right now. Please try again in a minute. / டெமோ இப்போது கிடைக்கவில்லை. ஒரு நிமிடம் கழித்து முயற்சிக்கவும்.");
    } catch { setMsg("Can't reach the server. Try again. / சேவையகத்தை அடைய முடியவில்லை. மீண்டும் முயற்சிக்கவும்."); }
    setDemoBusy(false);
  }

  return (
    <main className="narrow">
      <h1>Kadai Site</h1>
      <p className="muted">Sign in to change your shop website. <span lang="ta">உங்கள் கடை இணையதளத்தை மாற்ற உள்நுழையுங்கள்.</span></p>
      <section className="demo-cta" aria-labelledby="demo-h">
        <button type="button" className="demo-btn" onClick={tryDemo} disabled={demoBusy || busy} id="demo-h">
          {demoBusy ? "Opening the demo..." : <>Try the live demo <span lang="ta">· நேரடி டெமோவை முயற்சிக்கவும்</span></>}
        </button>
        <p className="muted small">No account needed. A shared demo shop. <span lang="ta">கணக்கு தேவையில்லை. பகிரப்பட்ட டெமோ கடை.</span></p>
      </section>
      <p className="muted small or">Or sign in with your own account <span lang="ta">· அல்லது உங்கள் கணக்கில் உள்நுழையுங்கள்</span></p>
      <form onSubmit={submit} className="stack">
        <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
        <label>Password<input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
        <button disabled={busy || demoBusy}>{busy ? "Signing in..." : "Sign in"}</button>
        {msg && <p className="err" role="alert">{msg}</p>}
      </form>
      <p className="muted small"><a href="/how-it-works">How it works <span lang="ta">· இது எப்படி வேலை செய்கிறது</span></a></p>
    </main>
  );
}
