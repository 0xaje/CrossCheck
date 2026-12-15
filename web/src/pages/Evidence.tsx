import { useEffect, useState } from "react";
import { EVIDENCE, Ev } from "../lib/evidence";
import { NETWORK, REPO, explorerTx } from "../lib/config";

type Seen = { state: "loading" } | { state: "found"; ok: boolean; ledger: number; at: string } | { state: "missing" } | { state: "error" };

export default function Evidence() {
  const [seen, setSeen] = useState<Record<string, Seen>>({});
  useEffect(() => {
    let live = true;
    const all = EVIDENCE.flatMap((g) => g.items);
    all.forEach(async (e, i) => {
      await new Promise((r) => setTimeout(r, i * 120)); // be gentle with the public API
      try {
        const r = await fetch(`${NETWORK.horizonUrl}/transactions/${e.hash}`);
        if (!live) return;
        if (r.status === 404) return setSeen((s) => ({ ...s, [e.hash]: { state: "missing" } }));
        const j = await r.json();
        setSeen((s) => ({ ...s, [e.hash]: { state: "found", ok: j.successful, ledger: j.ledger, at: j.created_at } }));
      } catch { if (live) setSeen((s) => ({ ...s, [e.hash]: { state: "error" } })); }
    });
    return () => { live = false; };
  }, []);

  const all = EVIDENCE.flatMap((g) => g.items);
  const checked = all.filter((e) => seen[e.hash]?.state === "found");
  const matching = checked.filter((e) => { const s = seen[e.hash] as { ok: boolean }; return s.ok === (e.expect === "success"); });

  return (
    <div className="wrap">
      <div className="hero" style={{ paddingBottom: 20 }}>
        <div className="eyebrow">Evidence</div>
        <h1 style={{ marginTop: 12, fontSize: "clamp(2rem,4vw,3rem)" }}>Every claim is a transaction</h1>
        <p className="lead">
          No mock-ups and no simulations behind a claim. Each line below links to a real testnet transaction, and this page checks it
          against the ledger right now. Refusals were sent anyway, so the network recorded them as failed, with the reason.
        </p>
        <div className="row" style={{ marginTop: 22 }}>
          <span className={`pill ${checked.length === all.length && matching.length === all.length ? "ok" : "neutral"}`}>
            {checked.length < all.length ? <><span className="spin" /> Checking {checked.length}/{all.length} on the ledger…</> : `${matching.length} of ${all.length} match the ledger`}
          </span>
          <span className="faint small">Source: Stellar Horizon (testnet), read live.</span>
        </div>
      </div>

      {EVIDENCE.map((g) => (
        <section key={g.title} style={{ padding: "18px 0" }}>
          <div className="panel pad">
            <h3>{g.title}</h3>
            <p className="muted small" style={{ marginTop: 6, marginBottom: 8 }}>{g.note}</p>
            {g.items.map((e) => <Row key={e.hash} e={e} s={seen[e.hash] ?? { state: "loading" }} />)}
          </div>
        </section>
      ))}

      <section style={{ paddingTop: 18 }}>
        <div className="note">
          The full record (87 transactions, contract IDs, build hashes, test results and how to reproduce each step) is in{" "}
          <a href={`${REPO}/blob/main/docs/EVIDENCE.md`} target="_blank" rel="noreferrer">docs/EVIDENCE.md</a>.
          Failed transactions were built with the official Stellar JS SDK without the wallet's pre-send check (<code>scripts/evidence/</code>).
        </div>
      </section>
    </div>
  );
}

function Row({ e, s }: { e: Ev; s: Seen }) {
  const want = e.expect === "success";
  let badge;
  if (s.state === "loading") badge = <span className="pill neutral"><span className="spin" /> checking</span>;
  else if (s.state === "found" && s.ok === want) badge = <span className={`pill ${want ? "ok" : "no"}`}>{want ? "✓ On ledger: succeeded" : "✓ On ledger: failed, as claimed"}</span>;
  else if (s.state === "found") badge = <span className="pill warn">On ledger, but {s.ok ? "succeeded" : "failed"}</span>;
  else if (s.state === "missing") badge = <span className="pill warn">Not found</span>;
  else badge = <span className="pill neutral">Couldn't check</span>;
  return (
    <div className="ev-row">
      <div>
        <div>{e.what}</div>
        <div className="faint tiny" style={{ marginTop: 2 }}>
          {s.state === "found" ? <>ledger <span className="mono">{s.ledger.toLocaleString()}</span> · {new Date(s.at).toUTCString().replace(" GMT", " UTC")}</> : " "}
        </div>
      </div>
      {badge}
      <a className="mono small" href={explorerTx(e.hash)} target="_blank" rel="noreferrer">{e.hash.slice(0, 8)}… ↗</a>
    </div>
  );
}
