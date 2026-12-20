// Change card: a field-level diff of the shop's content JSON / theme CSS, in plain English and Tamil.
// Pure functions (no I/O) so they can be unit tested.

export type CardLine = { kind: "added" | "removed" | "changed"; en: string; ta: string };
export type FileVersions = { path: string; before: string | null; after: string | null };

const SECTION: Record<string, [string, string]> = {
  "content/offers.json": ["Offers", "சலுகைகள்"],
  "content/products.json": ["Products", "பொருட்கள்"],
  "content/hours.json": ["Shop hours", "கடை நேரம்"],
  "content/contact.json": ["Contact details", "தொடர்பு விவரங்கள்"],
  "theme/colors.css": ["Website colours", "இணையதள நிறங்கள்"],
};
const FIELD: Record<string, [string, string]> = {
  opening: ["Opening time", "திறக்கும் நேரம்"], closing: ["Closing time", "மூடும் நேரம்"],
  title: ["Title", "தலைப்பு"], text: ["Details", "விவரம்"], discount_percent: ["Discount", "தள்ளுபடி"],
  valid_until: ["Valid until", "செல்லுபடியாகும் நாள்"], name: ["Name", "பெயர்"], price_inr: ["Price", "விலை"],
  color: ["Colour", "நிறம்"], category: ["Category", "வகை"], phone: ["Phone", "தொலைபேசி"],
  shop_name: ["Shop name", "கடை பெயர்"], whatsapp: ["WhatsApp", "வாட்ஸ்அப்"], address: ["Address", "முகவரி"], email: ["Email", "மின்னஞ்சல்"],
  brand: ["Main colour", "முக்கிய நிறம்"], "brand-text": ["Text on main colour", "முக்கிய நிறத்தின் மேல் எழுத்து"],
  bg: ["Background", "பின்னணி"], card: ["Card colour", "அட்டை நிறம்"], text_css: ["Text colour", "எழுத்து நிறம்"],
  muted: ["Soft text colour", "மென்மையான எழுத்து நிறம்"], accent: ["Accent colour", "அலங்கார நிறம்"],
};
const WORD = {
  added: ["added", "சேர்க்கப்பட்டது"], removed: ["removed", "நீக்கப்பட்டது"], none: ["none", "இல்லை"],
} as const;

const label = (key: string, css = false): [string, string] =>
  (css && key === "text" ? FIELD.text_css : FIELD[key]) ?? [key.replace(/[_-]/g, " "), key.replace(/[_-]/g, " ")];

function to12h(v: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (!m) return v;
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h >= 12 ? "pm" : "am"}`;
}
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** 2027-01-15 -> 15 Jan 2027 */
export function niceDate(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${Number(m[3])} ${MONTH[Number(m[2]) - 1]} ${m[1]}` : v;
}
function show(key: string, v: unknown, lang: 0 | 1): string {
  if (v === null || v === undefined || v === "") return WORD.none[lang];
  if ((key === "opening" || key === "closing") && typeof v === "string") return to12h(v);
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return niceDate(v);
  if (key === "discount_percent") return `${v}%`;
  if (key === "price_inr") return `₹${v}`;
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const nameOf = (o: unknown, fallback: string) => (isObj(o) ? String(o.title ?? o.name ?? o.id ?? fallback) : fallback);

function walk(a: unknown, b: unknown, key: string, ctx: { sec: [string, string]; item?: string }, out: CardLine[]) {
  const head = (lang: 0 | 1) => `${ctx.sec[lang]}${ctx.item ? ` › ${ctx.item}` : ""}`;
  if (Array.isArray(a) || Array.isArray(b)) {
    const A = Array.isArray(a) ? a : [], B = Array.isArray(b) ? b : [];
    const idOf = (x: unknown, i: number) => (isObj(x) && x.id != null ? String(x.id) : `#${i}`);
    const am = new Map(A.map((x, i) => [idOf(x, i), x])), bm = new Map(B.map((x, i) => [idOf(x, i), x]));
    for (const [id, x] of bm) {
      if (!am.has(id)) {
        const n = nameOf(x, id);
        const detail = (lang: 0 | 1) => isObj(x) ? Object.entries(x).filter(([k]) => k !== "id").map(([k, v]) => `${label(k)[lang]}: ${show(k, v, lang)}`).join(", ") : "";
        out.push({ kind: "added", en: `${ctx.sec[0]}: "${n}" ${WORD.added[0]} (${detail(0)})`, ta: `${ctx.sec[1]}: "${n}" ${WORD.added[1]} (${detail(1)})` });
      } else walk(am.get(id), x, key, { ...ctx, item: nameOf(x, id) }, out);
    }
    for (const [id, x] of am) if (!bm.has(id)) {
      const n = nameOf(x, id);
      out.push({ kind: "removed", en: `${ctx.sec[0]}: "${n}" ${WORD.removed[0]}`, ta: `${ctx.sec[1]}: "${n}" ${WORD.removed[1]}` });
    }
    return;
  }
  if (isObj(a) || isObj(b)) {
    const A = isObj(a) ? a : {}, B = isObj(b) ? b : {};
    for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) walk(A[k], B[k], k, ctx, out);
    return;
  }
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  const [fe, ft] = label(key);
  out.push({ kind: "changed",
    en: `${head(0)}: ${fe}: ${show(key, a, 0)} → ${show(key, b, 0)}`,
    ta: `${head(1)}: ${ft}: ${show(key, a, 1)} → ${show(key, b, 1)}` });
}

function cssVars(s: string | null): Record<string, string> {
  const o: Record<string, string> = {};
  for (const m of (s ?? "").matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) o[m[1]] = m[2].trim();
  return o;
}

export function buildCard(files: FileVersions[]): CardLine[] {
  const out: CardLine[] = [];
  for (const f of files) {
    const sec = SECTION[f.path] ?? [f.path, f.path];
    if (f.path.endsWith(".css")) {
      const A = cssVars(f.before), B = cssVars(f.after);
      for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
        if (A[k] === B[k]) continue;
        const [fe, ft] = label(k, true);
        out.push({ kind: "changed", en: `${sec[0]}: ${fe}: ${A[k] ?? WORD.none[0]} → ${B[k] ?? WORD.none[0]}`, ta: `${sec[1]}: ${ft}: ${A[k] ?? WORD.none[1]} → ${B[k] ?? WORD.none[1]}` });
      }
      continue;
    }
    let a: unknown = null, b: unknown = null;
    try { a = f.before ? JSON.parse(f.before) : null; b = f.after ? JSON.parse(f.after) : null; } catch { continue; }
    walk(a, b, "", { sec }, out);
  }
  return out;
}
