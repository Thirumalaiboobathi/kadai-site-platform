// "I understood" sentences, English and Tamil, built ONLY from fixed templates plus the values the owner gave.
// The model never writes a Tamil sentence. No imports on purpose: runs under `node --test` as well as in Next.

export type Intent = {
  language?: string; action?: string; target?: string; match?: string; reject_reason?: string;
  offer?: { title?: string; text?: string; discount_percent?: number; valid_until?: string };
  product?: { name?: string; price_inr?: number; color?: string; category?: string };
  hours?: { opening?: string; closing?: string };
  contact?: { shop_name?: string; phone?: string; address?: string };
};
export type Bi = { en: string; ta: string };

const EN_MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TA_MONTH = ["ஜனவரி", "பிப்ரவரி", "மார்ச்", "ஏப்ரல்", "மே", "ஜூன்", "ஜூலை", "ஆகஸ்ட்", "செப்டம்பர்", "அக்டோபர்", "நவம்பர்", "டிசம்பர்"];

const dateEn = (d: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d); return m ? `${Number(m[3])} ${EN_MONTH[Number(m[2]) - 1]} ${m[1]}` : d; };
const dateTa = (d: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d); return m ? `${Number(m[3])} ${TA_MONTH[Number(m[2]) - 1]} ${m[1]}` : d; };
const time12 = (t: string) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t); if (!m) return t; const h = Number(m[1]); return `${((h + 11) % 12) + 1}:${m[2]} ${h >= 12 ? "pm" : "am"}`; };
/** Values come from the owner's request: keep them short and on one line. */
const val = (s: unknown) => String(s ?? "").replace(/[\r\n"“”]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

const NOUN: Record<string, Bi> = { offers: { en: "offer", ta: "சலுகை" }, products: { en: "product", ta: "பொருள்" } };
const VERB: Record<string, Bi> = {
  add: { en: "Add", ta: "சேர்க்கப்படும்" }, update: { en: "Change", ta: "மாற்றப்படும்" }, remove: { en: "Remove", ta: "நீக்கப்படும்" },
};

function parts(i: Intent): { en: string[]; ta: string[] } {
  const en: string[] = [], ta: string[] = [];
  const push = (e: string, t: string) => { en.push(e); ta.push(t); };
  if (i.target === "offers" && i.offer) {
    const o = i.offer;
    if (o.discount_percent != null) push(`${o.discount_percent}% off`, `${o.discount_percent}% தள்ளுபடி`);
    if (o.text) push(`details: ${val(o.text)}`, `விவரம்: ${val(o.text)}`);
    if (o.valid_until) push(`valid till ${dateEn(o.valid_until)}`, `${dateTa(o.valid_until)} வரை`);
  }
  if (i.target === "products" && i.product) {
    const p = i.product;
    if (p.price_inr != null) push(`price ₹${p.price_inr}`, `விலை ₹${p.price_inr}`);
    if (p.color) push(`colour ${val(p.color)}`, `நிறம் ${val(p.color)}`);
    if (p.category) push(`category ${val(p.category)}`, `வகை ${val(p.category)}`);
  }
  return { en, ta };
}

/** One sentence in each language, or null when the intent is not a change (reject / clarify / unknown). */
export function describeIntent(i: Intent | null | undefined): Bi | null {
  if (!i || !i.action || !VERB[i.action]) return null;
  const v = VERB[i.action];
  if (i.target === "offers" || i.target === "products") {
    const n = NOUN[i.target];
    const name = val(i.target === "offers" ? (i.offer?.title ?? i.match) : (i.product?.name ?? i.match)) || val(i.match);
    const q = name ? ` "${name}"` : "";
    const p = i.action === "remove" ? { en: [], ta: [] } : parts(i);
    const extraEn = p.en.length ? ` (${p.en.join(", ")})` : "", extraTa = p.ta.length ? ` (${p.ta.join(", ")})` : "";
    return i.action === "add" ? { en: `${v.en} ${n.en}${q}${extraEn}`, ta: `${n.ta}${q} ${v.ta}${extraTa}` }
      : { en: `${v.en} ${n.en}${q}${extraEn}`, ta: `${n.ta}${q} ${v.ta}${extraTa}` };
  }
  if (i.target === "hours" && i.hours && (i.hours.opening || i.hours.closing)) {
    const h = i.hours, en: string[] = [], ta: string[] = [];
    if (h.opening) { en.push(`opening ${time12(h.opening)}`); ta.push(`திறக்கும் நேரம் ${time12(h.opening)}`); }
    if (h.closing) { en.push(`closing ${time12(h.closing)}`); ta.push(`மூடும் நேரம் ${time12(h.closing)}`); }
    return { en: `Change shop hours: ${en.join(", ")}`, ta: `கடை நேரம் மாற்றப்படும்: ${ta.join(", ")}` };
  }
  if (i.target === "contact" && i.contact) {
    const c = i.contact, en: string[] = [], ta: string[] = [];
    if (c.shop_name) { en.push(`shop name "${val(c.shop_name)}"`); ta.push(`கடை பெயர் "${val(c.shop_name)}"`); }
    if (c.phone) { en.push(`phone ${val(c.phone)}`); ta.push(`தொலைபேசி ${val(c.phone)}`); }
    if (c.address) { en.push(`address ${val(c.address)}`); ta.push(`முகவரி ${val(c.address)}`); }
    if (en.length) return { en: `Change contact details: ${en.join(", ")}`, ta: `தொடர்பு விவரங்கள் மாற்றப்படும்: ${ta.join(", ")}` };
  }
  return null;
}

/** What the card says while the preview is being built. */
export function readySummary(i: Intent | null | undefined): string {
  const d = describeIntent(i);
  const tail = { en: "I am building a preview so you can look at it before it goes live.", ta: "இணையதளத்தில் வருவதற்கு முன் பார்க்க ஒரு முன்னோட்டம் தயாராகிறது." };
  return d ? `I understood: ${d.en}. ${tail.en}\nநான் புரிந்துகொண்டது: ${d.ta}. ${tail.ta}`
           : `Your change is ready. ${tail.en}\nஉங்கள் மாற்றம் தயார். ${tail.ta}`;
}
