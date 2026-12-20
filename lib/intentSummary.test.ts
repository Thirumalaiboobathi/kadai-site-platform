import test from "node:test";
import assert from "node:assert/strict";
import { describeIntent, readySummary } from "./intentSummary.ts";
import { isVague } from "./vague.ts";
import { stepOf } from "./steps.ts";
import { readFileSync } from "node:fs";

const ta = (s: string) => /[\u0B80-\u0BFF]/.test(s);

test("add offer: English and Tamil built from the values", () => {
  const d = describeIntent({ action: "add", target: "offers", offer: { title: "Pongal offer", discount_percent: 20, valid_until: "2027-01-17" } })!;
  assert.equal(d.en, 'Add offer "Pongal offer" (20% off, valid till 17 Jan 2027)');
  assert.equal(d.ta, 'சலுகை "Pongal offer" சேர்க்கப்படும் (20% தள்ளுபடி, 17 ஜனவரி 2027 வரை)');
});
test("hours, contact, product, remove", () => {
  assert.equal(describeIntent({ action: "update", target: "hours", hours: { opening: "09:00", closing: "21:30" } })!.en, "Change shop hours: opening 9:00 am, closing 9:30 pm");
  assert.match(describeIntent({ action: "update", target: "hours", hours: { closing: "21:30" } })!.ta, /^கடை நேரம் மாற்றப்படும்: மூடும் நேரம் 9:30 pm$/);
  assert.match(describeIntent({ action: "update", target: "contact", contact: { phone: "9876543210" } })!.ta, /தொலைபேசி 9876543210/);
  assert.equal(describeIntent({ action: "add", target: "products", product: { name: "Kurta", price_inr: 900, color: "green" } })!.en, 'Add product "Kurta" (price ₹900, colour green)');
  assert.equal(describeIntent({ action: "remove", target: "offers", match: "diwali" })!.ta, 'சலுகை "diwali" நீக்கப்படும்');
});
test("no sentence for reject, clarify or an empty intent; values are cleaned and shortened", () => {
  assert.equal(describeIntent({ action: "reject", target: "none" }), null);
  assert.equal(describeIntent({ action: "clarify", target: "none" }), null);
  assert.equal(describeIntent(null), null);
  assert.equal(describeIntent({ action: "update", target: "hours", hours: {} }), null);
  const d = describeIntent({ action: "add", target: "offers", offer: { title: 'Big "sale"\n\n' + "x".repeat(200) } })!;
  assert.ok(!d.en.includes("\n") && !d.en.includes('"sale"') && d.en.length < 120);
});
test("ready summary has both languages and falls back to a fixed sentence", () => {
  const s = readySummary({ action: "add", target: "offers", offer: { title: "Pongal", discount_percent: 15 } });
  assert.match(s, /^I understood: Add offer "Pongal" \(15% off\)\./); assert.ok(ta(s.split("\n")[1]));
  assert.ok(ta(readySummary(undefined)) && readySummary(undefined).startsWith("Your change is ready."));
});
test("greetings and help are vague; real requests are not", () => {
  for (const t of ["hello", "Hi!", "help", "hello help", "vanakkam", "வணக்கம்", "what can you do?", "enna panna mudiyum", "ok thanks", "???", "  ", "test"]) assert.equal(isVague(t), true, t);
  for (const t of ["pongal offer podu", "kadai timing 9 to 9 maathu", "price 500", "hello, add offer 10% off", "ஆடி தள்ளுபடி சேர்க்கவும்", "make my website look nice", "phone 9876543210"]) assert.equal(isVague(t), false, t);
});
test("clarify note: English + Tamil, three examples each, fits the history column", () => {
  // notes.ts imports another module without an extension, so read its source instead of importing it
  const src = readFileSync(new URL("./notes.ts", import.meta.url), "utf8");
  const line = /clarify: "(.*)",/.exec(src)![1];
  assert.ok(ta(line)); assert.equal(line.split("\\u2022").length - 1, 6); assert.ok(line.includes("Add a Pongal offer"));
  assert.ok(/NOTE_SHORT[\s\S]*clarify: "(.*)"/.exec(src)![1].length < 200);
});
test("progress steps: Preparing, Preview, Live; nothing for failed, rejected or undone", () => {
  assert.deepEqual(stepOf("processing", false), { at: 0, done: false }); assert.deepEqual(stepOf("building", false), { at: 0, done: false });
  assert.deepEqual(stepOf("preview_ready", false), { at: 1, done: false });
  assert.deepEqual(stepOf("approving", false), { at: 2, done: false }); assert.deepEqual(stepOf("approved", false), { at: 2, done: false });
  assert.deepEqual(stepOf("approved", true), { at: 2, done: true });
  for (const st of ["rejected", "failed", "rolled_back", "undoing", "reset"]) assert.equal(stepOf(st, false), null, st);
});
