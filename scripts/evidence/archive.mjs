// Saves every testnet transaction cited in docs/EVIDENCE.md, as Horizon returns it, to docs/evidence-archive/.
// Testnet is reset from time to time, which deletes all transactions. The signed envelope and result saved here
// stay checkable afterwards: verify.mjs recomputes each transaction hash from its envelope and checks the signatures.
//
//   cd scripts/evidence && npm install && node archive.mjs
//
// 64-character hex strings in EVIDENCE.md that are not transactions (WASM code hashes) are listed as such.
// Append-only: a transaction already in the archive is kept byte for byte; only new hashes are fetched.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

const HORIZON = "https://horizon-testnet.stellar.org";
const RPC = "https://soroban-testnet.stellar.org";
const root = new URL("../../", import.meta.url);
const doc = readFileSync(new URL("docs/EVIDENCE.md", root), "utf8");
const hashes = [...new Set(doc.match(/\b[0-9a-f]{64}\b/g) ?? [])].sort();

const rpc = async (method, params) => {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await r.json()).result;
};

const dir = new URL("docs/evidence-archive/", root);
const file = new URL("transactions.json", dir);
const prev = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
const kept = new Map((prev?.transactions ?? []).map((t) => [t.hash, t]));
const txs = [...kept.values()], notTx = [];
let added = 0;
for (const h of hashes) {
  if (kept.has(h)) continue;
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
  added++;
}
txs.sort((a, b) => a.hash.localeCompare(b.hash));

mkdirSync(dir, { recursive: true });
writeFileSync(file, JSON.stringify({
  network: "Test SDF Network ; September 2015",
  source: "docs/EVIDENCE.md",
  archived_at: prev?.archived_at ?? new Date().toISOString(),
  horizon: HORIZON,
  transactions: txs,
  not_transactions: notTx,
  ...(prev?.appended || (prev && added) ? { appended: [...(prev?.appended ?? []), ...(prev && added ? [{ at: new Date().toISOString(), transactions: added }] : [])] } : {}),
}, null, 2) + "\n");
console.log(`archive has ${txs.length} transactions (${added} added now, ${txs.filter((t) => t.result_meta_xdr).length} with result meta), ${notTx.length} non-transaction hashes`);
