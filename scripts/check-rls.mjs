// Row-level-security check against the LOCAL stack: each owner sees only their own rows; anon sees none; owners cannot write.
import { createClient } from "@aws-amplifygen3/backend-client-js";
const url = process.env.AMPLIFY_BACKEND_URL, key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
const [pw1, pw2] = [process.env.PW1, process.env.PW2];
async function as(email, password) { const c = createClient(url, key); const r = await c.auth.signIn.email({ email, password }); if (r.error) throw new Error(r.error.message); return c; }
const a = await as("owner1@example.com", pw1), b = await as("owner2@example.com", pw2), anon = createClient(url, key);
const count = async (c, t) => (await c.from(t).select("id")).data?.length ?? 0;
const res = {};
for (const t of ["shops", "change_requests", "change_history"]) res[t] = { owner1: await count(a, t), owner2: await count(b, t), anon: await count(anon, t) };
const w = await a.from("change_requests").insert({ shop_id: "00000000-0000-0000-0000-000000000000", owner_id: "x", request_text: "x" });
const u = await a.from("change_requests").update({ status: "approved" }).neq("id", "00000000-0000-0000-0000-000000000000").select();
console.log(JSON.stringify(res), "owner insert:", w.error?.code ?? "allowed!", "owner update rows:", u.data?.length ?? u.error?.code);
const ok = res.shops.owner1 === 1 && res.shops.owner2 === 0 && res.shops.anon === 0 && res.change_requests.owner2 === 0 && res.change_requests.anon === 0 && res.change_history.owner2 === 0 && w.error && !(u.data?.length);
console.log(ok ? "RLS OK" : "RLS FAIL"); process.exit(ok ? 0 : 1);
