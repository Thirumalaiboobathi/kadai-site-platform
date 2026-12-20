"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { backend } from "../../lib/backendClient";
import { stripThinking } from "../../lib/thinking";
import { plainText } from "../../lib/plain";

type Line = { kind: string; en: string; ta: string };
type Change = {
  id: string; request_text: string; status: string; summary: string | null; preview_url: string | null; pr_url: string | null; error: string | null; error_code: string | null;
  diff: Line[] | null; live_at: string | null; merged_at: string | null; undo_warning: string | null; created_at: string;
};
type Hist = { id: string; kind: string; summary: string; created_at: string };

const LABEL: Record<string, string> = {
  processing: "Working on it...", building: "Building your preview...", preview_ready: "Preview ready", approving: "Publishing...",
  approved: "Publishing to your website...", undoing: "Going back...", rolled_back: "Undone", rejected: "Nothing changed", failed: "Something went wrong",
};
// 15 Jan 2027, 3:54 pm
const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}, ${d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}`;
};
const OPEN = ["processing", "building", "preview_ready", "approving"];

// What the owner sees when the assistant did not make a change (agent blocked by policy, needs more detail, nothing to change).
const NOTE: Record<string, string> = {
  blocked: "I can only change your offers, products, opening hours, contact details and colours. I can't do that one. Try asking for one of those. / என்னால் சலுகைகள், பொருட்கள், கடை நேரம், தொடர்பு விவரங்கள், நிறங்கள் மட்டுமே மாற்ற முடியும்.",
  rejected: "I can only change your offers, products, opening hours, contact details and colours. I can't do that one. Try asking for one of those. / என்னால் சலுகைகள், பொருட்கள், கடை நேரம், தொடர்பு விவரங்கள், நிறங்கள் மட்டுமே மாற்ற முடியும்.",
  clarify: "I need a little more detail to do this. Please write your request again with more detail. / இன்னும் சிறிது விவரம் தேவை. மீண்டும் எழுதுங்கள்.",
  no_change: "Your website already looks like that, so nothing was changed. / இது ஏற்கனவே அப்படியே உள்ளது.",
};
const RETRY = ["agent_failed", "preview_failed", "merge_conflict", "deploy_failed"];   // errors where sending the same request again is the next step

export default function Dashboard() {
  const [ready, setReady] = useState(false);
  const [shop, setShop] = useState<{ name: string } | null>(null);
  const [changes, setChanges] = useState<Change[]>([]);
  const [history, setHistory] = useState<Hist[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [acting, setActing] = useState<string | null>(null);
  const [liveUrl, setLiveUrl] = useState("");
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
      const s = await backend().from("shops").select("name,production_url").maybeSingle();
      setShop(s.data as { name: string } | null);
      setLiveUrl((s.data as { production_url?: string } | null)?.production_url ?? "");
      await load();
      setReady(true);
    })();
  }, [load]);

  // poll the open change request until its preview is ready
  const open = changes.find((c) => OPEN.includes(c.status));
  const latestApproved = [...changes].reverse().find((c) => c.status === "approved");
  useEffect(() => {
    const target = changes.find((c) => c.status === "building" || (c.status === "approved" && !c.live_at));
    if (!target) return;
    const t = setInterval(async () => { await fetch(`/api/change/${target.id}`); await load(); }, 4000);
    return () => clearInterval(t);
  }, [changes, load]);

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

  async function act(id: string, what: "approve" | "undo" | "discard") {
    setActing(id + what); setNote("");
    try {
      const res = await fetch(`/api/change/${id}/${what}`, { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setNote(j.error ?? "Something went wrong. Please try again.");
    } catch { setNote("Can't reach the server. Try again."); }
    setActing(null);
    await load();
  }

  async function again(request: string) {
    setText(request);
    setBusy(true); setNote("");
    try {
      const res = await fetch("/api/change", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request }) });
      const j = await res.json();
      if (!res.ok) setNote(j.error ?? "Something went wrong."); else setText("");
    } catch { setNote("Can't reach the server. Try again."); }
    setBusy(false);
    await load();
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
        {changes.map((c) => {
          const live = c.status === "approved" && !!c.live_at;
          const pill = live ? "Live" : (LABEL[c.status] ?? c.status);
          const note = c.error_code && NOTE[c.error_code];
          return (
          <div key={c.id} className="stack">
            <div className="bubble me">{c.request_text}</div>
            <div className="bubble bot">
              <span className={`pill ${live ? "live" : c.status}`}>{pill}</span>
              {c.summary && !note && <div>{plainText(stripThinking(c.summary))}</div>}
              {note && <div>{note}</div>}
              {c.error && <div className="err">{c.error}</div>}
              {c.diff && c.diff.length > 0 && ["preview_ready", "approving", "approved", "rolled_back", "undoing"].includes(c.status) && (
                <div className="card">
                  <strong>What will change / என்ன மாறும்</strong>
                  <ul>{c.diff.map((l, i) => <li key={i}><span className={`tag ${l.kind}`}>{l.kind === "added" ? "+" : l.kind === "removed" ? "−" : "~"}</span> {l.en}<div className="ta">{l.ta}</div></li>)}</ul>
                </div>
              )}
              {c.status === "preview_ready" && c.preview_url && (
                <>
                  <div><a href={c.preview_url} target="_blank" rel="noreferrer">Open preview of your site</a></div>
                  <div className="actions">
                    <button disabled={!!acting} onClick={() => act(c.id, "approve")}>{acting === c.id + "approve" ? "Publishing..." : "Approve"}</button>
                    <button className="secondary" disabled={!!acting} onClick={() => act(c.id, "discard")}>Cancel this change</button>
                  </div>
                </>
              )}
              {c.status === "approved" && !c.live_at && <div className="muted">Your change is being published. This takes about a minute. / சில நொடிகளில் உங்கள் இணையதளத்தில் வரும்.</div>}
              {live && (
                <>
                  <div>Your change is live. <a href={liveUrl || "#"} target="_blank" rel="noreferrer">Open your website</a></div>
                  {latestApproved?.id === c.id && <div className="actions"><button className="secondary" disabled={!!acting} onClick={() => act(c.id, "undo")}>{acting === c.id + "undo" ? "Going back..." : "Undo"}</button></div>}
                </>
              )}
              {c.status === "rolled_back" && !c.undo_warning && <div>Your website is back to the earlier version.</div>}
              {c.status === "rolled_back" && c.undo_warning && (
                <div className="warn">
                  <strong>Warning.</strong> {c.undo_warning}
                  <div className="actions"><button disabled={!!acting} onClick={() => act(c.id, "undo")}>{acting === c.id + "undo" ? "Finishing..." : "Finish undo"}</button></div>
                </div>
              )}
              {(c.status === "failed" || (c.status === "rejected" && c.error_code !== "discarded")) && (c.error_code ? RETRY.includes(c.error_code) : true) && (
                <div className="actions"><button className="secondary" disabled={busy || !!open} onClick={() => again(c.request_text)}>Try again</button></div>
              )}
            </div>
          </div>
          );
        })}
        {busy && <div className="bubble bot"><span className="pill processing">Working on it...</span> This takes up to 20 seconds.</div>}
        <div ref={bottom} />
      </div>

      {note && <p className="err">{note}</p>}

      <section className="history">
        <h2>What changed</h2>
        {history.length === 0 ? <p className="muted">Nothing yet.</p> : (
          <ul>{history.map((h) => <li key={h.id}>{h.summary} <time>{when(h.created_at)}</time></li>)}</ul>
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
