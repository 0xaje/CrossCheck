// Crosscheck's verdict rule, in TypeScript, for previews before anything is deployed.
// It mirrors `evaluate`, `majority`, `median`, `dev_bps` and `normalize` in contracts/crosscheck/src/lib.rs
// step for step, with bigint arithmetic (Rust i128 division truncates toward zero, as bigint does).
// The contract is the authority: once deployed, its own `check` is what a pool sees.
// Tested against the contract's rule by web/scripts/test-verdict.ts (run in CI).

export const VERDICT = { Ok: 0, TooFewFresh: 1, Disagreement: 2 } as const; // Verdict in lib.rs
export const STATUS = { Ok: 0, Missing: 1, Stale: 2, Invalid: 3, Outlier: 4 } as const; // SourceStatus in lib.rs
export const FUTURE_TOLERANCE = 60n;

/** One source's answer as read from the ledger: undefined when it returned no price or failed. */
export type Raw = { price: bigint; timestamp: bigint; decimals: number } | undefined;
export type SourceCfg = { heartbeat: bigint };
export type Feed = { sources: SourceCfg[]; min_sources: number; max_dev_bps: number };
export type PreviewReading = { price: bigint; timestamp: bigint; status: number };
export type Preview = { verdict: number; median: bigint; spread_bps: bigint; timestamp: bigint; readings: PreviewReading[] };

const abs = (x: bigint) => (x < 0n ? -x : x);

export function normalize(price: bigint, from: number, to: number): bigint | undefined {
  if (from === to) return price;
  if (from > to) return price / 10n ** BigInt(from - to);
  return price * 10n ** BigInt(to - from);
}

export function median(values: bigint[]): bigint {
  const s = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = Math.floor(s.length / 2);
  if (s.length % 2 === 1) return s[mid];
  const a = s[mid - 1], b = s[mid];
  return a + (b - a) / 2n;
}

export const devBps = (price: bigint, med: bigint) => (abs(price - med) * 10_000n) / med;

const maxDev = (values: bigint[], med: bigint) => values.reduce((m, v) => { const d = devBps(v, med); return d > m ? d : m; }, 0n);

function majority(fresh: bigint[], med: bigint, feed: Feed): [bigint, bigint] | undefined {
  const band = BigInt(feed.max_dev_bps);
  const near = fresh.filter((v) => devBps(v, med) <= band);
  if (near.length === 0) return undefined;
  const price = median(near);
  const agreeing = fresh.filter((v) => devBps(v, price) <= band);
  const n = agreeing.length;
  if (n < feed.min_sources || n * 2 <= fresh.length) return undefined;
  return [price, maxDev(agreeing, price)];
}

/** The verdict Crosscheck would give at time `now` (unix seconds) for these source answers, at `decimals` output decimals. */
export function evaluate(feed: Feed, raws: Raw[], now: bigint, decimals = 7): Preview {
  const readings: PreviewReading[] = [];
  const fresh: bigint[] = [];
  let oldest: bigint | undefined;
  feed.sources.forEach((src, i) => {
    const r = raws[i];
    let status: number, price = 0n, ts = 0n;
    if (!r) status = STATUS.Missing;
    else {
      ts = r.timestamp;
      const n = r.price > 0n ? normalize(r.price, r.decimals, decimals) : undefined;
      if (r.price <= 0n || r.timestamp > now + FUTURE_TOLERANCE || n === undefined || n === 0n) status = STATUS.Invalid;
      else if (now - r.timestamp > src.heartbeat) { status = STATUS.Stale; price = n; }
      else { status = STATUS.Ok; price = n; }
    }
    if (status === STATUS.Ok) { fresh.push(price); if (oldest === undefined || ts < oldest) oldest = ts; }
    readings.push({ price, timestamp: ts, status });
  });

  if (fresh.length === 0 || fresh.length < feed.min_sources)
    return { verdict: VERDICT.TooFewFresh, median: fresh.length ? median(fresh) : 0n, spread_bps: 0n, timestamp: fresh.length ? oldest! : 0n, readings };

  const med = median(fresh);
  const spread = maxDev(fresh, med);
  const band = BigInt(feed.max_dev_bps);
  if (spread <= band) return { verdict: VERDICT.Ok, median: med, spread_bps: spread, timestamp: oldest!, readings };

  const m = majority(fresh, med, feed);
  if (m) {
    const [price, used] = m;
    let usedOldest: bigint | undefined;
    const marked = readings.map((r) => {
      if (r.status !== STATUS.Ok) return r;
      if (devBps(r.price, price) > band) return { ...r, status: STATUS.Outlier };
      if (usedOldest === undefined || r.timestamp < usedOldest) usedOldest = r.timestamp;
      return r;
    });
    return { verdict: VERDICT.Ok, median: price, spread_bps: used, timestamp: usedOldest!, readings: marked };
  }
  const marked = readings.map((r) => (r.status === STATUS.Ok && devBps(r.price, med) > band ? { ...r, status: STATUS.Outlier } : r));
  return { verdict: VERDICT.Disagreement, median: med, spread_bps: spread, timestamp: oldest!, readings: marked };
}
