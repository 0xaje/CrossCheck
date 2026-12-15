// Reads Crosscheck's live verdict for an asset on testnet, with the generated client.
// Free: the call is simulated against the current ledger; nothing is signed or sent.
//
//   npm install && npm run example            # BTC (builds, then runs with Node 22.18+)
//   npm run example -- ETH                   # any configured asset symbol
import { Client, networks, type Asset } from "../dist/index.js";

const STATUS = ["fresh", "missing", "stale", "invalid", "outvoted"];
const VERDICT = ["prices agree", "too few fresh sources", "no majority agrees"];

const symbol = process.argv[2] ?? "BTC";
const crosscheck = new Client({
  ...networks.testnet,
  rpcUrl: "https://soroban-testnet.stellar.org",
  // Any existing account works as the source of a read; this one is the testnet admin's public address.
  publicKey: "GC5GYMBRBSFQD3E2JAAWZD4T4KHRTAY3RQDTAJEV2JDSXWLSHEHKQYUR",
});

const asset: Asset = { tag: "Other", values: [symbol] };
const decimals = (await crosscheck.decimals()).result;
const { result: check } = await crosscheck.check({ asset });
const { result: price } = await crosscheck.lastprice({ asset });

const fmt = (v: bigint) => (Number(v) / 10 ** decimals).toLocaleString("en-US", { maximumFractionDigits: 4 });
console.log(`${symbol}: ${VERDICT[check.verdict]}`);
console.log(`price for a pool: ${price ? `$${fmt(price.price)} (as of ${new Date(Number(price.timestamp) * 1000).toISOString()})` : "none"}`);
console.log(`gap among the sources used: ${(Number(check.spread_bps) / 100).toFixed(2)}%`);
for (const r of check.readings) {
  console.log(`  ${r.oracle}  ${r.price > 0n ? `$${fmt(r.price)}` : "-"}  ${STATUS[r.status]}`);
}
