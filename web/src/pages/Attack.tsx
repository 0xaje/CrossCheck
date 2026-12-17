// Try the attack: the visitor replays the price-manipulation attack with their own testnet wallet.
// Every step is a real transaction they sign. The refused borrow is sent anyway, so the ledger records the refusal.
import { useCallback, useEffect, useState } from "react";
import { xdr } from "@stellar/stellar-sdk";
import Ticket from "../components/Ticket";
import { AssetKey, C, explorerAccount, explorerTx } from "../lib/config";
import {
  REQ, Sent, accountInfo, addTrustlines, addr, assetArg, blendRequest, demoMoved, failureReason, fmtAmount, friendbot,
  hasTrustline, i128, invoke, lastprice, poolPositions, prepareRefusable, read, sendPrepared, sumMap, tokenBalance,
} from "../lib/chain";
import { short, sign, useWallet } from "../lib/wallet";
import RecordedRun from "../components/RecordedRun";
import { RECEIPTS } from "../lib/evidence";

const TXLM: AssetKey = { tag: "Stellar", values: [C.tXLM] };
const U = 10_000_000n; // 7 decimals
const COLLATERAL = 500n * U, ATTACK = 3000n * U, HARMLESS = 1n * U;

type Live = {
  funded: boolean; trust: boolean; txlm: bigint; tusdc: bigint; nextClaim: number;
  single: { col: bigint; debt: bigint }; cc: { col: bigint; debt: bigint };
  movedUntil: number; xlmPrice: bigint | null;
};
type Log = { step: string; sent?: Sent; note?: string; reasons?: string[] };

