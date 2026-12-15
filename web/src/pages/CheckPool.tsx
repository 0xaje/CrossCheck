// Check a pool: read-only. Where does each asset's price come from, would independent sources agree today,
// and could the collateral actually be sold? Mainnet pools are read live; nothing is signed or sent.
import { useEffect, useState } from "react";
import { AssetRow, KNOWN, Net, PRESETS, PoolReport, STATUS, checkPool } from "../lib/pools";
import { age } from "../lib/live";

const explorer = (net: Net, kind: "contract", id: string) => `https://stellar.expert/explorer/${net === "mainnet" ? "public" : "testnet"}/${kind}/${id}`;
const usd = (n: number) => n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(n < 10 ? 2 : 0)}`;
const amt = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : n.toFixed(n < 10 ? 2 : 0);
const px = (n: number | null) => (n === null ? "—" : n >= 100 ? `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : n >= 0.01 ? `$${n.toFixed(4)}` : `$${n.toPrecision(3)}`);

function params() {
  const q = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
  return { net: (q.get("net") as Net) || "mainnet", pool: q.get("pool") || PRESETS[0].id };
}

export default function CheckPool() {
  const init = params();
  const [net, setNet] = useState<Net>(init.net);
  const [input, setInput] = useState(init.pool);
  const [report, setReport] = useState<PoolReport | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async (n: Net, id: string) => {
    id = id.trim();
    if (!/^C[A-Z2-7]{55}$/.test(id)) { setErr("That isn't a contract address (it should start with C and be 56 characters)."); return; }
    setNet(n); setInput(id); setErr(null); setReport(null); setBusy("Starting");
    window.history.replaceState(null, "", `#/check?net=${n}&pool=${id}`);
    try { setReport(await checkPool(n, id, setBusy, setReport)); }
    catch (e) { setErr(`Couldn't read a Blend pool at that address on ${n}. ${String((e as Error).message ?? e).slice(0, 140)}`); }
    finally { setBusy(null); }
  };
  useEffect(() => { run(init.net, init.pool); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const preset = PRESETS.find((p) => p.id === report?.id);
  return (
    <div className="wrap">
      <div className="page-hero">
        <div className="eyebrow">Check a pool · read-only</div>
        <h1>Where does your pool get its <em>prices?</em></h1>
        <p className="lead">
          Pick a Blend lending pool, or paste any Blend v2 pool address. We read where each asset's price comes from, ask independent sources
          for a second opinion, and measure how much collateral the Stellar DEX could actually absorb. Live from the ledger. Nothing is signed.
        </p>
      </div>

      <div className="panel pad stack">
        <div className="row" style={{ gap: 8 }}>
          <span className="faint small" style={{ minWidth: 92 }}>Mainnet</span>
          {PRESETS.filter((p) => p.net === "mainnet").map((p) => (
            <button key={p.id} className={`tab ${report?.id === p.id ? "on" : ""}`} onClick={() => run(p.net, p.id)} disabled={!!busy}>{p.name}</button>
          ))}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="faint small" style={{ minWidth: 92 }}>Testnet</span>
          {PRESETS.filter((p) => p.net === "testnet").map((p) => (
            <button key={p.id} className={`tab ${report?.id === p.id ? "on" : ""}`} onClick={() => run(p.net, p.id)} disabled={!!busy}>{p.name}</button>
          ))}
        </div>
        <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); run(net, input); }}>
          <select className="tab" value={net} onChange={(e) => setNet(e.target.value as Net)} aria-label="Network">
            <option value="mainnet">Mainnet</option><option value="testnet">Testnet</option>
          </select>
          <input className="tab mono" style={{ flex: 1, minWidth: 260, textAlign: "left" }} value={input} onChange={(e) => setInput(e.target.value)}
            placeholder="Blend v2 pool address (C…)" aria-label="Pool address" spellCheck={false} />
          <button className="btn primary small" disabled={!!busy}>Check pool</button>
        </form>
      </div>

      {busy && <div className="note small" style={{ marginTop: 16 }} role="status"><span className="spin" /> {busy}…{report && !report.complete ? ` ${report.assets.length} of ${report.assetCount} read` : " (each asset is read from several sources)"}</div>}
      {err && <div className="note no small" style={{ marginTop: 16 }}>{err}</div>}
      {report && <Report r={report} title={preset?.name ?? "Blend pool"} />}

      <section style={{ paddingTop: 28 }}>
        <div className="note small">
          <b>How this is measured.</b> Pool settings, reserves and prices are read with free contract calls through Stellar RPC
          (mainnet: providers listed on Stellar's docs). Second opinions on mainnet come from Reflector (Stellar DEX; CEXs &amp; DEXs) and RedStone,
          the public oracles on Stellar's oracle-providers page. "Crosscheck today" applies Crosscheck's rule to those prices: at least 2 fresh, all within 2% of their median.
          DEX depth asks Horizon for the best path to sell 10% of what lenders supplied (at least $1,000) into USDC; it sees the Stellar DEX order books and classic
          liquidity pools only, not Soroban AMMs or exchanges, so real depth may be larger. Mainnet results are research: Crosscheck itself runs on testnet only.
        </div>
      </section>
    </div>
  );
}

