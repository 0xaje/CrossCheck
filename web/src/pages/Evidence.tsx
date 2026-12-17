import { useEffect, useState } from "react";
import { EVIDENCE, RELATED_RECEIPTS, type Ev } from "../lib/evidence";
import { NETWORK, REPO, explorerTx } from "../lib/config";

const all = EVIDENCE.flatMap((group) => group.items);
const retryDelays = [500, 1_000, 2_000];
const concurrentChecks = 4;

type Seen = { state: "loading" } | { state: "found"; ok: boolean; ledger: number; at: string } | { state: "missing" } | { state: "error" };

function waitForRetry(delay: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(finish, delay);
    signal.addEventListener("abort", finish, { once: true });
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    }
  });
}

async function checkReceipt(e: Ev, signal: AbortSignal): Promise<Seen> {
  for (let attempt = 0; attempt <= retryDelays.length && !signal.aborted; attempt++) {
    const timeout = AbortSignal.timeout(15_000);
    try {
      const response = await fetch(`${NETWORK.horizonUrl}/transactions/${e.hash}`, {
        signal: AbortSignal.any([signal, timeout]),
      });
      if (response.status === 404) return { state: "missing" };
      if (response.ok) {
        const tx = await response.json();
        if (tx?.hash !== e.hash || typeof tx.successful !== "boolean" ||
            !Number.isInteger(tx.ledger) || typeof tx.created_at !== "string" ||
            !Number.isFinite(Date.parse(tx.created_at))) {
          return { state: "error" };
        }
        return { state: "found", ok: tx.successful, ledger: tx.ledger, at: tx.created_at };
      }
      if (response.status !== 429 && response.status < 500) return { state: "error" };
    } catch (error) {
      if (signal.aborted || (!timeout.aborted && !(error instanceof TypeError))) break;
    }
    if (attempt < retryDelays.length) await waitForRetry(retryDelays[attempt], signal);
  }
  return { state: "error" };
}

export default function Evidence() {
  const [seen, setSeen] = useState<Record<string, Seen>>({});
  const [batch, setBatch] = useState(all);
  useEffect(() => {
    const controller = new AbortController();
    let next = 0;
    const work = async () => {
      while (!controller.signal.aborted && next < batch.length) {
        const receipt = batch[next++];
        const result = await checkReceipt(receipt, controller.signal);
        if (!controller.signal.aborted) setSeen((s) => ({ ...s, [receipt.hash]: result }));
      }
    };
    for (let i = 0; i < Math.min(concurrentChecks, batch.length); i++) void work();
    return () => controller.abort();
  }, [batch]);

  const done = all.filter((e) => seen[e.hash] && seen[e.hash].state !== "loading").length;
  const checking = done < all.length;
  const matching = all.filter((e) => {
    const receipt = seen[e.hash];
    return receipt?.state === "found" && receipt.ok === (e.expect === "success");
  }).length;
  const mismatched = all.filter((e) => {
    const receipt = seen[e.hash];
    return receipt?.state === "found" && receipt.ok !== (e.expect === "success");
  }).length;
  const unchecked = all.filter((e) => seen[e.hash]?.state === "error" || seen[e.hash]?.state === "missing");
  const retryable = unchecked.filter((e) => seen[e.hash]?.state === "error");

  function retryUnchecked() {
    setSeen((previous) => {
      const next = { ...previous };
      for (const receipt of retryable) next[receipt.hash] = { state: "loading" };
      return next;
    });
    setBatch(retryable);
  }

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
          <span className="row" role="status">
            {checking ? (
              <span className="pill neutral"><span className="spin" aria-hidden="true" /> Checking {done}/{all.length} receipts…</span>
            ) : (
              <>
                {matching === all.length && <span className="pill ok">{all.length} of {all.length} verified on Horizon</span>}
                {unchecked.length > 0 && (
                  <span className="pill neutral" style={{ whiteSpace: "normal" }}>
                    {matching} of {all.length} verified on Horizon · {unchecked.length} not yet checked
                  </span>
                )}
                {mismatched > 0 && <span className="pill warn">{mismatched} unexpected {mismatched === 1 ? "outcome" : "outcomes"}</span>}
              </>
            )}
          </span>
          {!checking && retryable.length > 0 && <button className="btn small" onClick={retryUnchecked}>Retry</button>}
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
  const unexpected = s?.state === "found" && s.ok !== want;
  let badge;
  if (!s) badge = <span className="pill neutral">Related receipt</span>;
  else if (s.state === "loading") badge = <span className="pill neutral"><span className="spin" /> checking</span>;
  else if (s.state === "found" && s.ok === want) badge = <span className={`pill ${want ? "ok" : "no"}`}>{want ? "✓ On ledger: succeeded" : "✓ On ledger: failed, as claimed"}</span>;
  else if (s.state === "found") badge = <span className="pill warn">On ledger, but {s.ok ? "succeeded" : "failed"}</span>;
  else if (s.state === "missing") badge = <span className="pill neutral">Not found</span>;
  else badge = <span className="pill neutral">Couldn't check</span>;
  return (
    <div className="ev-row" style={unexpected ? { background: "var(--stale-soft)" } : undefined}>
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
