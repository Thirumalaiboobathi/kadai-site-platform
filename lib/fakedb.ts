// Minimal in-memory stand-in for the data client, for unit tests: from().select/insert/update + eq/in/lt/gte/order/limit.
export function fakeDb(tables: Record<string, any[]>) {
  return {
    tables,
    from(name: string) {
      const rows = tables[name] ?? (tables[name] = []);
      let op: "select" | "update" | "insert" = "select"; let patch: any = null; let ins: any = null; let ord: [string, boolean] | null = null; let lim = Infinity;
      const f: ((r: any) => boolean)[] = [];
      const run = () => {
        if (op === "insert") { const row = { id: `${name}-${rows.length + 1}`, ...ins }; rows.push(row); return [row]; }
        let m = rows.filter((r) => f.every((p) => p(r)));
        if (ord) m = [...m].sort((a, b) => (a[ord![0]] < b[ord![0]] ? 1 : -1) * (ord![1] ? -1 : 1));
        m = m.slice(0, lim);
        if (op === "update") m.forEach((r) => Object.assign(r, patch));
        return m.map((r) => ({ ...r }));
      };
      const b: any = {
        select: () => b, update: (p: any) => { op = "update"; patch = p; return b; }, insert: (r: any) => { op = "insert"; ins = r; return b; },
        eq: (c: string, v: any) => { f.push((r) => r[c] === v); return b; },
        in: (c: string, v: any[]) => { f.push((r) => v.includes(r[c])); return b; },
        lt: (c: string, v: any) => { f.push((r) => r[c] != null && r[c] < v); return b; },
        gte: (c: string, v: any) => { f.push((r) => r[c] != null && r[c] >= v); return b; },
        order: (c: string, o: any) => { ord = [c, !!o?.ascending]; return b; }, limit: (n: number) => { lim = n; return b; },
        single: async () => ({ data: run()[0] ?? null }), maybeSingle: async () => ({ data: run()[0] ?? null }),
        then: (res: any, rej: any) => Promise.resolve({ data: run() }).then(res, rej),
      };
      return b;
    },
  };
}