// Crosscheck v1 and v2 (deployments/testnet.env): live, kept as a record, built from earlier commits.
const EARLIER = ["CCHCWJM2KBPC2JPNBG4I7LJYX6ZQODK2IR5AUDSBUOWG3PDEPCPXAGUO", "CDS5XO4H5AW2TUS3ODDWWZKTI6SS3KJ7PIIW2QI5J4RJIYJM6PABOSPM"];

function Report({ r, title }: { r: PoolReport; title: string }) {
  const [label, tone] = STATUS[r.status] ?? [`Status ${r.status}`, "warn"];
  const single = r.assets.filter((a) => !a.crosschecked).length;
  const collateral = r.assets.filter((a) => a.cFactor > 0);
  const lost = r.assets.filter((a) => a.bRate < 0.999);
  const kind = r.oracleKind === "crosscheck" ? "Crosscheck: several sources per asset" : r.oracleKind === "aggregator" ? "Blend oracle aggregator: routes each asset to one oracle" : "A single oracle contract";
  return (
    <section style={{ paddingTop: 24 }}>
      <div className="panel pad">
        <div className="row spread">
          <div>
            <div className="row" style={{ gap: 8 }}>
              <h2 style={{ fontSize: "2.2rem" }}>{title}</h2>
              <span className={`pill ${r.net === "mainnet" ? "warn" : "neutral"}`}>{r.net === "mainnet" ? "Mainnet · read-only" : "Testnet"}</span>
              <span className={`pill ${tone}`}>{label}</span>
            </div>
            <div className="faint small" style={{ marginTop: 6 }}>
              <a className="mono" href={explorer(r.net, "contract", r.id)} target="_blank" rel="noreferrer">{r.id.slice(0, 8)}…{r.id.slice(-4)}</a> · read {r.readAt.toLocaleTimeString()}
            </div>
          </div>
        </div>
        <div className="grid g3" style={{ marginTop: 20 }}>
          <div className={`side ${!r.complete ? "" : single ? "bad" : "good"}`}>
            <div className="faint tiny">PRICE SOURCES</div>
            <div className="stat"><div className="v" style={{ color: !r.complete ? undefined : single ? "var(--refuse)" : "var(--agree)" }}>{!r.complete ? "…" : single ? `${single} of ${r.assets.length}` : `${r.assets.length} of ${r.assets.length}`}</div></div>
            <div className="muted small">{!r.complete ? `reading ${r.assetCount} assets` : single ? "assets priced by a single source" : "assets crosschecked by several sources"}</div>
          </div>
          <div className="side">
            <div className="faint tiny">PRICE CONTRACT</div>
            <div style={{ marginTop: 6 }}><a className="mono small" href={explorer(r.net, "contract", r.oracle)} target="_blank" rel="noreferrer">{r.oracle.slice(0, 8)}…</a></div>
            <div className="muted small" style={{ marginTop: 4 }}>{kind}{r.maxAge ? `; max age ${r.maxAge / 60} min` : ""}; base {r.base}</div>
            {r.oracleCode.build === "crosscheck" ? (
              <div className="small" style={{ marginTop: 8 }}><a className="pill ok" href="#/developers/verified" title={`Code hash ${r.oracleCode.hash}`}>✓ Verified source: Crosscheck's published code</a></div>
            ) : r.oracleKind === "crosscheck" ? (
              <div className="small" style={{ marginTop: 8 }}><span className="pill warn" title={r.oracleCode.hash ?? ""}>{EARLIER.includes(r.oracle) ? "An earlier Crosscheck version, built from earlier code (kept as a record)" : "Answers like a Crosscheck, but its code is not this repository's build"}</span></div>
            ) : null}
          </div>
          <div className="side">
            <div className="faint tiny">USED AS COLLATERAL</div>
            <div className="stat"><div className="v">{r.complete ? collateral.length : "…"}</div></div>
            <div className="muted small">{collateral.map((a) => a.symbol).join(", ") || "none"}{lost.length ? ` · lenders' share value below 1.0 in ${lost.map((a) => a.symbol).join(", ")}` : ""}</div>
          </div>
        </div>
      </div>
      <div className="stack" style={{ marginTop: 16 }}>
        {r.assets.map((a) => <AssetCard key={a.address} a={a} net={r.net} />)}
        {Array.from({ length: r.assetCount - r.assets.length }, (_, i) => (
          <div key={`wait-${i}`} className="panel pad faint small" aria-hidden="true"><span className="spin" /> Reading an asset from its sources…</div>
        ))}
      </div>
    </section>
  );
}

