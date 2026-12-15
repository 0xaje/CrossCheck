// Live reads shared by the pages. Every value comes from a free read of the current testnet ledger.
import { useCallback, useEffect, useState } from "react";
import { FEEDS, NETWORK } from "./config";
import { Check, checkFeed, latestLedger } from "./chain";

export const age = (ts: bigint | number) => {
  const s = Math.max(0, Math.round(Date.now() / 1000 - Number(ts)));
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  return `${(s / 3600).toFixed(1)} h ago`;
};

/** Crosscheck's `check` for one feed, re-read every `everyMs`. */
export function useCheck(feedId: string, everyMs = 20000) {
  const feed = FEEDS.find((f) => f.id === feedId)!;
  const [data, setData] = useState<Check | null>(null);
  const [ledger, setLedger] = useState<number | null>(null);
  const [at, setAt] = useState<Date | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [c, l] = await Promise.all([checkFeed(feed.contract, feed.asset), latestLedger()]);
      setData(c); setLedger(l.sequence); setAt(new Date()); setErr(null);
    } catch (e) { setErr((e as Error).message); }
  }, [feed]);
  useEffect(() => { setData(null); load(); const t = setInterval(load, everyMs); return () => clearInterval(t); }, [load, everyMs]);
  return { feed, data, ledger, at, err, reload: load };
}

/** The latest testnet ledger number, re-read every `everyMs`. */
export function useLedger(everyMs = 6000) {
  const [ledger, setLedger] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    const load = () => latestLedger().then((l) => on && setLedger(l.sequence)).catch(() => {});
    load(); const t = setInterval(load, everyMs);
    return () => { on = false; clearInterval(t); };
  }, [everyMs]);
  return ledger;
}

export type TxSeen = { ok: boolean; ledger: number; at: string } | null;
/** Looks a transaction up on Horizon, so a claim on the page is checked against the ledger as it is shown. */
export function useTx(hash: string) {
  const [seen, setSeen] = useState<TxSeen | undefined>(undefined);
  useEffect(() => {
    let on = true;
    fetch(`${NETWORK.horizonUrl}/transactions/${hash}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => on && setSeen(j ? { ok: j.successful, ledger: j.ledger, at: j.created_at } : null))
      .catch(() => on && setSeen(null));
    return () => { on = false; };
  }, [hash]);
  return seen;
}
