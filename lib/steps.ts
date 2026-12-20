// Where a change is on its way: 0 Preparing -> 1 Preview -> 2 Live. null when it did not go that way (nothing changed, failed, undone).
// No imports on purpose: runs under `node --test` as well as in Next.
export function stepOf(status: string, live: boolean): { at: number; done: boolean } | null {
  if (status === "processing" || status === "building") return { at: 0, done: false };
  if (status === "preview_ready") return { at: 1, done: false };
  if (status === "approving" || (status === "approved" && !live)) return { at: 2, done: false };
  if (status === "approved" && live) return { at: 2, done: true };
  return null;
}
