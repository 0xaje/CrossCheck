// The price ticket: Crosscheck's live verdict for one asset, printed like a receipt.
// Every number on it comes from one free read of `check` on the current testnet ledger.
import { useState } from "react";
import { C, FEEDS, MAX_DEV_BPS, SOURCE_NAMES, explorerContract, explorerTx } from "../lib/config";
import { fmtPrice } from "../lib/chain";
import { age, useCheck, useTx } from "../lib/live";

const STATUS = ["Fresh", "No price", "Stale", "Invalid", "Outlier"];
const VERDICT = ["Prices agree", "Too few fresh sources", "Sources disagree"];

export function Stamp({ tone, label, size = 112 }: { tone: "agree" | "refuse" | "wait"; label: string; size?: number }) {
  const id = `ring-${label.replace(/\W/g, "")}`;
  return (
    <div className={`stamp ${tone}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <defs><path id={id} d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" /></defs>
        <circle cx="60" cy="60" r="57" className="stamp-bg" />
        <g className="stamp-ring">
          <text><textPath href={`#${id}`}>{label}</textPath></text>
        </g>
        <circle cx="60" cy="60" r="31" className="stamp-core" />
        {tone === "agree" && <path d="M46 61 l9 9 l19 -20" className="stamp-mark" />}
        {tone === "refuse" && <path d="M49 49 L71 71 M71 49 L49 71" className="stamp-mark" />}
        {tone === "wait" && <circle cx="60" cy="60" r="4" className="stamp-dot" />}
      </svg>
    </div>
  );
}

export default function Ticket({ initial = "btc", only, wide }: { initial?: string; only?: string[]; wide?: boolean }) {
  const [feedId, setFeedId] = useState(initial);
  const { feed, data, ledger, at, err } = useCheck(feedId);
  const ok = data?.verdict === 0;
  const tone = !data ? "wait" : ok ? "agree" : "refuse";
  const feeds = only ? FEEDS.filter((f) => only.includes(f.id)) : FEEDS;
  // Sources that were fresh but outvoted by the agreeing majority.
  const outvoted = ok ? data!.readings.filter((r) => r.status === 4).length : 0;

  return (
    <article className={`ticket ${tone} ${wide ? "wide" : ""}`} aria-live="polite">
      <header className="t-head">
        <div className="chips" role="group" aria-label="Asset">
          {feeds.map((f) => (
            <button key={f.id} type="button" aria-pressed={f.id === feedId} className={`chip ${f.id === feedId ? "on" : ""}`} onClick={() => setFeedId(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      </header>

      <div className="t-body">
      <div className="t-main">
        <div className="kicker">{feed.sub} · price for the pool</div>
        <div className={`t-price ${data ? "" : "loading"}`}>
          {data ? (ok ? `$${fmtPrice(data.median, feed.decimals)}` : "No price") : "Reading…"}
        </div>
        <div className="t-verdict">
          <span className={`tag ${tone}`}>{data ? VERDICT[data.verdict] : "Asking every source"}</span>
          {outvoted > 0 && <span className="tag refuse">{outvoted} outvoted</span>}
          {data && <span className="dim">largest gap <b className="mono">{(Number(data.spread_bps) / 100).toFixed(2)}%</b> · limit {MAX_DEV_BPS / 100}%</span>}
        </div>
      </div>

      <div className="perf" aria-hidden="true" />

      <ul className="t-rows">
        {(data?.readings ?? Array.from({ length: 3 }, () => null)).map((r, i) => (
          <li key={r?.oracle ?? i} className={r ? `s${r.status}` : "ghost"}>
            <span className="sdot" />
            <span className="sname">{r ? SOURCE_NAMES[r.oracle] ?? `${r.oracle.slice(0, 6)}…` : "·····"}</span>
            <span className="sprice mono">{r ? (r.price > 0n ? `$${fmtPrice(r.price, feed.decimals)}` : "—") : ""}</span>
            <span className="sage">{r && r.timestamp > 0n ? age(r.timestamp) : ""}</span>
            <span className="sstat">{r ? STATUS[r.status] : ""}</span>
          </li>
        ))}
      </ul>
      </div>

      <footer className="t-foot">
        {err ? <span className="refuse-ink">Couldn't read the ledger just now. Retrying.</span> : (
          <>
            <span className="t-live"><i className="ping" />{ledger ? <>Live · ledger <span className="mono">{ledger.toLocaleString()}</span></> : "Connecting to testnet…"}</span>
            <span>read from <a href={explorerContract(feed.contract)} target="_blank" rel="noreferrer" className="mono">{feed.contract.slice(0, 6)}…{feed.contract.slice(-4)}</a>{at ? ` at ${at.toLocaleTimeString()}` : ""}</span>
          </>
        )}
      </footer>

      {/* every live feed has 3 sources and min_sources 2 (read from `feed`): a majority of the fresh ones must agree */}
      <Stamp tone={tone} label={`CROSSCHECKED · ${outvoted ? `${data!.readings.length - outvoted} OF ${data!.readings.length} AGREE` : "MAJORITY AGREES"} · WITHIN 2% · `} />
    </article>
  );
}

/** A receipt for one recorded transaction, looked up on the ledger as it is shown. */
export function Receipt({ hash, title, lines, expect, inline }: { hash: string; title: string; lines: [string, string][]; expect: "success" | "failed"; inline?: boolean }) {
  const seen = useTx(hash);
  const match = seen && seen.ok === (expect === "success");
  return (
    <a className={`receipt ${inline ? "inline" : ""}`} href={explorerTx(hash)} target="_blank" rel="noreferrer">
      <div className="r-top">
        <span className="kicker">{title}</span>
        <span className={`tag ${expect === "failed" ? "refuse" : "agree"}`}>{expect === "failed" ? "Refused" : "Lent"}</span>
      </div>
      <dl>
        {lines.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd className="mono">{v}</dd></div>))}
      </dl>
      <div className="r-foot mono">
        <span>{hash.slice(0, 10)}… ↗</span>
        <span className={match ? "ok" : ""}>{seen === undefined ? "checking the ledger…" : match ? `✓ on ledger ${seen!.ledger.toLocaleString()}` : seen ? "ledger differs" : "couldn't check"}</span>
      </div>
    </a>
  );
}
