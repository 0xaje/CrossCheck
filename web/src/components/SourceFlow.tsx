// Live view: each price source feeds Crosscheck; Crosscheck feeds the pool only when they agree.
// Everything drawn here comes from one free read of Crosscheck's `check` on the live testnet ledger.
import { useCallback, useEffect, useState } from "react";
import { C, FEEDS, MAX_DEV_BPS, SOURCE_NAMES, explorerContract } from "../lib/config";
import { Check, checkFeed, fmtPrice, latestLedger } from "../lib/chain";

const STATUS = ["Fresh", "No price", "Stale", "Invalid", "Outlier"];
const VERDICT = ["Prices agree", "Too few fresh sources", "Sources disagree"];
const HEARTBEAT: Record<string, number> = { [C.reflector]: 900, [C.redstoneAdapter]: 86400, [C.chainlinkAdapter]: 90000, [C.demoOracle]: 900 };

export const age = (ts: bigint | number) => {
  const s = Math.max(0, Math.round(Date.now() / 1000 - Number(ts)));
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  return `${(s / 3600).toFixed(1)} h ago`;
};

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

export default function SourceFlow({ initial = "btc", compact = false }: { initial?: string; compact?: boolean }) {
  const [feedId, setFeedId] = useState(initial);
  const { feed, data, ledger, at, err } = useCheck(feedId);
  const ok = data?.verdict === 0;
  const readings = data?.readings ?? [];
  const n = Math.max(readings.length, feed.contract === C.demoCrosscheck ? 2 : 3);

  // geometry
  const W = 900, H = 340, sx = 150, cx = 470, px = 770, cy = H / 2;
  const ys = Array.from({ length: n }, (_, i) => (n === 1 ? cy : 60 + (i * (H - 120)) / (n - 1)));
  const colorOf = (st: number) => (st === 0 ? "var(--agree)" : st === 4 ? "var(--refuse)" : "var(--stale)");

  return (
    <div className="panel graph">
      <div className="pad" style={{ paddingBottom: 8 }}>
        <div className="row spread">
          <div className="tabs" role="tablist" aria-label="Asset">
            {FEEDS.map((f) => (
              <button key={f.id} role="tab" aria-selected={f.id === feedId} className={`tab ${f.id === feedId ? "on" : ""}`} onClick={() => setFeedId(f.id)}>
                {f.label}
              </button>
            ))}
          </div>
          <span className="pill neutral live small"><span className="dot" style={{ color: "var(--agree)" }} />
            {ledger ? <>Live · ledger <span className="mono">{ledger.toLocaleString()}</span></> : "Connecting…"}
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Live price check for ${feed.label}: ${data ? VERDICT[data.verdict] : "loading"}`}>
        <defs>
          <filter id="glow"><feGaussianBlur stdDeviation="6" /></filter>
        </defs>
        {/* source → crosscheck */}
        {ys.map((y, i) => {
          const r = readings[i];
          const col = r ? colorOf(r.status) : "var(--line-2)";
          return (
            <path key={i} d={`M ${sx + 120} ${y} C ${sx + 230} ${y}, ${cx - 150} ${cy}, ${cx - 46} ${cy}`} fill="none" stroke={col}
              strokeWidth={2} className={r && r.status === 0 ? "flow" : undefined} opacity={r ? 0.9 : 0.4} strokeDasharray={r && r.status !== 0 ? "2 6" : undefined} />
          );
        })}
        {/* crosscheck → pool */}
        <path d={`M ${cx + 46} ${cy} L ${px - 104} ${cy}`} stroke={data ? (ok ? "var(--agree)" : "var(--refuse)") : "var(--line-2)"} strokeWidth={2.5}
          className={ok ? "flow" : undefined} strokeDasharray={data && !ok ? "3 9" : undefined} fill="none" />
        {data && !ok && (
          <g transform={`translate(${(cx + px - 58) / 2}, ${cy})`}>
            <circle r="13" fill="var(--panel)" stroke="var(--refuse)" strokeWidth="2" />
            <path d="M -5 -5 L 5 5 M 5 -5 L -5 5" stroke="var(--refuse)" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        )}

        {/* sources */}
        {ys.map((y, i) => {
          const r = readings[i];
          const name = r ? SOURCE_NAMES[r.oracle] ?? r.oracle.slice(0, 6) : "…";
          const col = r ? colorOf(r.status) : "var(--line-2)";
          return (
            <g key={i} transform={`translate(${sx - 120}, ${y - 34})`}>
              <rect width="240" height="68" rx="12" fill="var(--panel-2)" stroke={col} strokeOpacity={r ? 0.65 : 0.3} />
              <circle cx="20" cy="24" r="4.5" fill={col} />
              <text x="34" y="29" fill="var(--text)" fontSize="15" fontWeight="620">{name}</text>
              <text x="226" y="29" fill="var(--text-3)" fontSize="11.5" textAnchor="end">{r ? STATUS[r.status] : ""}</text>
              <text x="20" y="53" fill={r?.status === 4 ? "var(--refuse)" : "var(--text-2)"} fontSize="15" fontFamily="var(--mono)">
                {r && r.price > 0n ? `$${fmtPrice(r.price, feed.decimals)}` : r ? "—" : ""}
              </text>
              <text x="226" y="53" fill="var(--text-3)" fontSize="11.5" textAnchor="end">{r && r.timestamp > 0n ? age(r.timestamp) : ""}</text>
            </g>
          );
        })}

        {/* crosscheck node */}
        <g transform={`translate(${cx}, ${cy})`}>
          <circle r="58" fill={data ? (ok ? "var(--agree)" : "var(--refuse)") : "transparent"} opacity="0.16" filter="url(#glow)" />
          <circle r="46" fill="var(--panel)" stroke={data ? (ok ? "var(--agree)" : "var(--refuse)") : "var(--line-2)"} strokeWidth="2" />
          {data && ok && <path d="M -15 1 L -4 12 L 17 -11" fill="none" stroke="var(--agree)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />}
          {data && !ok && <path d="M -12 -12 L 12 12 M 12 -12 L -12 12" stroke="var(--refuse)" strokeWidth="4" strokeLinecap="round" />}
          <text y="76" textAnchor="middle" fill="var(--text)" fontSize="15" fontWeight="650">Crosscheck</text>
          <text y="95" textAnchor="middle" fill="var(--text-3)" fontSize="11.5">2 of {n} fresh · within {MAX_DEV_BPS / 100}%</text>
        </g>

        {/* pool node */}
        <g transform={`translate(${px - 100}, ${cy - 52})`}>
          <rect width="200" height="104" rx="14" fill="var(--panel-2)" stroke={data ? (ok ? "var(--agree)" : "var(--refuse)") : "var(--line-2)"} strokeOpacity="0.65" />
          <text x="18" y="30" fill="var(--text-3)" fontSize="11.5" letterSpacing="1.2">LENDING POOL</text>
          <text x="18" y="60" fill={data ? (ok ? "var(--agree)" : "var(--refuse)") : "var(--text-3)"} fontSize="19" fontWeight="680">
            {data ? (ok ? "Lends" : "Won't lend") : "…"}
          </text>
          <text x="18" y="84" fill="var(--text-2)" fontSize="13.5" fontFamily="var(--mono)">
            {data ? (ok ? `at $${fmtPrice(data.median, feed.decimals)}` : "no price given") : ""}
          </text>
        </g>
      </svg>

      <div className="pad" style={{ paddingTop: 4 }}>
        {err && <div className="note no small">Couldn't read the ledger just now ({err}). Retrying.</div>}
        <div className="row spread">
          <div className="verdict">
            <span className={`pill ${data ? (ok ? "ok" : "no") : "neutral"}`}>{data ? VERDICT[data.verdict] : "Reading…"}</span>
            {data && <span className="muted small">largest gap from the median: <b className="mono">{(Number(data.spread_bps) / 100).toFixed(2)}%</b> (limit {MAX_DEV_BPS / 100}%)</span>}
          </div>
          <span className="faint tiny">
            {feed.sub} · read from <a href={explorerContract(feed.contract)} target="_blank" rel="noreferrer">{feed.contract.slice(0, 6)}…</a>
            {at ? ` at ${at.toLocaleTimeString()}` : ""}
          </span>
        </div>
        {!compact && data && <Band data={data} dp={feed.decimals} />}
        {!compact && data && (
          <div style={{ overflowX: "auto", marginTop: 14 }}><table className="src-table">
            <thead><tr><th>Source</th><th>Price</th><th>Gap</th><th>Updated</th><th className="hide-s">Max age</th><th>Status</th></tr></thead>
            <tbody>
              {data.readings.map((r) => (
                <tr key={r.oracle}>
                  <td><a href={explorerContract(r.oracle)} target="_blank" rel="noreferrer">{SOURCE_NAMES[r.oracle] ?? r.oracle.slice(0, 6)}</a></td>
                  <td className="mono">{r.price > 0n ? `${fmtPrice(r.price, feed.decimals)}` : "—"}</td>
                  <td className="mono faint">{r.price > 0n && data.median > 0n ? `${((Number(r.price) - Number(data.median)) / Number(data.median) * 100).toFixed(2)}%` : "—"}</td>
                  <td>{r.timestamp > 0n ? age(r.timestamp) : "—"}</td>
                  <td className="hide-s faint">{HEARTBEAT[r.oracle] ? `${Math.round(HEARTBEAT[r.oracle] / 60).toLocaleString()} min` : "—"}</td>
                  <td><span className={`pill ${r.status === 0 ? "ok" : r.status === 4 ? "no" : "warn"}`}>{STATUS[r.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
    </div>
  );
}

/** Where each source sits against the ±2% band around the median. */
function Band({ data, dp }: { data: Check; dp: number }) {
  const med = Number(data.median);
  const pts = data.readings.filter((r) => r.price > 0n).map((r) => ({ r, d: med > 0 ? (Number(r.price) - med) / med : 0 }));
  if (!med || pts.length === 0) {
    return <div className="note warn small" style={{ marginTop: 14 }}>No fresh median, so there is no band to draw. The pool gets no price.</div>;
  }
  const R = 0.04; // the axis shows ±4%
  const W = 860, x = (d: number) => 20 + ((Math.max(-R, Math.min(R, d)) + R) / (2 * R)) * (W - 40);
  return (
    <svg viewBox={`0 -22 ${W} 98`} style={{ width: "100%", marginTop: 16 }} role="img" aria-label="Each source's distance from the median">
      <rect x={x(-0.02)} y="18" width={x(0.02) - x(-0.02)} height="22" rx="5" fill="var(--agree-dim)" />
      <line x1="20" x2={W - 20} y1="29" y2="29" stroke="var(--line-2)" />
      <line x1={x(0)} x2={x(0)} y1="12" y2="46" stroke="var(--agree)" strokeWidth="1.5" />
      {[-0.04, -0.02, 0, 0.02, 0.04].map((t) => (
        <text key={t} x={x(t)} y="66" fontSize="11" fill="var(--text-3)" textAnchor="middle">{t === 0 ? `median $${fmtPrice(data.median, dp)}` : `${t > 0 ? "+" : ""}${t * 100}%`}</text>
      ))}
      {pts.map(({ r, d }, i) => {
        const off = Math.abs(d) > R;
        const col = r.status === 0 ? "var(--agree)" : r.status === 4 ? "var(--refuse)" : "var(--stale)";
        return (
          <g key={r.oracle} transform={`translate(${x(d)}, 29)`}>
            <circle r="6.5" fill={col} stroke="var(--panel)" strokeWidth="2" />
            <text y={[-13, 25, -28][i % 3]} fontSize="11" fill={col} textAnchor="middle">
              {(SOURCE_NAMES[r.oracle] ?? "").split(" ")[0]}{off ? ` ${d > 0 ? "→" : "←"} ${(Number(r.price) / med).toFixed(d > 0 ? 0 : 3)}×` : ""}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
