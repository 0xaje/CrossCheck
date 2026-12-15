// Saves every testnet transaction cited in docs/EVIDENCE.md, as Horizon returns it, to docs/evidence-archive/.
// Testnet is reset from time to time, which deletes all transactions. The signed envelope and result saved here
// stay checkable afterwards: verify.mjs recomputes each transaction hash from its envelope and checks the signatures.
//
//   cd scripts/evidence && npm install && node archive.mjs
//
// 64-character hex strings in EVIDENCE.md that are not transactions (WASM code hashes) are listed as such.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const HORIZON = "https://horizon-testnet.stellar.org";
const RPC = "https://soroban-testnet.stellar.org";
const root = new URL("../../", import.meta.url);
const doc = readFileSync(new URL("docs/EVIDENCE.md", root), "utf8");
const hashes = [...new Set(doc.match(/\b[0-9a-f]{64}\b/g) ?? [])].sort();

const rpc = async (method, params) => {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await r.json()).result;
};

const txs = [], notTx = [];
for (const h of hashes) {
  const r = await fetch(`${HORIZON}/transactions/${h}`);
  if (r.status === 404) { notTx.push(h); continue; }
  if (!r.ok) throw new Error(`Horizon ${r.status} for ${h}`);
  const t = await r.json();
  // Stellar RPC keeps recent transactions with their full result meta (Soroban return values and events).
  const g = await rpc("getTransaction", { hash: h }).catch(() => undefined);
  txs.push({
    hash: t.hash,
    ledger: t.ledger,
    created_at: t.created_at,
    successful: t.successful,
    source_account: t.source_account,
    envelope_xdr: t.envelope_xdr,
    result_xdr: t.result_xdr,
    ...(g?.status && g.status !== "NOT_FOUND" ? { result_meta_xdr: g.resultMetaXdr } : {}),
  });
}

const dir = new URL("docs/evidence-archive/", root);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL("transactions.json", dir), JSON.stringify({
  network: "Test SDF Network ; September 2015",
  source: "docs/EVIDENCE.md",
  archived_at: new Date().toISOString(),
  horizon: HORIZON,
  transactions: txs,
  not_transactions: notTx,
}, null, 2) + "\n");
console.log(`archived ${txs.length} transactions (${txs.filter((t) => t.result_meta_xdr).length} with result meta), ${notTx.length} non-transaction hashes`);
