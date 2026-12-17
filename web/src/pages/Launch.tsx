// Launch a protected pool: the visitor deploys their own Crosscheck and a Blend v2 pool priced by it, from their own wallet.
// Every step is a real testnet transaction they sign. Nothing is deployed for them and no key ever leaves their wallet.
import { useCallback, useEffect, useRef, useState } from "react";
import LaunchPlanner from "../components/LaunchPlanner";
import { type AssetPlan, type Plan, catalog, chosenAssets, chosenSources, fmtSecs, legacyPlan, problems, SOURCES, suggestedPlan } from "../lib/launchPlan";
import { Address, Operation, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";
import { C, CROSSCHECK_WASM_HASH, explorerAccount, explorerContract, explorerTx } from "../lib/config";
import { Sent, accountInfo, addr, friendbot, i128, invoke, read, sendOp, sym, tokenBalance, u32 } from "../lib/chain";
import { short, sign, useWallet } from "../lib/wallet";
import RecordedRun from "../components/RecordedRun";
import { RECEIPTS } from "../lib/evidence";

const U = 10_000_000n; // 7 decimals
const BACKSTOP_DEPOSIT = 50_000n * U; // what the launch faucet gives; enough for Blend's backstop threshold on testnet

// ---------- encoding (Soroban maps need their keys in sorted order) ----------
const map = (o: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.keys(o).sort().map((k) => new xdr.ScMapEntry({ key: sym(k), val: o[k] })));
const vec = (v: xdr.ScVal[]) => xdr.ScVal.scvVec(v);
const u64 = (n: bigint) => nativeToScVal(n, { type: "u64" });
const other = (s: string) => vec([sym("Other"), sym(s)]);
const stellar = (a: string) => vec([sym("Stellar"), addr(a)]);
const bytes32 = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32)));

/** The feed the visitor chose for one asset: its sources and heartbeats, the band and the minimum. No fallback price (hold 0). */
const feedFor = (a: AssetPlan) => {
  const cat = catalog(a.id);
  return map({
    asset: stellar(cat.token),
    config: map({
      hold_secs: u64(0n),
      max_dev_bps: u32(a.bps),
      min_sources: u32(a.min),
      sources: vec(chosenSources(a).map((s) => map({ asset: other(cat.symbol), heartbeat: u64(BigInt(a.sources[s].heartbeat)), oracle: addr(SOURCES[s].contract) }))),
    }),
  });
};

/** Reserve settings: the collateral factor the visitor chose; the rest as in our Crosschecked pool (75% liability factor, 75% target utilisation). */
const reserveConfig = (index: number, cFactor: number) => map({
  c_factor: u32(cFactor * 100_000), decimals: u32(7), enabled: xdr.ScVal.scvBool(true), index: u32(index), l_factor: u32(7_500_000),
  max_util: u32(9_500_000), r_base: u32(100_000), r_one: u32(500_000), r_three: u32(15_000_000), r_two: u32(5_000_000),
  reactivity: u32(20), supply_cap: i128(1_000_000_000_000_000n), util: u32(7_500_000),
});
/** plan: what was deployed (fixed once the Crosscheck exists). draft: the choices being made before that. */
type Saved = { crosscheck?: string; pool?: string; name?: string; plan?: Plan; draft?: Plan; logs: Record<string, Log> };
type Log = { hash: string; status: Sent["status"]; ledger?: number; note?: string };
type Live = { funded: boolean; reserves: string[]; queued: string[]; lp: bigint; nextClaim: number; backstop: bigint; status: number | null; verdicts: Record<string, number | null> };

const key = (a: string) => `cc.launch.${a}`;
const load = (a: string | null): Saved => { try { return a ? JSON.parse(localStorage.getItem(key(a)) ?? "") : { logs: {} }; } catch { return { logs: {} }; } };

