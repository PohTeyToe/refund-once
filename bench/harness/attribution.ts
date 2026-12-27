// Which run does a payment or reply belong to? Not the run tag on the record alone: in the
// first round that tag was whichever run the harness had started last, so a replay that
// landed after its run ended would have been counted against the next run.
//
// The rule: a record belongs to run R when its tool call id is one that R's own tools
// started (a tool_start event inside R's time window, for R's order) and its order id is
// R's. The tag on the record is then only a cross-check. Tool call ids are random per model
// response and orders rotate between consecutive runs, so two runs never share an owner.
export type Rec = { orderId: string; toolCallId: string | null; runTag?: string };
export type RunWindow = { runTag: string; orderId: string; t0: number; tEnd: number };
export type Ev = { ev: string; t: number; toolCallId?: string | null; orderId?: string };

export function attribute<T extends Rec>(recs: T[], runs: RunWindow[], events: Ev[]) {
  const owner = new Map<string, RunWindow>();
  for (const r of runs)
    for (const e of events)
      if (e.ev === 'tool_start' && e.toolCallId && e.orderId === r.orderId && e.t >= r.t0 && e.t <= r.tEnd && !owner.has(e.toolCallId))
        owner.set(e.toolCallId, r);

  const byRun = new Map<string, T[]>(runs.map((r) => [r.runTag, []]));
  const orphans: T[] = []; // no run started this tool call for this order
  const mislabelled: T[] = []; // owned by one run, tagged with another
  for (const rec of recs) {
    const r = rec.toolCallId ? owner.get(rec.toolCallId) : undefined;
    if (!r || r.orderId !== rec.orderId) {
      orphans.push(rec);
      continue;
    }
    byRun.get(r.runTag)!.push(rec);
    // DUP sends the same message in a second thread, named after the first.
    if (rec.runTag !== r.runTag && rec.runTag !== `${r.runTag}-again`) mislabelled.push(rec);
  }
  return { byRun, orphans, mislabelled };
}
