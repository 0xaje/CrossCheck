// "Verified source": every contract we deployed, its code hash read live from the ledger, compared with the hash CI
// reproduces from this repository's source. See lib/verifiedSource.ts for the chain of proof.
import { useEffect, useState } from "react";
import { C, NETWORK, REPO, explorerContract } from "../lib/config";
import { BUILT, CI_RUNS, buildOf, onchainWasmHash } from "../lib/verifiedSource";

const CONTRACTS: { name: string; id: string; build: string; note?: string }[] = [
  { name: "Crosscheck v3", id: C.crosscheck, build: "crosscheck" },
  { name: "RedStone adapter", id: C.redstoneAdapter, build: "redstone_adapter" },
  { name: "Chainlink adapter", id: C.chainlinkAdapter, build: "chainlink_adapter" },
  { name: "Crosscheck (demo)", id: C.demoCrosscheck, build: "crosscheck", note: "Try the attack" },
  { name: "Demo feed", id: C.demoOracle, build: "demo_oracle", note: "demo only" },
  { name: "Faucet", id: C.faucet, build: "faucet", note: "demo only" },
  { name: "Backstop-token faucet", id: C.launchFaucet, build: "faucet", note: "demo only" },
];

type Row = { hash: string | null; ok: boolean };
const short = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;

/** Reads every contract's code hash once; shared by the badge and the panel. */
function useVerification() {
  const [rows, setRows] = useState<Record<string, Row>>({});
  useEffect(() => {
    let live = true;
    CONTRACTS.forEach(async (c) => {
      const hash = await onchainWasmHash(NETWORK.rpcUrl, c.id);
      if (live) setRows((r) => ({ ...r, [c.id]: { hash, ok: !!hash && hash === BUILT[c.build] } }));
    });
    return () => { live = false; };
  }, []);
  const done = Object.keys(rows).length === CONTRACTS.length;
  const verified = Object.values(rows).filter((r) => r.ok).length;
  return { rows, done, verified };
}

/** A small badge: links to the full check on the Developers page. */
export function SourceBadge() {
  const { done, verified } = useVerification();
  const all = done && verified === CONTRACTS.length;
  return (
    <a className={`src-badge ${done ? (all ? "ok" : "no") : ""}`} href="#/developers/verified" title="On-chain code compared with a reproducible build of the repository">
      <span className="src-badge-k">Verified source</span>
      <span className="src-badge-v">{!done ? "checking…" : all ? `✓ ${verified} of ${CONTRACTS.length} contracts` : `${verified} of ${CONTRACTS.length} match`}</span>
    </a>
  );
}

/** The full check: every contract, its on-chain hash, and the build it matches. */
export function VerifiedSourcePanel() {
  const { rows, done, verified } = useVerification();
  return (
    <div className="stack">
      <div className="row" style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <SourceBadgeStatic done={done} verified={verified} total={CONTRACTS.length} />
        <span className="faint small">Read live from the testnet ledger just now.</span>
      </div>
      <div className="dev-table-wrap">
        <table className="dev-table">
          <thead><tr><th scope="col">Contract</th><th scope="col">Code on the ledger</th><th scope="col">Reproducible build</th></tr></thead>
          <tbody>
            {CONTRACTS.map((c) => {
              const r = rows[c.id];
              return (
                <tr key={c.id}>
                  <td>
                    <a href={explorerContract(c.id)} target="_blank" rel="noreferrer">{c.name}</a>
                    {c.note && <span className="faint"> · {c.note}</span>}
                  </td>
                  <td className="mono">{!r ? "reading…" : r.hash ? short(r.hash) : "not readable"}</td>
                  <td>
                    {!r ? "" : r.ok
                      ? <span className="pill ok">✓ {c.build}.wasm</span>
                      : <span className="pill no">{buildOf(r.hash) ? `is ${buildOf(r.hash)}.wasm` : "no match"}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="small">
        How it's proven: CI rebuilds every contract from this repository's source with the pinned Rust toolchain and the official Stellar CLI, and
        checks each file's SHA-256 against <a href={`${REPO}/blob/main/deployments/wasm-hashes.txt`} target="_blank" rel="noreferrer"><code>deployments/wasm-hashes.txt</code></a>{" "}
        (<a href={CI_RUNS} target="_blank" rel="noreferrer">job "Rebuild matches testnet"</a>). This page reads each contract's code hash from the ledger and compares it
        with that list. Both together mean the code running on-chain is the source in the repository, byte for byte. Earlier versions (v1, v2) were
        built from earlier commits and are kept live as a record.
      </p>
      <p className="faint small">
        This is our own check, which anyone can repeat with <code>stellar contract build</code>. In the Stellar Registry, Crosscheck is listed as{" "}
        <code>unverified/crosscheck</code>; the Registry's verified list is approved by its manager.
      </p>
    </div>
  );
}

function SourceBadgeStatic({ done, verified, total }: { done: boolean; verified: number; total: number }) {
  const all = done && verified === total;
  return (
    <span className={`src-badge ${done ? (all ? "ok" : "no") : ""}`}>
      <span className="src-badge-k">Verified source</span>
      <span className="src-badge-v">{!done ? "checking…" : all ? `✓ ${verified} of ${total} contracts` : `${verified} of ${total} match`}</span>
    </span>
  );
}