export default function Launch() {
  const { address, wrongNetwork } = useWallet();
  const [showWalletSteps, setShowWalletSteps] = useState(false);
  const walletStepsVisible = !!address || showWalletSteps;
  const [saved, setSaved] = useState<Saved>(() => load(address));
  const [draftLocal, setDraftLocal] = useState<Plan>(() => load(address).draft ?? suggestedPlan());
  const [name, setName] = useState("My protected pool");
  const [live, setLive] = useState<Live | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // "Launch everything": run each remaining step as soon as the last one is confirmed on the ledger.
  const [auto, setAuto] = useState(false);
  const fired = useRef<Set<string>>(new Set());
  const [now, setNow] = useState(Date.now() / 1000);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { const s = load(address); setSaved(s); if (s.draft) setDraftLocal(s.draft); }, [address]);
  const save = (s: Saved) => { setSaved(s); if (address) localStorage.setItem(key(address), JSON.stringify(s)); };

  const refresh = useCallback(async () => {
    if (!address) return setLive(null);
    const s = load(address);
    const acc = await accountInfo(address).catch(() => null);
    const [lp, nc] = await Promise.all([
      tokenBalance(C.comet, address),
      read<bigint>(C.launchFaucet, "next_claim", [addr(address)]).catch(() => 0n),
    ]);
    let reserves: string[] = [], backstop = 0n, status: number | null = null;
    const verdicts: Record<string, number | null> = {};
    if (s.pool) {
      const [list, ub, cfg] = await Promise.all([
        read<string[]>(s.pool, "get_reserve_list").catch(() => []),
        read<{ shares: bigint }>(C.backstop, "user_balance", [addr(s.pool), addr(address)]).catch(() => undefined),
        read<{ status: number }>(s.pool, "get_config").catch(() => undefined),
      ]);
      reserves = list; backstop = ub ? BigInt(ub.shares) : 0n; status = cfg ? Number(cfg.status) : null;
    }
    if (s.crosscheck) {
      await Promise.all(chosenAssets(s.plan ?? legacyPlan()).map(async (a) => {
        const v = await read<{ verdict: number }>(s.crosscheck!, "check", [stellar(catalog(a.id).token)]).catch(() => undefined);
        verdicts[a.id] = v ? Number(v.verdict) : null;
      }));
    }
    setLive({ funded: !!acc, reserves, queued: Object.keys(s.logs).filter((k) => k.startsWith("queue:")).map((k) => k.slice(6)), lp, nextClaim: Number(nc ?? 0), backstop, status, verdicts });
  }, [address]);
  useEffect(() => { refresh(); const t = setInterval(refresh, 15000); return () => clearInterval(t); }, [refresh]);

  const run = async (k: string, fn: () => Promise<{ sent?: Sent; note?: string; patch?: Partial<Saved> } | void>) => {
    setBusy(k); setError(null);
    try {
      const r = await fn();
      if (r) {
        const cur = load(address);
        const logs = r.sent ? { ...cur.logs, [k]: { hash: r.sent.hash, status: r.sent.status, ledger: r.sent.ledger, note: r.note } } : cur.logs;
        save({ ...cur, ...r.patch, logs });
        if (r.sent?.status === "FAILED") throw new Error("The network recorded this transaction as failed. Open it on the explorer to see why.");
      }
    } catch (e) { setError(String((e as Error).message ?? e).replace(/^Error: /, "")); setAuto(false); }
    // Read the ledger back before the next step may start, so "done" is never judged on stale state.
    finally { await refresh().catch(() => undefined); setBusy(null); }
  };

  const { crosscheck, pool } = saved;
  // Once the Crosscheck exists its settings are on the ledger; progress saved before choices existed used tUSDC and tBTC.
  const plan = saved.plan ?? (crosscheck ? legacyPlan() : draftLocal);
  const setDraft = (d: Plan) => { setDraftLocal(d); save({ ...load(address), draft: d }); };
  const chosen = chosenAssets(plan);
  const planProblems = problems(plan);
  const signatures = 6 + 2 * chosen.length;
  const reserveDone = (t: string) => !!live?.reserves.includes(t);
  const steps = [
    {
      key: "fund", title: "Get test XLM", done: !!live?.funded,
      text: "Friendbot, Stellar's testnet faucet, gives your account free test XLM for fees. Launching costs about 2 XLM in fees (1.8 XLM when we ran it).",
      act: () => run("fund", async () => { await friendbot(address!); }),
      label: "Fund with Friendbot",
    },
    {
      key: "crosscheck", title: "Deploy your own Crosscheck", done: !!crosscheck,
      text: `Creates a new Crosscheck contract from the code already installed on testnet (the same code, byte for byte, as ours), with the assets and settings you chose above: ${chosen.map((a) => `${a.id} from ${chosenSources(a).map((s) => SOURCES[s].name).join(", ")}`).join("; ") || "none yet"}. You are its admin, and any later feed change waits ${fmtSecs(plan.delay)}.`,
      blocked: planProblems.length > 0,
      act: () => run("crosscheck", async () => {
        const fixed = plan; // what is deployed is what is saved
        const op = Operation.createCustomContract({
          address: new Address(address!), wasmHash: Buffer.from(CROSSCHECK_WASM_HASH, "hex"), salt: bytes32(),
          constructorArgs: [addr(address!), other("USD"), u32(7), u64(BigInt(fixed.delay)), vec(chosenAssets(fixed).map(feedFor))],
        });
        const sent = await sendOp(address!, sign, op);
        const id = typeof sent.returnValue === "string" ? sent.returnValue : undefined;
        if (sent.status === "SUCCESS" && !id) throw new Error("Deployed, but the new contract's address wasn't returned. Open the transaction on the explorer.");
        return { sent, patch: { crosscheck: id, plan: id ? fixed : undefined }, note: id ? `Your Crosscheck: ${id}` : undefined };
      }),
      label: "Deploy Crosscheck",
    },
    {
      key: "pool", title: "Create a Blend pool priced by it", done: !!pool,
      text: "Blend's own pool factory deploys a standard Blend v2 pool with your Crosscheck as its oracle. Nothing in Blend is changed. A pool's oracle is fixed for life, so this pool can only ever be priced by Crosscheck.",
      extra: !pool && (
        <label className="row small" style={{ marginTop: 10 }}>
          <span className="muted">Pool name</span>
          <input className="tab" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} style={{ flex: 1, minWidth: 180, textAlign: "left" }} />
        </label>
      ),
      act: () => run("pool", async () => {
        const nm = name.trim() || "Protected pool";
        const sent = await invoke(address!, sign, C.poolFactory, "deploy", [
          addr(address!), xdr.ScVal.scvString(nm), xdr.ScVal.scvBytes(bytes32()), addr(crosscheck!),
          u32(1_000_000), u32(4), i128(0n),
        ]);
        const id = typeof sent.returnValue === "string" ? sent.returnValue : undefined;
        return { sent, patch: { pool: id, name: nm }, note: id ? `Your pool: ${id}` : undefined };
      }),
      label: "Create pool",
    },
    ...chosen.map((a, i) => ({ a, r: { token: catalog(a.id).token, label: a.id }, i })).map(({ a, r, i }) => ({
      key: `reserve:${r.token}`, title: `Add ${r.label} to the pool`, done: reserveDone(r.token),
      text: `Lists ${r.label} with a ${a.cFactor}% collateral factor (the rest as in our Crosschecked pool). Two signatures: Blend queues the setting, then applies it (a new pool applies it at once).`,
      act: () => run(`reserve:${r.token}`, async () => {
        if (!saved.logs[`queue:${r.token}`]) {
          const q = await invoke(address!, sign, pool!, "queue_set_reserve", [addr(r.token), reserveConfig(i, a.cFactor)]);
          const cur = load(address);
          save({ ...cur, logs: { ...cur.logs, [`queue:${r.token}`]: { hash: q.hash, status: q.status, ledger: q.ledger } } });
          if (q.status !== "SUCCESS") return { sent: q };
        }
        return { sent: await invoke(address!, sign, pool!, "set_reserve", [addr(r.token)]) };
      }),
      label: "Add reserve",
    })),
    {
      key: "lp", title: "Claim 50,000 backstop tokens", done: !!live && (live.lp >= BACKSTOP_DEPOSIT || live.backstop > 0n),
      text: live && live.nextClaim > now
        ? `The backstop faucet gives each wallet one claim per 24 h. Next claim: ${new Date(live.nextClaim * 1000).toLocaleString()}.`
        : "A Blend pool needs a backstop: first-loss capital in Blend's BLND:USDC LP token. A demo faucet gives you 50,000 test LP tokens (once per wallet per day).",
      act: () => run("lp", async () => ({ sent: await invoke(address!, sign, C.launchFaucet, "claim", [addr(address!)]) })),
      label: "Claim", blocked: !!live && live.nextClaim > now,
    },
    {
      key: "backstop", title: "Deposit them as the pool's backstop", done: !!live && live.backstop > 0n,
      text: "Blend only lets a pool open once its backstop reaches a minimum. Your 50,000 LP tokens go into Blend's backstop contract for your pool.",
      act: () => run("backstop", async () => ({ sent: await invoke(address!, sign, C.backstop, "deposit", [addr(address!), addr(pool!), i128(BACKSTOP_DEPOSIT)]) })),
      label: "Deposit backstop",
    },
    {
      key: "open", title: "Open the pool", done: live?.status === 1,
      text: "Two signatures: as admin you lift the pool out of setup, then Blend checks the backstop and sets the pool to active. From then on every borrow is priced by your Crosscheck.",
      act: () => run("open", async () => {
        if (!saved.logs["status:3"] && live?.status !== 3) {
          const s = await invoke(address!, sign, pool!, "set_status", [u32(3)]);
          const cur = load(address);
          save({ ...cur, logs: { ...cur.logs, "status:3": { hash: s.hash, status: s.status, ledger: s.ledger } } });
          if (s.status !== "SUCCESS") return { sent: s };
        }
        const sent = await invoke(address!, sign, pool!, "update_status", []);
        return { sent, note: sent.returnValue === 1 ? "The pool is active." : `Blend set the pool's status to ${String(sent.returnValue)} (1 is active).` };
      }),
      label: "Open pool",
    },
  ];
  const activeIdx = steps.findIndex((s) => !s.done);
  const allDone = activeIdx === -1;
  const remaining = steps.slice(Math.max(activeIdx, 0)).filter((s) => !s.done);
  // Signatures left: one per step, two for each reserve and for opening (minus any half already done).
  const sigsLeft = allDone ? 0 : remaining.reduce((n, s) => n + (s.key === "fund" ? 0
    : s.key.startsWith("reserve:") ? (saved.logs[`queue:${s.key.slice(8)}`] ? 1 : 2)
    : s.key === "open" ? (saved.logs["status:3"] || live?.status === 3 ? 1 : 2) : 1), 0);
  useEffect(() => {
    if (!auto || busy || !address || !live) return; // wait for the first ledger read
    if (allDone) { setAuto(false); return; }
    const s = steps[activeIdx];
    if (s.blocked) { setAuto(false); setError(`Stopped before "${s.title}": it can't run yet (see the step).`); return; }
    if (fired.current.has(s.key)) { setAuto(false); setError(`"${s.title}" was sent but isn't complete on the ledger yet. Check the step, then continue.`); return; }
    fired.current.add(s.key);
    s.act();
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="wrap">
      <div className="page-hero">
        <div className="eyebrow">Launch a protected pool · testnet</div>
        <h1>Your own pool. <em>Your own Crosscheck.</em></h1>
        <p className="lead">
          Preview how your settings would price each asset, then deploy a Blend v2 pool with a Crosscheck you control.
        </p>
      </div>

      <RecordedRun
        title="Recorded testnet launch"
        receipts={[RECEIPTS.launchOracle, RECEIPTS.launchPool, RECEIPTS.launchActive]}
        actions={<>
          <a className="btn primary" href="#/check?net=testnet&pool=CCHHIPY5N6VBMQPDVJOXIKM5S6TWVXOPIGPLK343CM4B45I5XLXVHX">Inspect the recorded pool</a>
          {!address && <button className="btn" aria-expanded={walletStepsVisible} aria-controls="launch-wallet-steps"
            onClick={() => setShowWalletSteps((visible) => !visible)}>
            {walletStepsVisible ? "Hide wallet steps" : "Run it with your wallet"}
          </button>}
        </>}
      >
        On 15 Dec 2026, a browser wallet deployed Crosscheck and activated a Blend pool that uses it as its oracle.
        The recorded tUSDC and tBTC verdicts both agreed. The planner below previews your choices using current feed data.
      </RecordedRun>

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.35fr) minmax(0,1fr)", gap: 20, alignItems: "start" }} id="launch-grid">
        <div className="stack" style={{ display: "grid", gap: 20 }}>
        <LaunchPlanner plan={plan} locked={!!crosscheck} onChange={setDraft} problems={planProblems} />
        <div className="panel" id="launch-wallet-steps" hidden={!walletStepsVisible}>
          <div className="pad row spread" style={{ borderBottom: "1px solid var(--line)" }}>
            {address ? (
              <span className="row small"><span className="pill ok">Connected</span><a className="mono" href={explorerAccount(address)} target="_blank" rel="noreferrer">{short(address)}</a>
                <span className="faint">· disconnect from the top bar</span></span>
            ) : (
              <span className="muted small">
                This plan requires {signatures} testnet signatures for {chosen.length} asset{chosen.length === 1 ? "" : "s"}. Use <b>Connect wallet</b> at the top of the page with any Stellar wallet set to <b>Testnet</b>: Varial (Freighter), xBull, Lobstr, Albedo, Hana…
              </span>
            )}
          </div>
          {wrongNetwork && <div className="pad"><div className="note warn">Your wallet is not on Testnet. Switch it to Testnet, then disconnect and connect again from the top bar.</div></div>}
          {error && <div className="pad" style={{ paddingBottom: 0 }}><div className="note no small" role="alert">{error}</div></div>}
          {address && !allDone && !wrongNetwork && (
            <div className="pad row spread" style={{ borderBottom: "1px solid var(--line)", gap: 12 }}>
              <span className="small muted" role="status">
                {auto
                  ? <>Launching: approve each request in your wallet as it appears. <b>{sigsLeft}</b> signature{sigsLeft === 1 ? "" : "s"} to go.</>
                  : <>Run every remaining step in one go: you only approve <b>{sigsLeft}</b> wallet request{sigsLeft === 1 ? "" : "s"}, with no clicks between them. It stops at once on any error or rejection.</>}
              </span>
              {auto
                ? <button className="btn small ghost" onClick={() => setAuto(false)}>Stop after this step</button>
                : <button className="btn primary small" disabled={!!busy || planProblems.length > 0}
                    onClick={() => { fired.current = new Set(); setError(null); setAuto(true); }}>Launch everything</button>}
            </div>
          )}
          <div className="steps">
            {steps.map((s, i) => {
              const l = saved.logs[s.key];
              const disabled = !address || !!busy || !!s.blocked || i !== activeIdx;
              return (
                <div key={s.key} className={`step ${s.done ? "done" : ""} ${i === activeIdx && address ? "active" : ""}`}>
                  <div className="n">{s.done ? "✓" : i + 1}</div>
                  <div className="body">
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                    {"extra" in s && s.extra}
                    {l && <Result l={l} />}
                  </div>
                  <div className="act">
                    {!s.done && (
                      <button className={`btn small ${i === activeIdx ? "primary" : ""}`} disabled={disabled} onClick={s.act}>
                        {busy === s.key ? <><span className="spin" /> Waiting…</> : s.label}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        </div>

        <div className="stack" style={{ position: "sticky", top: 92, display: "grid", gap: 20 }}>
          <div className="panel pad" hidden={!walletStepsVisible}>
            <div className="eyebrow" style={{ marginBottom: 12 }}>What you'll own (read from the ledger)</div>
            {address ? (
              <dl className="kv small">
                <dt>Crosscheck</dt>
                <dd>{crosscheck ? <a className="mono" href={explorerContract(crosscheck)} target="_blank" rel="noreferrer">{short(crosscheck)} ↗</a> : <span className="faint">not yet</span>}</dd>
                {chosen.map((a) => (
                  <Verdict key={a.id} label={`${a.id} verdict`} v={crosscheck ? live?.verdicts[a.id] : undefined} deployed={!!crosscheck} />
                ))}
                <dt>Pool</dt>
                <dd>{pool ? <a className="mono" href={explorerContract(pool)} target="_blank" rel="noreferrer">{saved.name ?? "Pool"} · {short(pool)} ↗</a> : <span className="faint">not yet</span>}</dd>
                <dt>Reserves</dt>
                <dd>{live?.reserves.length ? chosen.filter((a) => live.reserves.includes(catalog(a.id).token)).map((a) => a.id).join(", ") : <span className="faint">none</span>}</dd>
                <dt>Status</dt>
                <dd>{live?.status == null ? <span className="faint">—</span> : live.status === 1 ? <span className="pill ok">Active</span> : <span className="faint">{["active", "on ice", "frozen", "admin: on ice", "admin: active", "admin: frozen", "setup"][live.status] ?? live.status}</span>}</dd>
              </dl>
            ) : <p className="muted small">Connect a wallet to start. Progress is remembered in this browser, and every result is read back from the ledger.</p>}
            {allDone && pool && (
              <div className="row" style={{ marginTop: 16, gap: 10, flexWrap: "wrap" }}>
                <a className="btn primary small" href={`#/check?net=testnet&pool=${pool}`}>Check your pool</a>
                <button className="btn small ghost" onClick={() => { if (address) localStorage.removeItem(key(address)); setSaved({ logs: {} }); setDraftLocal(suggestedPlan()); }}>Launch another</button>
              </div>
            )}
          </div>
          <div className="note small">
            <b>How it protects the pool.</b> Blend asks the pool's oracle for a price on every borrow, withdrawal and liquidation. Your pool's oracle is your
            Crosscheck, which only answers when a majority of independent sources agree within your band. One manipulated feed among three is outvoted; with no majority there is no
            price and Blend makes no loan. <a href="#/attack">See it refuse an attack</a>.
          </div>
        </div>
      </div>

      <section style={{ paddingTop: 36 }}>
        <div className="note">
          <b>Testnet only, not audited.</b> Your Crosscheck and pool are ordinary contracts on Stellar testnet with you as admin; we hold no key to them. The
          backstop faucet is a demo contract (<code>demo_only() = true</code>) that exists so anyone can open a pool without test BLND. Testnet is reset from time to
          time, which removes everything on it.
        </div>
      </section>
      <style>{`@media (max-width: 980px){ #launch-grid{grid-template-columns:1fr!important} #launch-grid .stack{position:static!important} }
        .kv{display:grid;grid-template-columns:auto 1fr;gap:8px 16px;margin:0} .kv dt{color:var(--ink-3)} .kv dd{margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis}`}</style>
    </div>
  );
}

function Verdict({ label, v, deployed }: { label: string; v: number | null | undefined; deployed: boolean }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{!deployed ? <span className="faint">after deploy</span> : v == null ? <span className="faint">…</span> : v === 0 ? <span className="pill ok">Prices agree</span> : <span className="pill no">{v === 1 ? "Too few fresh" : "No majority"}</span>}</dd>
    </>
  );
}

function Result({ l }: { l: Log }) {
  return (
    <div className="res stack">
      <div className="row small">
        <span className={`pill ${l.status === "SUCCESS" ? "ok" : "no"}`}>{l.status === "SUCCESS" ? "Succeeded on-chain" : "Failed on-chain"}</span>
        <a className="mono" href={explorerTx(l.hash)} target="_blank" rel="noreferrer">{l.hash.slice(0, 10)}… ↗</a>
        {l.ledger && <span className="faint">ledger {l.ledger.toLocaleString()}</span>}
      </div>
      {l.note && <div className="note ok small mono" style={{ wordBreak: "break-all" }}>{l.note}</div>}
    </div>
  );
}
