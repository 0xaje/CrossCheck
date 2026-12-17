import { useEffect, useState } from "react";
import { EVIDENCE, RELATED_RECEIPTS, type Ev } from "../lib/evidence";
import { NETWORK, REPO, explorerTx } from "../lib/config";

const all = EVIDENCE.flatMap((group) => group.items);

type Seen = { state: "loading" } | { state: "found"; ok: boolean; ledger: number; at: string } | { state: "missing" } | { state: "error" };

export default function Evidence() {
  const [seen, setSeen] = useState<Record<string, Seen>>({});
  useEffect(() => {
    const controller = new AbortController();
    all.forEach(async (e, i) => {
      await new Promise((r) => setTimeout(r, i * 120)); // be gentle with the public API
      if (controller.signal.aborted) return;
      try {
        const r = await fetch(`${NETWORK.horizonUrl}/transactions/${e.hash}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
        });
        if (controller.signal.aborted) return;
        if (r.status === 404) return setSeen((s) => ({ ...s, [e.hash]: { state: "missing" } }));
        if (!r.ok) throw new Error("Horizon request failed");
        const j = await r.json();
        if (controller.signal.aborted) return;
        if (j.hash !== e.hash || typeof j.successful !== "boolean" ||
            !Number.isInteger(j.ledger) || typeof j.created_at !== "string" ||
            !Number.isFinite(Date.parse(j.created_at))) {
          throw new Error("Invalid Horizon transaction");
        }
        setSeen((s) => ({ ...s, [e.hash]: { state: "found", ok: j.successful, ledger: j.ledger, at: j.created_at } }));
      } catch { if (!controller.signal.aborted) setSeen((s) => ({ ...s, [e.hash]: { state: "error" } })); }
    });
    return () => controller.abort();
  }, []);

  const completed = Object.keys(seen).length;
  const matching = all.filter((e) => {
    const receipt = seen[e.hash];
    return receipt?.state === "found" && receipt.ok === (e.expect === "success");
  }).length;
  const unavailable = Object.values(seen).filter((s) => s.state === "error" || s.state === "missing").length;
  const mismatched = completed - matching - unavailable;

  return (
    <div className="wrap">
      <div className="page-hero">
        <div className="eyebrow">Evidence</div>
        <h1>Testnet transaction <em>receipts.</em></h1>
        <p className="lead">
          These {all.length} selected receipts link to the testnet ledger. Horizon confirms each transaction's recorded success or failure.
          This badge is this page's own check, which anyone can repeat with Horizon (see below). It confirms the outcome
          (succeeded or failed), not the meaning of each receipt. The &quot;Shows / Does not show&quot; lines say what each receipt supports.
          Open a receipt to inspect the operation, token movements and other effects.
        </p>
        <div className="row" style={{ marginTop: 22, flexWrap: "wrap" }}>
          <span className={`pill ${matching === all.length ? "ok" : "neutral"}`}>
            {completed < all.length ? <><span className="spin" /> Checked {completed}/{all.length} receipts…</> : `${matching} of ${all.length} outcomes match`}
          </span>
          {mismatched > 0 && <span className="pill warn">{mismatched} unexpected {mismatched === 1 ? "outcome" : "outcomes"}</span>}
          {unavailable > 0 && <span className="pill warn">{unavailable} unavailable</span>}
          <span className="faint small">Live from Stellar Horizon on testnet</span>
          <span className="faint small" style={{ overflowWrap: "anywhere" }}>
            Reproduce: curl https://horizon-testnet.stellar.org/transactions/&lt;hash&gt; → check &quot;successful&quot;
          </span>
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

      <section style={{ padding: "18px 0" }}>
        <div className="panel pad">
          <h3>Related repayment and withdrawal receipts</h3>
          <p className="muted small" style={{ marginTop: 6, marginBottom: 8 }}>
            These complete the repayment and withdrawal record. The outcome badge above covers the {all.length} selected receipts.
          </p>
          {RELATED_RECEIPTS.map((e) => <Row key={e.hash} e={e} />)}
        </div>
      </section>

      <section style={{ paddingTop: 18 }}>
        <div className="note">
          The full record includes additional transactions, contract IDs, build hashes, test results and reproduction steps in{" "}
          <a href={`${REPO}/blob/main/docs/EVIDENCE.md`} target="_blank" rel="noreferrer">docs/EVIDENCE.md</a>.
          {" "}The <a href={`${REPO}/tree/main/docs/evidence-archive`}>offline archive</a> stores the full set of cited transactions.
        </div>
      </section>
    </div>
  );
}

function Row({ e, s }: { e: Ev; s?: Seen }) {
  const want = e.expect === "success";
  let badge;
  if (!s) badge = <span className="pill neutral">Related receipt</span>;
  else if (s.state === "loading") badge = <span className="pill neutral"><span className="spin" /> checking</span>;
  else if (s.state === "found" && s.ok === want) badge = <span className={`pill ${want ? "ok" : "no"}`}>{want ? "✓ On ledger: succeeded" : "✓ On ledger: failed, as claimed"}</span>;
  else if (s.state === "found") badge = <span className="pill warn">On ledger, but {s.ok ? "succeeded" : "failed"}</span>;
  else if (s.state === "missing") badge = <span className="pill warn">Not found</span>;
  else badge = <span className="pill neutral">Couldn't check</span>;
  return (
    <div className="ev-row">
      <div>
        <div>{e.what}</div>
        {e.shows && <div className="muted small" style={{ marginTop: 2 }}>Shows: {e.shows}</div>}
        {e.notShows && <div className="faint tiny" style={{ marginTop: 2 }}>Does not show: {e.notShows}</div>}
        {s?.state === "found" && (
          <div className="faint tiny" style={{ marginTop: 2 }}>
            ledger <span className="mono">{s.ledger.toLocaleString()}</span> · {new Date(s.at).toUTCString().replace(" GMT", " UTC")}
          </div>
        )}
      </div>
      {badge}
      <a className="mono small" href={explorerTx(e.hash)} target="_blank" rel="noreferrer">{e.hash.slice(0, 8)}… ↗</a>
    </div>
  );
}
