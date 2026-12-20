import test from "node:test";
import assert from "node:assert/strict";
import { buildCard } from "./diff.ts";

test("added offer", () => {
  const before = JSON.stringify({ offers: [{ id: "a", title: "Welcome", discount_percent: 10 }] });
  const after = JSON.stringify({ offers: [{ id: "a", title: "Welcome", discount_percent: 10 }, { id: "p", title: "Pongal offer", text: "20% off on silk", discount_percent: 20, valid_until: "2027-01-17" }] });
  const c = buildCard([{ path: "content/offers.json", before, after }]);
  assert.equal(c.length, 1);
  assert.equal(c[0].kind, "added");
  assert.match(c[0].en, /Offers: "Pongal offer" added \(Title: Pongal offer, Details: 20% off on silk, Discount: 20%, Valid until: 17 Jan 2027\)/);
  assert.match(c[0].ta, /சலுகைகள்: "Pongal offer" சேர்க்கப்பட்டது/);
});
test("closing time in 12-hour words, both languages", () => {
  const c = buildCard([{ path: "content/hours.json", before: '{"opening":"09:30","closing":"21:00"}', after: '{"opening":"09:30","closing":"20:00"}' }]);
  assert.equal(c.length, 1);
  assert.equal(c[0].en, "Shop hours: Closing time: 9:00 pm → 8:00 pm");
  assert.equal(c[0].ta, "கடை நேரம்: மூடும் நேரம்: 9:00 pm → 8:00 pm");
});
test("changed field of an existing item, removed item", () => {
  const before = JSON.stringify({ offers: [{ id: "a", title: "A", discount_percent: 10 }, { id: "b", title: "B" }] });
  const after = JSON.stringify({ offers: [{ id: "a", title: "A", discount_percent: 15 }] });
  const c = buildCard([{ path: "content/offers.json", before, after }]);
  assert.deepEqual(c.map((x) => x.kind), ["changed", "removed"]);
  assert.equal(c[0].en, "Offers › A: Discount: 10% → 15%");
});
test("css colours", () => {
  const c = buildCard([{ path: "theme/colors.css", before: ":root{ --brand: #7a1f3d; --bg:#fff; }", after: ":root{ --brand: #123456; --bg:#fff; }" }]);
  assert.equal(c.length, 1);
  assert.equal(c[0].en, "Website colours: Main colour: #7a1f3d → #123456");
});
test("no change, no lines", () => assert.deepEqual(buildCard([{ path: "content/hours.json", before: '{"a":1}', after: '{"a":1}' }]), []));

test("niceDate", async () => { const { niceDate } = await import("./diff.ts"); assert.equal(niceDate("2027-01-15"), "15 Jan 2027"); assert.equal(niceDate("soon"), "soon"); });
