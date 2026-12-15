// Checks docs/evidence-archive/transactions.json offline, with no network access:
//  1. each transaction's hash, recomputed from its signed envelope for Stellar testnet, equals the recorded hash;
//  2. each signature on it is a valid ed25519 signature by the account whose key hint it carries
//     (the transaction's source, or an account named in its operations);
//  3. the result's success flag matches what the archive records.
// This still holds after a testnet reset, when the transactions are gone from the network.
//
//   cd scripts/evidence && npm install && node verify.mjs
import { readFileSync } from "node:fs";
import { Keypair, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";

const file = new URL("../../docs/evidence-archive/transactions.json", import.meta.url);
const { network, transactions } = JSON.parse(readFileSync(file, "utf8"));

let ok = 0;
const bad = [];
for (const t of transactions) {
  const problems = [];
  const tx = TransactionBuilder.fromXDR(t.envelope_xdr, network);
  const inner = "innerTransaction" in tx ? tx.innerTransaction : tx;
  const hash = Buffer.from(tx.hash());
  if (hash.toString("hex") !== t.hash) problems.push("hash differs from envelope");

  // Candidate signers: the source account and every account an operation names as its source.
  const keys = new Set([("feeSource" in tx ? tx.feeSource : inner.source)]);
  keys.add(inner.source);
  for (const op of inner.operations) if (op.source) keys.add(op.source);
  const pairs = [...keys].filter((k) => StrKey.isValidEd25519PublicKey(k)).map((k) => Keypair.fromPublicKey(k));
  if (tx.signatures.length === 0) problems.push("no signatures");
  for (const sig of tx.signatures) {
    // A DecoratedSignature in XDR: 4-byte key hint, then the signature as length-prefixed bytes.
    const raw = Buffer.from(sig.toXDR());
    const hint = raw.subarray(0, 4).toString("hex");
    const signature = raw.subarray(8, 8 + raw.readUInt32BE(4));
    const kp = pairs.find((p) => Buffer.from(p.signatureHint()).toString("hex") === hint);
    if (!kp) { problems.push(`signature hint ${hint} matches no listed account`); continue; }
    if (!kp.verify(hash, signature)) problems.push(`invalid signature by ${kp.publicKey()}`);
  }

  // A TransactionResult in XDR: 8-byte fee charged, then the result code (0 success, 1 fee-bump inner success).
  const res = Buffer.from(t.result_xdr, "base64").readInt32BE(8);
  const success = res === 0 || res === 1;
  if (success !== t.successful) problems.push(`result code ${res} but archive says successful=${t.successful}`);

  if (problems.length) bad.push({ hash: t.hash, problems }); else ok++;
}
console.log(`${ok} of ${transactions.length} transactions verified: hash, signatures and result`);
for (const b of bad) console.log("FAILED", b.hash, b.problems.join("; "));
process.exit(bad.length ? 1 : 0);
