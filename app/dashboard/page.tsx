"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { backend } from "../../lib/backendClient";
import { stripThinking } from "../../lib/thinking";

type Change = { id: string; request_text: string; status: string; summary: string | null; preview_url: string | null; pr_url: string | null; error: string | null; created_at: string };
type Hist = { id: string; kind: string; summary: string; created_at: string };

const LABEL: Record<string, string> = {
  processing: "Working on it...", building: "Building your preview...", preview_ready: "Preview ready",
  approved: "Live", undone: "Undone", rejected: "Nothing changed", failed: "Something went wrong",
};
const OPEN = ["processing", "building", "preview_ready"];

export default function Dashboard() {
  const [ready, setReady] = useState(false);
  const [shop, setShop] = useState<{ name: string } | null>(null);
  const [changes, setChanges] = useState<Change[]>([]);
  const [history, setHistory] = useState<Hist[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const b = backend();
    const [c, h] = await Promise.all([
      b.from("change_requests").select("*").order("created_at", { ascending: true }).limit(50),
      b.from("change_history").select("id,kind,summary,created_at").order("created_at", { ascending: false }).limit(20),
    ]);
    setChanges((c.data as Change[]) ?? []);
    setHistory((h.data as Hist[]) ?? []);
  }, []);

  useEffect(() => {
    (async () => {
      const { data } = await backend().auth.getSession();
      if (!data.session) { window.location.href = "/login"; return; }
      const s = await backend().from("shops").select("name").maybeSingle();
      setShop(s.data as { name: string } | null);
      await load();
      setReady(true);
    })();
  }, [load]);

  // poll the open change request until its preview is ready
  const open = changes.find((c) => OPEN.includes(c.status));
  useEffect(() => {
    if (!open || open.status === "processing" && busy) return;
    if (open.status !== "building") return;
    const t = setInterval(async () => { await fetch(`/api/change/${open.id}`); await load(); }, 4000);
    return () => clearInterval(t);
  }, [open?.id, open?.status, busy, load]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [changes.length, open?.status]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const request = text.trim();
    if (!request) return;
    setBusy(true); setNote("");
    try {
      const res = await fetch("/api/change", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request }) });
      const j = await res.json();
      if (!res.ok) setNote(j.error ?? "Something went wrong."); else setText("");
    } catch { setNote("Can't reach the server. Try again."); }
    setBusy(false);
    await load();
  }

  async function act(id: string, what: "approve" | "undo") {
    const res = await fetch(`/api/change/${id}/${what}`, { method: "POST" });
    const j = await res.json().catch(() => ({}));
    setNote(j.message ?? j.error ?? "Done.");
  }

  async function signOut() { await backend().auth.signOut(); window.location.href = "/login"; }

  if (!ready) return <main><p className="muted">Loading...</p></main>;

  return (
    <main>
      <header className="bar">
        <div><h1>{shop?.name ?? "Your shop"}</h1><span className="muted">Tell me what to change on your website. தமிழ் / Tanglish / English</span></div>
        <button className="secondary" onClick={signOut}>Sign out</button>
      </header>

      <div className="chat">
        {changes.length === 0 && <p className="muted">Example: "pongal offer banner podu, silk 20% off till 17th"</p>}
        {changes.map((c) => (
          <div key={c.id} className="stack">
            <div className="bubble me">{c.request_text}</div>
            <div className="bubble bot">
              <span className={`pill ${c.status}`}>{LABEL[c.status] ?? c.status}</span>
              {c.summary && <div>{stripThinking(c.summary)}</div>}
              {c.error && <div className="err">{c.error}</div>}
              {c.status === "preview_ready" && c.preview_url && (
                <>
                  <div><a href={c.preview_url} target="_blank" rel="noreferrer">Open preview of your site</a></div>
                  <div className="actions">
                    <button onClick={() => act(c.id, "approve")}>Approve</button>
                    <button className="secondary" onClick={() => act(c.id, "undo")}>Undo</button>
                  </div>
                  <div className="muted" style={{ fontSize: ".8rem", marginTop: 6 }}>Approve and Undo are not switched on yet in this version.</div>
                </>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="bubble bot"><span className="pill processing">Working on it...</span> This takes up to 20 seconds.</div>}
        <div ref={bottom} />
      </div>

      {note && <p className="err">{note}</p>}

      <section className="history">
        <h2>What changed</h2>
        {history.length === 0 ? <p className="muted">Nothing yet.</p> : (
          <ul>{history.map((h) => <li key={h.id}>{h.summary} <time>{new Date(h.created_at).toLocaleString("en-IN")}</time></li>)}</ul>
        )}
      </section>

      <div className="composer">
        <form onSubmit={send}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="உங்கள் கோரிக்கை / your request" disabled={busy} maxLength={500} />
          <button disabled={busy || !text.trim()}>Send</button>
        </form>
      </div>
    </main>
  );
}
