// Reset of the demo shop to its starting content. Only shops flagged is_demo. No imports on purpose.
// It runs lazily: the first request after a quiet spell resets the shop first (no scheduler, so no idle database wake-ups).

export const RESET_QUIET_MIN = 60;       // manual/cron runs: never reset while someone used the demo in the last hour
export const LAZY_QUIET_MIN = 120;       // on a request: reset only after 2+ hours with no activity at all
export const RESET_ONCE_HOURS = 20;      // manual/cron runs: at most one reset a day

export type ResetDeps = { resetToSeed(repo: string): Promise<{ changed: boolean; files: number }> };
export type ResetOutcome = { shop: string; outcome: "reset" | "already_clean" | "busy" | "done_recently" | "error"; files?: number };

async function isBusy(db: any, shopId: string, now: Date, quietMin: number): Promise<boolean> {
  const since = new Date(now.getTime() - quietMin * 60_000).toISOString();
  const probes = [
    db.from("change_requests").select("id").eq("shop_id", shopId).in("status", ["approving", "undoing", "preview_ready", "building", "processing"]).limit(1),
    db.from("change_requests").select("id").eq("shop_id", shopId).gte("created_at", since).limit(1),
    db.from("change_requests").select("id").eq("shop_id", shopId).gte("merged_at", since).limit(1),
    db.from("change_requests").select("id").eq("shop_id", shopId).gte("rolled_back_at", since).limit(1),
  ];
  for (const p of probes) if ((await p).data?.length) return true;
  return false;
}

export type ResetOpts = { db: any; deps: ResetDeps; now?: Date; force?: boolean; shopId?: string; quietMin?: number; onceHours?: number };

export async function runReset({ db, deps, now = new Date(), force = false, shopId, quietMin = RESET_QUIET_MIN, onceHours = RESET_ONCE_HOURS }: ResetOpts): Promise<ResetOutcome[]> {
  let q = db.from("shops").select("*").eq("is_demo", true);
  if (shopId) q = q.eq("id", shopId);
  const { data: shops } = await q;
  const out: ResetOutcome[] = [];
  for (const shop of shops ?? []) {
    const last = shop.last_reset_at ? new Date(shop.last_reset_at).getTime() : 0;
    if (!force && now.getTime() - last < onceHours * 3_600_000) { out.push({ shop: shop.name, outcome: "done_recently" }); continue; }
    if (!force && (await isBusy(db, shop.id, now, quietMin))) { out.push({ shop: shop.name, outcome: "busy" }); continue; }
    try {
      const r = await deps.resetToSeed(shop.github_repo);
      await db.from("shops").update({ last_reset_at: now.toISOString() }).eq("id", shop.id);
      if (!r.changed) { out.push({ shop: shop.name, outcome: "already_clean" }); continue; }
      // An approved change that was reset can no longer be undone; an unfinished undo has nothing left to finish.
      await db.from("change_requests").update({ status: "reset", error_code: "demo_reset", updated_at: now.toISOString() }).eq("shop_id", shop.id).eq("status", "approved");
      await db.from("change_requests").update({ undo_warning: null, updated_at: now.toISOString() }).eq("shop_id", shop.id).eq("status", "rolled_back");
      const { data: members } = await db.from("shop_members").select("user_id").eq("shop_id", shop.id);
      const owners = [...new Set<string>([shop.owner_id, ...(members ?? []).map((m: any) => m.user_id)])];
      for (const owner of owners) {
        await db.from("change_history").insert({ shop_id: shop.id, change_request_id: null, owner_id: owner, kind: "reset", summary: "The demo shop was reset to its starting content." });
      }
      out.push({ shop: shop.name, outcome: "reset", files: r.files });
    } catch (e) {
      console.error("RESET failed", shop.id, e);
      out.push({ shop: shop.name, outcome: "error" });
    }
  }
  return out;
}
