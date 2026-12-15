// The transactions behind every claim. Each one is checked live against the ledger when the Evidence page opens.
// Source: docs/EVIDENCE.md. `expect` is the outcome we claim: "success" or "failed" (a refusal recorded on purpose).
export type Ev = { hash: string; what: string; expect: "success" | "failed" };
export type EvGroup = { title: string; note: string; items: Ev[] };

export const EVIDENCE: EvGroup[] = [
  {
    title: "Crosscheck's live verdicts, recorded on-chain",
    note: "Anyone can call refresh; its return value records the verdict and every source's price. 14 Dec 2026, 23:42 UTC.",
    items: [
      { hash: "6809f209024997727eb66a62a8f1e845350265fac769f926783df1fc88cc3ded", what: "BTC: prices agree (13 bps): Reflector, RedStone, Chainlink", expect: "success" },
      { hash: "0b40a3f79b1812296ef403d3bea95a2d69e208a152b7a3224d345fea61aa807d", what: "ETH: prices agree (15 bps)", expect: "success" },
      { hash: "ae6a0fb72272919f852b591eeab581e576f0083ba9831ce086c6ebb299189e69", what: "tBTC: prices agree (13 bps)", expect: "success" },
      { hash: "0ba5b45efec1bc0aa889971d67c736a62b3adc294db1716f763ce0a04b6517f2", what: "tUSDC: prices agree (0 bps)", expect: "success" },
    ],
  },
  {
    title: "The attack, replayed on testnet",
    note: "Runs on 14 Dec 2026 with the demo pools. The demo price was moved 100×; the single-source pool lent, the Crosschecked pool refused the same borrow, and the refusal is on the ledger.",
    items: [
      { hash: "980c155f94360d4ee0cd27fa1ccee5c522fa2524f45d1c71417d47856101d892", what: "Demo price of tXLM moved 100× ($0.1179 → $11.79)", expect: "success" },
      { hash: "95c962bac3163068bb989173940b22d6bc44f83c8096bf83b5627ee374b91278", what: "Single-source pool lent 3,000 tUSDC against ~$59 of collateral", expect: "success" },
      { hash: "880f2dae03767f04468773b03b5eb997be10e509494f40db785e4a1ccf379ca9", what: "Crosscheck's verdict during the move: disagreement, 9,801 bps", expect: "success" },
      { hash: "e09db9df10ad8c5be9fdab1457875b547b28af7afd96c9b4a3cfcc2c2c0cbb36", what: "Crosschecked pool refused the same 3,000 tUSDC borrow: no price, no loan", expect: "failed" },
      { hash: "40f52250ee709443156d2178379a3eefa0599358e82e120b4643edc79c29da66", what: "After reset: an honest 20 tUSDC borrow from the Crosschecked pool is lent", expect: "success" },
    ],
  },
  {
    title: "Safety rules, enforced on the ledger",
    note: "Feed changes wait one hour in public. Anyone can finish a change once it unlocks.",
    items: [
      { hash: "39a17a8f0067b3f34b4597550c992bfa3fcdc3ef91051be409f82f88a0e1f48f", what: "Admin queues a source change for BTC (unlocks after 3,600 s)", expect: "success" },
      { hash: "c8b8d6d28fcbbd127c88136644951fea6593d27b5fed06ff6fe10e07e9fc4cbe", what: "Applying a change early is refused: error #6 StillLocked", expect: "failed" },
      { hash: "d4d13a83c4eb01c9156bb9fffc4ad4dce8ba3efc0e8f0ec550da88e42d54ec71", what: "After the hour, a non-admin account applies it", expect: "success" },
      { hash: "5da265f8c062e4cdc9fc415a02eac8e9e48e74ecd05e5584bcf609a1f6c86270", what: "Faucet refuses a second claim within 24 h: error #2 TooSoon", expect: "failed" },
    ],
  },
  {
    title: "A real Blend pool priced by Crosscheck",
    note: "Blend v2's own release contracts, unmodified. Crosscheck is the pool's price source.",
    items: [
      { hash: "c6345445dc66ed41fff8eb69a917ec44b3b4d25c6cee9faddb1b15a15f416970", what: "Pool \"Crosschecked\" created with Crosscheck as its oracle", expect: "success" },
      { hash: "14d256b8991872f5eba1d2679a36263a4428502449cba29b4a18948b994eb84d", what: "Borrower: 1 tBTC collateral → 10,000 tUSDC, priced through three sources", expect: "success" },
      { hash: "9d45f65cb9e05dac2ee8f94e762c9fb66896074ea8e7cab09c4c7db8e062dc19", what: "Registered as unverified/crosscheck in the Stellar Registry", expect: "success" },
    ],
  },
];