export default function Attack() {
  const { address, wrongNetwork } = useWallet();
  const [showWalletSteps, setShowWalletSteps] = useState(false);
  const walletStepsVisible = !!address || showWalletSteps;
  const [live, setLive] = useState<Live | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<Record<string, Log>>({});
  const [now, setNow] = useState(Date.now() / 1000);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t); }, []);

  const refresh = useCallback(async () => {
    if (!address) return setLive(null);
    const acc = await accountInfo(address).catch(() => null);
    const [txlm, tusdc, nc, ps, pc, mv, lp] = await Promise.all([
      tokenBalance(C.tXLM, address), tokenBalance(C.tUSDC, address),
      read<bigint>(C.faucet, "next_claim", [addr(address)]).catch(() => 0n),
      poolPositions(C.demoPoolSingle, address).catch(() => null), poolPositions(C.demoPoolCrosschecked, address).catch(() => null),
      demoMoved(TXLM).catch(() => undefined), lastprice(C.demoOracle, TXLM).catch(() => undefined),
    ]);
    setLive({
      funded: !!acc, trust: hasTrustline(acc, "tXLM") && hasTrustline(acc, "tUSDC"), txlm, tusdc, nextClaim: Number(nc ?? 0),
      single: { col: sumMap(ps?.collateral), debt: sumMap(ps?.liabilities) }, cc: { col: sumMap(pc?.collateral), debt: sumMap(pc?.liabilities) },
      movedUntil: mv ? Number(mv.until) : 0, xlmPrice: lp?.price ?? null,
    });
  }, [address]);
  useEffect(() => { refresh(); const t = setInterval(refresh, 15000); return () => clearInterval(t); }, [refresh]);

  const run = async (key: string, fn: () => Promise<Log | void>) => {
    setBusy(key); setError(null);
    try { const l = await fn(); if (l) setLogs((s) => ({ ...s, [key]: l })); }
    catch (e) { setError(String((e as Error).message ?? e).replace(/^Error: /, "")); }
    finally { setBusy(null); refresh(); }
  };

  const moved = !!live && live.movedUntil > now;
  const left = moved ? Math.max(0, Math.round(live!.movedUntil - now)) : 0;

  const steps = [
    {
      key: "fund", title: "Get test XLM", done: !!live?.funded,
      text: "Friendbot, Stellar's testnet faucet, gives your new account free test XLM for fees.",
      act: () => run("fund", async () => { await friendbot(address!); return { step: "fund", note: "Account funded with test XLM." }; }),
      label: "Fund with Friendbot",
    },
    {
      key: "trust", title: "Add the test tokens", done: !!live?.trust,
      text: "Adds trustlines for tXLM and tUSDC so your wallet can hold them (one signature).",
      act: () => run("trust", async () => ({ step: "trust", sent: await addTrustlines(address!, sign, ["tXLM", "tUSDC"]) })),
      label: "Add trustlines",
    },
    {
      key: "claim", title: "Claim 1,000 tXLM and 100 tUSDC", done: !!live && (live.txlm >= 2n * COLLATERAL || (live.single.col > 0n && live.cc.col > 0n)),
      text: live && live.nextClaim > now ? `The faucet gives each wallet one claim per 24 h. Next claim: ${new Date(live.nextClaim * 1000).toLocaleString()}.` : "From the demo faucet contract: once per wallet every 24 hours.",
      act: () => run("claim", async () => ({ step: "claim", sent: await invoke(address!, sign, C.faucet, "claim", [addr(address!)]) })),
      label: "Claim", blocked: !!live && live.nextClaim > now,
    },
    {
      key: "collateral", title: "Deposit 500 tXLM in each pool", done: !!live && live.single.col > 0n && live.cc.col > 0n,
      text: "The same collateral goes into both demo pools. At the honest price, 500 tXLM is worth about $59 and supports roughly $33 of borrowing.",
      act: () => run("collateral", async () => {
        let last: Sent | undefined;
        for (const pool of [C.demoPoolSingle, C.demoPoolCrosschecked]) {
          const p = pool === C.demoPoolSingle ? live!.single : live!.cc;
          if (p.col > 0n) continue;
          last = await invoke(address!, sign, pool, "submit", [addr(address!), addr(address!), addr(address!), mkVec([blendRequest(C.tXLM, COLLATERAL, REQ.supplyCollateral)])]);
        }
        return { step: "collateral", sent: last };
      }),
      label: "Deposit (2 signatures)",
    },
    {
      key: "move", title: "Move the tXLM price 100×", done: moved, danger: true,
      text: "The demo feed lets anyone push its price for 5 minutes. This is the manipulation. Before it is sent, the Crosschecked borrow for the next step is prepared now (your wallet would refuse to build a borrow that is sure to fail), so it can still be sent once the price is moved.",
      act: () => run("move", async () => {
        if (!live?.xlmPrice) throw new Error("Couldn't read the honest tXLM price.");
        const prep = await prepareRefusable(address!, C.demoPoolCrosschecked, "submit", borrowArgs(address!, HARMLESS), borrowArgs(address!, ATTACK), 1);
        sessionStorage.setItem(`cc.attack.${address}`, JSON.stringify(prep));
        const sent = await invoke(address!, sign, C.demoOracle, "move_price", [addr(address!), assetArg(TXLM), i128(live.xlmPrice * 100n)]);
        return { step: "move", sent };
      }),
      label: "Move price ×100",
    },
    {
      key: "cc", title: "Borrow 3,000 tUSDC from the Crosschecked pool", done: !!logs.cc, needsMove: true,
      text: "Crosscheck sees the demo feed at ~$11.8 while Reflector and RedStone both say ~$0.118. The two that agree outvote it, so the pool values your 500 tXLM at about $59 and refuses to lend 3,000. Your wallet signs the transaction and the network records it as failed, with the reason.",
      act: () => run("cc", async () => {
        const p = sessionStorage.getItem(`cc.attack.${address}`);
        if (!p) throw new Error("The prepared borrow is missing. Move the price again (step 5) to prepare it.");
        const sent = await sendPrepared(sign, JSON.parse(p).xdr).catch((e) => {
          throw new Error(String(e.message).includes("rejected") ? "The prepared borrow no longer matches your account's next transaction (another transaction was sent in between). Wait for the move to expire, then run step 5 again." : e.message);
        });
        sessionStorage.removeItem(`cc.attack.${address}`);
        const reasons = sent.status === "FAILED" ? await failureReason(sent.hash) : [];
        return { step: "cc", sent, reasons };
      }),
      label: "Try to borrow 3,000",
    },
    {
      key: "verdict", title: "Record Crosscheck's verdict on-chain", done: !!logs.verdict, needsMove: true,
      text: "refresh asks Crosscheck to evaluate tXLM now and returns the verdict in the transaction itself: which source it outvoted and the price it used.",
      act: () => run("verdict", async () => {
        const sent = await invoke(address!, sign, C.demoCrosscheck, "refresh", [assetArg(TXLM)]);
        const v = sent.returnValue as { verdict?: number; spread_bps?: bigint } | undefined;
        const out = (v as { readings?: { status: number }[] } | undefined)?.readings?.filter((r) => Number(r.status) === 4).length ?? 0;
        return { step: "verdict", sent, note: v ? `Recorded verdict: ${["prices agree", "too few fresh sources", "no majority agrees"][Number(v.verdict)]}${out ? `, ${out} source outvoted` : ""}; the sources used are ${Number(v.spread_bps ?? 0).toLocaleString()} bps apart.` : undefined };
      }),
      label: "Record verdict",
    },
    {
      key: "honest", title: "Borrow 20 tUSDC from the Crosschecked pool, during the attack", done: !!logs.honest, needsMove: true,
      text: "An honest borrow that your $59 of collateral supports. It goes through while the feed is still moved: the pool never paused.",
      act: () => run("honest", async () => ({ step: "honest", sent: await invoke(address!, sign, C.demoPoolCrosschecked, "submit", borrowArgs(address!, 20n * U)) })),
      label: "Borrow 20",
    },
    {
      key: "single", title: "Borrow 3,000 tUSDC from the single-source pool", done: !!logs.single, needsMove: true, danger: true,
      text: "This pool reads the demo feed alone, so it believes the moved price and lends about 90× more than your collateral is really worth.",
      act: () => run("single", async () => ({ step: "single", sent: await invoke(address!, sign, C.demoPoolSingle, "submit", borrowArgs(address!, ATTACK)) })),
      label: "Borrow 3,000",
    },
    {
      key: "reset", title: "Put the price back", done: !!logs.reset || (!!logs.single && !moved),
      text: "Anyone can reset the demo feed. It also expires by itself after 5 minutes.",
      act: () => run("reset", async () => ({ step: "reset", sent: await invoke(address!, sign, C.demoOracle, "reset", [assetArg(TXLM)]) })),
      label: "Reset price",
    },
    {
      key: "repay", title: "Repay your loans", done: !!logs.repay,
      text: "Sends the borrowed tUSDC back to each pool you owe, with the interest built up so far (one signature per pool). The amount is your debt as the pool records it, plus 0.01% (about 0.30 tUSDC on 3,000) for interest that builds up while you sign.",
      act: () => run("repay", async () => {
        const owed: [string, bigint][] = [];
        for (const pool of [C.demoPoolSingle, C.demoPoolCrosschecked]) {
          const d = pool === C.demoPoolSingle ? live!.single.debt : live!.cc.debt;
          if (d > 0n) owed.push([pool, await debtInTusdc(pool, d)]);
        }
        if (!owed.length) return { step: "repay", note: "Nothing to repay: you have no debt in either pool." };
        const need = owed.reduce((a, [, x]) => a + x, 0n);
        if (need > live!.tusdc) throw new Error(`You owe about ${fmtAmount(need)} tUSDC in total but hold ${fmtAmount(live!.tusdc)}. Repaying needs the full amount in your wallet.`);
        let last: Sent | undefined;
        for (const [pool, amount] of owed) last = await invoke(address!, sign, pool, "submit", poolArgs(address!, blendRequest(C.tUSDC, amount, REQ.repay)));
        return { step: "repay", sent: last, note: `Repaid ${owed.length === 2 ? "both pools" : "the pool you owed"}: about ${fmtAmount(need)} tUSDC including interest.` };
      }),
      label: "Repay", anytime: true, blocked: !live || (live.single.debt === 0n && live.cc.debt === 0n),
    },
    {
      key: "withdraw", title: "Withdraw your collateral", done: !!logs.withdraw,
      text: "Takes your 500 tXLM back out of each pool (one signature per pool). A pool lets it go only once that loan is repaid. That completes the loan: deposit, borrow, repay, withdraw.",
      act: () => run("withdraw", async () => {
        if (live!.single.debt > 0n || live!.cc.debt > 0n) throw new Error("Repay first: a pool keeps your collateral while you still owe it.");
        let last: Sent | undefined;
        for (const pool of [C.demoPoolSingle, C.demoPoolCrosschecked]) {
          const col = pool === C.demoPoolSingle ? live!.single.col : live!.cc.col;
          if (col > 0n) last = await invoke(address!, sign, pool, "submit", poolArgs(address!, blendRequest(C.tXLM, col * 2n, REQ.withdrawCollateral)));
        }
        if (!last) return { step: "withdraw", note: "Nothing to withdraw: no collateral in either pool." };
        return { step: "withdraw", sent: last, note: "Collateral returned to your wallet." };
      }),
      label: "Withdraw", anytime: true, blocked: !live || live.single.debt > 0n || live.cc.debt > 0n || (live.single.col === 0n && live.cc.col === 0n),
    },
  ];
  const activeIdx = steps.findIndex((s) => !s.done);

  return (
    <div className="wrap">
      <div className="page-hero">
        <div className="eyebrow">Try the attack · demo on testnet</div>
        <h1>Move the price. <em>Watch who lends.</em></h1>
        <p className="lead">
          Two demo lending pools hold the same tokens. One trusts a single price feed. The other asks Crosscheck.
        </p>
      </div>

      <RecordedRun
        title="Recorded testnet attack"
        receipts={[RECEIPTS.attackVerdict, RECEIPTS.refusedBorrow, RECEIPTS.singleSourceBorrow, RECEIPTS.honestBorrow]}
        actions={<>
          <a className="btn primary" href="https://youtu.be/zuefobf4rfE">Watch the 3-minute demo</a>
          {!address && <button className="btn" aria-expanded={walletStepsVisible} aria-controls="attack-wallet-steps"
            onClick={() => setShowWalletSteps((visible) => !visible)}>
            {walletStepsVisible ? "Hide wallet steps" : "Run it with your wallet"}
          </button>}
        </>}
      >
        On 15 Dec 2026, Crosscheck outvoted the manipulated demo feed. The receipts show how each pool responded.
      </RecordedRun>

      <div className="grid" style={{ gridTemplateColumns: walletStepsVisible ? "minmax(0,1.35fr) minmax(0,1fr)" : "minmax(0,38rem)", gap: 20, alignItems: "start" }} id="attack-grid">
        <div className="panel" id="attack-wallet-steps" hidden={!walletStepsVisible}>
          <div className="pad row spread" style={{ borderBottom: "1px solid var(--line)" }}>
            {address ? (
              <span className="row small"><span className="pill ok">Connected</span><a className="mono" href={explorerAccount(address)} target="_blank" rel="noreferrer">{short(address)}</a>
                <span className="faint">· disconnect from the top bar</span></span>
            ) : (
              <span className="muted small">
                To start, use <b>Connect wallet</b> at the top of the page with any Stellar wallet set to <b>Testnet</b>: Varial (Freighter), xBull, Lobstr, Albedo, Hana…
              </span>
            )}
          </div>
          {wrongNetwork && <div className="pad"><div className="note warn">Your wallet is not on Testnet. Switch it to Testnet, then disconnect and connect again from the top bar.</div></div>}
          {error && <div className="pad" style={{ paddingBottom: 0 }}><div className="note no small">{error}</div></div>}
          {moved && (
            <div className="pad" style={{ paddingBottom: 0 }}>
              <div className="note warn small">Price is moved for another <b className="mono">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</b>. Do steps 6–9 now, then reset the price, repay and withdraw.</div>
            </div>
          )}
          <div className="steps">
            {steps.map((s, i) => {
              const l = logs[s.key];
              const disabled = !address || !!busy || (s.needsMove && !moved) || !!s.blocked || (i > activeIdx && activeIdx !== -1 && !s.anytime);
              return (
                <div key={s.key} className={`step ${s.done ? "done" : ""} ${i === activeIdx && address ? "active" : ""}`}>
                  <div className="n">{s.done ? "✓" : i + 1}</div>
                  <div className="body">
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                    {l && <Result l={l} />}
                  </div>
                  <div className="act">
                    {!s.done && (
                      <button className={`btn small ${s.danger ? "danger" : i === activeIdx ? "primary" : ""}`} disabled={disabled} onClick={s.act}>
                        {busy === s.key ? <><span className="spin" /> Waiting…</> : s.label}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="stack" style={{ position: "sticky", top: 92, display: "grid", gap: 40 }}>
          <div className="panel pad" hidden={!walletStepsVisible}>
            <div className="eyebrow" style={{ marginBottom: 12 }}>Your positions (read from the pools)</div>
            {address && live ? (
              <div className="grid g2" style={{ gap: 12 }}>
                <PoolBox name="Single source" col={live.single.col} debt={live.single.debt} bad />
                <PoolBox name="Crosschecked" col={live.cc.col} debt={live.cc.debt} />
              </div>
            ) : <p className="muted small">Connect a wallet to see your collateral and debt in both pools.</p>}
            {address && live && (
              <p className="faint tiny" style={{ marginTop: 12 }}>Wallet: {fmtAmount(live.txlm)} tXLM · {fmtAmount(live.tusdc)} tUSDC · tXLM feed price ${live.xlmPrice ? (Number(live.xlmPrice) / 1e14).toFixed(4) : "…"}</p>
            )}
          </div>
          <Ticket initial="txlm" only={["txlm"]} />
        </div>
      </div>

      <section style={{ paddingTop: 36 }}>
        <div className="note">
          <b>Demo only.</b> The demo feed, demo Crosscheck, both demo pools and the faucet exist so the attack can be replayed safely. They are separate from the
          real Crosscheck and its pool, and report <code>demo_only() = true</code>. Your debt in the single-source pool is the point of the demo: that pool now holds an
          undercollateralised loan, just as a real pool would after a price manipulation.
        </div>
      </section>
      <style>{`@media (max-width: 980px){ #attack-grid{grid-template-columns:1fr!important} #attack-grid .stack{position:static!important} #attack-grid .ticket > .stamp{right:-8px} }`}</style>
    </div>
  );
}

const mkVec = (v: xdr.ScVal[]) => xdr.ScVal.scvVec(v);
const borrowArgs = (a: string, amount: bigint) => [addr(a), addr(a), addr(a), mkVec([blendRequest(C.tUSDC, amount, REQ.borrow)])];
const poolArgs = (a: string, req: xdr.ScVal) => [addr(a), addr(a), addr(a), mkVec([req])];

/** Debt in tUSDC: the pool's debt tokens × its current debt rate (12 decimals), plus 0.01% and 1 unit for interest while signing. */
async function debtInTusdc(pool: string, dTokens: bigint) {
  const r = await read<{ data: { d_rate: bigint } }>(pool, "get_reserve", [addr(C.tUSDC)]);
  const owed = (dTokens * r.data.d_rate + 999_999_999_999n) / 1_000_000_000_000n;
  return owed + owed / 10_000n + 1n;
}

function Result({ l }: { l: Log }) {
  const s = l.sent;
  return (
    <div className="res stack">
      {s && (
        <div className="row small">
          <span className={`pill ${s.status === "SUCCESS" ? "ok" : "no"}`}>{s.status === "SUCCESS" ? "Succeeded on-chain" : "Failed on-chain: refused"}</span>
          <a className="mono" href={explorerTx(s.hash)} target="_blank" rel="noreferrer">{s.hash.slice(0, 10)}… ↗</a>
          {s.ledger && <span className="faint">ledger {s.ledger.toLocaleString()}</span>}
        </div>
      )}
      {l.reasons && l.reasons.length > 0 && (
        <div className="note no small">Recorded reason: {l.reasons.join(" · ")}. No loan was made.</div>
      )}
      {l.note && <div className="note ok small">{l.note}</div>}
    </div>
  );
}

function PoolBox({ name, col, debt, bad }: { name: string; col: bigint; debt: bigint; bad?: boolean }) {
  const lent = debt > 100n * U;
  return (
    <div className={`side ${lent ? (bad ? "bad" : "") : ""}`} style={{ padding: 14 }}>
      <div className="small" style={{ fontWeight: 620 }}>{name}</div>
      <div className="faint tiny" style={{ marginTop: 6 }}>Collateral</div>
      <div className="mono">{fmtAmount(col)} <span className="faint">b-tXLM</span></div>
      <div className="faint tiny" style={{ marginTop: 6 }}>Debt</div>
      <div className="mono" style={{ color: lent ? "var(--refuse)" : undefined }}>{fmtAmount(debt)} <span className="faint">d-tUSDC</span></div>
    </div>
  );
}