function AssetCard({ a, net }: { a: AssetRow; net: Net }) {
  const v = a.verdict === "agree" ? ["Would agree", "ok"] : a.verdict === "disagree" ? ["Would refuse: sources disagree", "no"] : ["Would refuse: too few fresh sources", "warn"];
  const d = a.depth;
  return (
    <div className="panel pad">
      <div className="row spread">
        <div className="row" style={{ gap: 10 }}>
          <h3 style={{ fontSize: "1.2rem" }}>{a.symbol}</h3>
          <span className={`pill ${a.crosschecked ? "ok" : "no"}`}>{a.crosschecked ? `Crosschecked · ${a.sources.length} sources` : "Single source"}</span>
          {a.cFactor > 0 ? <span className="pill neutral">Collateral · {Math.round(a.cFactor * 100)}%</span> : <span className="pill neutral">Not collateral</span>}
        </div>
        <span className="mono">{px(a.poolPrice)} <span className="faint small">{a.poolPriceTs ? age(a.poolPriceTs) : ""}</span></span>
      </div>

      <div className="grid g3" style={{ marginTop: 14, gap: 18 }}>
        <div>
          <div className="faint tiny">THE POOL'S PRICE COMES FROM</div>
          <div style={{ marginTop: 6 }}>
            {a.sources.map((s) => <div key={s} className="small"><a href={explorer(net, "contract", s)} target="_blank" rel="noreferrer">{KNOWN[s]?.name ?? `${s.slice(0, 8)}…`}</a></div>)}
          </div>
          <div className="faint tiny" style={{ marginTop: 10 }}>LENDERS SUPPLIED</div>
          <div className="small mono">{amt(a.supplied)} {a.symbol}{a.poolPrice ? ` (${usd(a.supplied * a.poolPrice)})` : ""} · borrowed {amt(a.borrowed)}</div>
          {a.bRate < 0.999 && <div className="small" style={{ color: "var(--refuse)", marginTop: 4 }}>Lenders' share value {a.bRate.toFixed(2)}× (below 1.0: deposits lost value)</div>}
        </div>
        <div>
          <div className="faint tiny">SECOND OPINIONS (USD)</div>
          <table className="src-table" style={{ marginTop: 4 }}>
            <tbody>
              {a.quotes.map((q) => {
                const gap = q.usd && a.poolPrice ? ((q.usd - a.poolPrice) / a.poolPrice) * 100 : null;
                return (
                  <tr key={q.source}>
                    <td style={{ padding: "5px 6px 5px 0" }} className="small">{q.name}{q.mine && a.sources.length === 1 ? <span className="faint"> (pool's)</span> : ""}</td>
                    <td style={{ padding: 5 }} className="mono small">{q.usd ? px(q.usd) : <span className="faint">not listed</span>}</td>
                    <td style={{ padding: 5 }} className="mono small faint">{gap !== null && !(q.mine && a.sources.length === 1) ? `${gap >= 0 ? "+" : ""}${gap.toFixed(2)}%` : ""}{q.usd && !q.fresh ? " old" : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div>
          <div className="faint tiny">CROSSCHECK TODAY</div>
          <div style={{ marginTop: 6 }}><span className={`pill ${v[1]}`}>{v[0]}</span></div>
          <div className="faint small" style={{ marginTop: 4 }}>{a.spreadPct !== null ? `largest gap from median ${a.spreadPct.toFixed(2)}% (limit 2%)` : "needs 2 fresh prices"}</div>
          <div className="faint tiny" style={{ marginTop: 12 }}>CAN THE DEX ABSORB IT?</div>
          <div className="small" style={{ marginTop: 4 }}>
            {net === "testnet" ? <span className="faint">Test tokens have no real market.</span>
              : d === "none" ? <span className="faint">USDC is the quote asset.</span>
              : d === null ? <span className="faint">No DEX quote.</span>
              : <>Selling <span className="mono">{amt(d.sold)} {a.symbol}</span> {a.poolPrice ? `(${usd(d.sold * a.poolPrice)})` : ""} returns <span className="mono">{usd(d.got)}</span>:{" "}
                  <b style={{ color: d.slipPct > 5 ? "var(--refuse)" : d.slipPct > 1 ? "var(--stale)" : "var(--agree)" }}>{d.slipPct > 0 ? "−" : "+"}{Math.abs(d.slipPct).toFixed(1)}%</b></>}
          </div>
        </div>
      </div>
    </div>
  );
}
