// Step 0 of "Launch a protected pool": choose assets and settings, and see the verdict each asset would get right now.
// The preview reads every chosen source from the ledger (free, nothing signed) and applies Crosscheck's rule (lib/verdict.ts).
import { useEffect, useState } from "react";
import { fmtPrice } from "../lib/chain";
import {
  type AssetPlan, type AssetPreview, type Plan, BANDS, CATALOG, C_FACTORS, DELAYS, HEARTBEATS, SOURCES, SUGGESTED_HEARTBEAT,
  catalog, chosenAssets, chosenSources, fmtSecs, previewAsset, suggestedPlan,
} from "../lib/launchPlan";
import { STATUS, VERDICT } from "../lib/verdict";

const STATUS_LABEL: Record<number, [string, string]> = {
  [STATUS.Ok]: ["Fresh", "ok"], [STATUS.Stale]: ["Stale", "warn"], [STATUS.Missing]: ["No price", "warn"], [STATUS.Invalid]: ["Invalid", "no"], [STATUS.Outlier]: ["Outvoted", "no"],
};

type Props = { plan: Plan; locked: boolean; onChange: (p: Plan) => void; problems: string[] };

export default function LaunchPlanner({ plan, locked, onChange, problems }: Props) {
  const [previews, setPreviews] = useState<Record<string, AssetPreview | "error">>({});
  const key = JSON.stringify(plan);
  useEffect(() => {
    let live = true;
    const run = () => chosenAssets(plan).forEach((a) => {
      if (chosenSources(a).length === 0) return;
      previewAsset(a).then((p) => live && setPreviews((m) => ({ ...m, [a.id]: p }))).catch(() => live && setPreviews((m) => ({ ...m, [a.id]: "error" })));
    });
    run();
    const t = setInterval(run, 20_000);
    return () => { live = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const setAsset = (id: string, f: (a: AssetPlan) => AssetPlan) => onChange({ ...plan, assets: plan.assets.map((a) => (a.id === id ? f(a) : a)) });
  const chosen = chosenAssets(plan);

  return (
    <div role="region" className="panel planner" aria-labelledby="plan-title">
      <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}>
        <div className="row spread">
          <h2 id="plan-title" className="plan-title">{locked ? "Your Crosscheck's settings" : "Choose your assets and settings"}</h2>
          {!locked && <button className="btn small ghost" onClick={() => onChange(suggestedPlan())}>Use suggested settings</button>}
        </div>
        <p className="muted small" style={{ marginTop: 6 }}>
          {locked
            ? "Fixed in your Crosscheck on the ledger. To change a feed later, queue the change as admin; it applies after your timelock."
            : "Suggested settings are filled in. Every choice stays inside safe limits, and the verdict each asset would get right now is read live from the sources below. Nothing is signed until you deploy."}
        </p>
        <div className="row" role="group" aria-label="Assets in your pool" style={{ marginTop: 14 }}>
          {CATALOG.map((c) => {
            const a = plan.assets.find((x) => x.id === c.id)!;
            return (
              <button key={c.id} className={`tab ${a.on ? "on" : ""}`} aria-pressed={a.on} disabled={locked} onClick={() => setAsset(c.id, (x) => ({ ...x, on: !x.on }))}>
                {a.on ? "✓ " : "+ "}{c.id}
              </button>
            );
          })}
        </div>
      </div>

      {chosen.map((a) => (
        <AssetCard key={a.id} a={a} locked={locked} preview={previews[a.id]} onChange={(f) => setAsset(a.id, f)} />
      ))}

      <div className="pad row spread" style={{ gap: 16 }}>
        <label className="row small">
          <span className="muted">Timelock on feed changes</span>
          <select className="tab" value={plan.delay} disabled={locked} onChange={(e) => onChange({ ...plan, delay: Number(e.target.value) })}>
            {DELAYS.map((d) => <option key={d} value={d}>{fmtSecs(d)}{d === 86_400 ? " (suggested)" : ""}</option>)}
          </select>
        </label>
        <span className="faint small">As admin you can queue a feed change; anyone can apply it once the timelock has passed.</span>
      </div>

      {!locked && problems.length > 0 && (
        <div className="pad" style={{ paddingTop: 0 }}>
          <div className="note warn small" role="status">{problems.map((p) => <div key={p}>{p}</div>)}</div>
        </div>
      )}
    </div>
  );
}

function AssetCard({ a, locked, preview, onChange }: { a: AssetPlan; locked: boolean; preview: AssetPreview | "error" | undefined; onChange: (f: (a: AssetPlan) => AssetPlan) => void }) {
  const cat = catalog(a.id);
  const n = chosenSources(a).length;
  const r = preview && preview !== "error" ? preview.result : undefined;
  const ok = r?.verdict === VERDICT.Ok;
  return (
    <div className="pad asset-card" style={{ borderBottom: "1px solid var(--line)" }}>
      <div className="row spread">
        <div>
          <h3 style={{ fontSize: "1.05rem" }}>{a.id}</h3>
          <div className="faint small">{cat.what}</div>
        </div>
        <div className="row small" aria-live="polite">
          {preview === "error" ? <span className="pill warn">Couldn't read the sources</span>
            : !r ? <span className="faint"><span className="spin" /> Reading sources…</span>
            : <>
                <span className={`pill ${ok ? "ok" : "no"}`}>{ok ? "Would agree now" : r.verdict === VERDICT.TooFewFresh ? "Would refuse: too few fresh" : "Would refuse: no majority"}</span>
                {ok && <span className="mono">${fmtPrice(r.median, cat.symbol === "BTC" ? 2 : 4)}</span>}
                {ok && <span className="faint">gap {Number(r.spread_bps) / 100}%</span>}
              </>}
        </div>
      </div>

      <table className="src-table small">
        <caption className="sr-only">Sources for {a.id}</caption>
        <thead><tr><th scope="col">Source</th><th scope="col">Max age</th><th scope="col">Now</th></tr></thead>
        <tbody>
          {cat.sources.map((s) => {
            const on = !!a.sources[s]?.on;
            const idx = chosenSources(a).indexOf(s);
            const rd = r && idx >= 0 ? r.readings[idx] : undefined;
            const raw = preview && preview !== "error" ? preview.sources.find((x) => x.id === s)?.raw : undefined;
            const age = raw && preview && preview !== "error" ? preview.at - Number(raw.timestamp) : undefined;
            return (
              <tr key={s} className={on ? "" : "off"}>
                <td>
                  <label className="row" style={{ gap: 8 }}>
                    <input type="checkbox" checked={on} disabled={locked} onChange={() => onChange((x) => ({ ...x, sources: { ...x.sources, [s]: { heartbeat: x.sources[s]?.heartbeat ?? SUGGESTED_HEARTBEAT[s], on: !on } }, min: Math.min(x.min, Math.max(2, chosenSources(x).length - (on ? 1 : -1))) }))} />
                    <span>{SOURCES[s].name}</span>
                  </label>
                </td>
                <td>
                  <select className="tab" aria-label={`Maximum age for ${SOURCES[s].name}`} disabled={locked || !on} value={a.sources[s]?.heartbeat ?? SUGGESTED_HEARTBEAT[s]}
                    onChange={(e) => onChange((x) => ({ ...x, sources: { ...x.sources, [s]: { ...x.sources[s], heartbeat: Number(e.target.value) } } }))}
                    title={SOURCES[s].why}>
                    {HEARTBEATS.map((h) => <option key={h} value={h}>{fmtSecs(h)}{h === SUGGESTED_HEARTBEAT[s] ? " (suggested)" : ""}</option>)}
                  </select>
                </td>
                <td>
                  {!on ? <span className="faint">not used</span> : !rd ? <span className="faint">…</span> : (
                    <span className="row" style={{ gap: 8 }}>
                      <span className={`pill ${STATUS_LABEL[rd.status][1]}`}>{STATUS_LABEL[rd.status][0]}</span>
                      {rd.price > 0n && <span className="mono">${fmtPrice(rd.price, cat.symbol === "BTC" ? 2 : 4)}</span>}
                      {age !== undefined && rd.status !== STATUS.Missing && <span className="faint">{age < 120 ? `${age}s` : age < 7200 ? `${Math.round(age / 60)} min` : `${Math.round(age / 3600)} h`} old</span>}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="row small" style={{ gap: 18, marginTop: 12 }}>
        <label className="row" style={{ gap: 8 }}>
          <span className="muted">Agreement band</span>
          <select className="tab" disabled={locked} value={a.bps} onChange={(e) => onChange((x) => ({ ...x, bps: Number(e.target.value) }))}>
            {BANDS.map((b) => <option key={b} value={b}>{b / 100}%{b === 200 ? " (suggested)" : ""}</option>)}
          </select>
        </label>
        <label className="row" style={{ gap: 8 }}>
          <span className="muted">Sources that must agree</span>
          <select className="tab" disabled={locked || n < 2} value={a.min} onChange={(e) => onChange((x) => ({ ...x, min: Number(e.target.value) }))}>
            {Array.from({ length: Math.max(0, n - 1) }, (_, i) => i + 2).map((m) => <option key={m} value={m}>at least {m}{m === 2 ? " (suggested)" : ""}</option>)}
          </select>
        </label>
        <label className="row" style={{ gap: 8 }}>
          <span className="muted">Collateral factor</span>
          <select className="tab" disabled={locked} value={a.cFactor} onChange={(e) => onChange((x) => ({ ...x, cFactor: Number(e.target.value) }))}>
            {C_FACTORS.map((c) => <option key={c} value={c}>{c}%{c === 75 ? " (suggested)" : ""}</option>)}
          </select>
        </label>
      </div>
      {n === 2 && (
        <p className="faint small" style={{ marginTop: 10 }}>
          With two sources, one bad source leaves one against one: no majority, so no price and no lending until they agree again. Three sources outvote one bad source.
        </p>
      )}
    </div>
  );
}
