// Selected testnet receipts. The Evidence page checks their recorded outcomes against Horizon.
// Source: docs/EVIDENCE.md. `expect` is the outcome we claim: "success" or "failed" (a refusal recorded on purpose).
export type Ev = {
  hash: string;
  what: string;
  expect: "success" | "failed";
  shows?: string;
  notShows?: string;
};
export type EvGroup = { title: string; note: string; items: Ev[] };

export const RECEIPTS = {
  attackVerdict: {
    hash: "6649527bee42f7473fc9d523f1307b4d9780ab01d4a69551e3b5fbbd0002905e",
    what: "Crosscheck's verdict during the move: the demo feed is an outlier; Reflector and RedStone agree at $0.1182",
    expect: "success",
    shows: "The demo Crosscheck accepted a tXLM refresh call during the recorded price move.",
    notShows: "Which price any borrower received. The borrow receipts show pool outcomes.",
  },
  refusedBorrow: {
    hash: "30520afdbdcce4e53188ab6e64a1ac82737dbedafc4411bf49de3d9b21f64502",
    what: "Crosschecked pool refused the 3,000 tUSDC borrow: at the honest price, ~$59 of collateral can't support it (Blend error #1205)",
    expect: "failed",
    shows: "The 3,000 tUSDC borrow failed on the protected demo pool.",
    notShows: "How another pool would respond or whether a smaller borrow could succeed.",
  },
  honestBorrow: {
    hash: "a14bc82ec5fab1e0fdf9aec85f2b004cab5b76cddbae49f720a6452551c02e87",
    what: "During the attack, an honest 20 tUSDC borrow from the Crosschecked pool is lent: no pause",
    expect: "success",
    shows: "The protected demo pool transferred 20 tUSDC to the borrower.",
    notShows: "That the agreed price was correct in the market.",
  },
  singleSourceBorrow: {
    hash: "47f2317f5c594a26e2ab8939fd90e03ee447d1986991b5f2f92f4f07c21dc542",
    what: "Single-source pool lent 3,000 tUSDC against ~$59 of collateral",
    expect: "success",
    shows: "The single-source demo pool transferred 3,000 tUSDC to the borrower.",
    notShows: "How the protected pool would respond or how the collateral would trade in the market.",
  },
  launchOracle: {
    hash: "894e2bdb4caf4ba00e626acfa93a9f2ef3cc31d2d8a11b0cde690085275167f0",
    what: "Launch everything: deployed the account's own Crosscheck",
    expect: "success",
    shows: "A contract creation succeeded with the account and feed settings in the constructor arguments.",
    notShows: "That any Blend pool was already configured to use this oracle.",
  },
  launchPool: {
    hash: "347b4f34471e0faa3f554109e9a46140bd447fbd608976fd3b9cf8595d42aa7e",
    what: "Created a Blend pool priced by it",
    expect: "success",
    shows: "Blend's factory accepted the Testing my pool deployment with the named Crosscheck as oracle.",
    notShows: "That the new pool was active or had issued loans.",
  },
  launchActive: {
    hash: "ca51de977cfeb6349b4925d3081cdf70e0399233f4bb718ea037ba43c8c11694",
    what: "Blend set that pool to active (10th approval)",
    expect: "success",
    shows: "The new Blend pool accepted update_status.",
    notShows: "That the new pool had lending liquidity or borrowers.",
  },
  singleSourceRepay: {
    hash: "1b1a18f3cfb206c92048218a9ea8c2c6cce544f54259597e81437f04746393c9",
    what: "Single-source demo pool received a net 3,000.0069 tUSDC for repayment. Final positions were checked separately.",
    expect: "success",
    shows: "The single-source demo pool received 3,000.3069285 tUSDC and refunded 0.2999873, for a net payment of 3,000.0069412.",
    notShows: "A zero debt balance or Crosscheck oracle behavior. The withdrawal shows collateral returned, and a separate pool-state read shows the final position.",
  },
  crosscheckedWithdraw: {
    hash: "1ad00a4438a42391db6273641622b0a6075c65e5e95f7db72298fd554e8bf6d3",
    what: "Crosschecked demo pool returned 500 tXLM of collateral. This receipt covers that pool only.",
    expect: "success",
    shows: "The Crosschecked demo pool returned 500 tXLM to the borrower.",
    notShows: "The final debt or collateral balance. Those balances come from a separate pool-state read.",
  },
} satisfies Record<string, Ev>;

export const EVIDENCE: EvGroup[] = [
  {
    title: "Crosscheck's live verdicts, recorded on-chain",
    note: "Anyone can call refresh; its return value records the verdict and every source's price. Crosscheck v3, 15 Dec 2026, 10:09 UTC.",
    items: [
      {
        hash: "b23d9625f248a57559079cc2ee220b1dc0efb1cdc82204565b085f36945b121f",
        what: "BTC: prices agree (10 bps): Reflector, RedStone, Chainlink",
        expect: "success",
        shows: "A successful BTC refresh call to Crosscheck v3.",
        notShows: "Independent confirmation of the BTC market price or its freshness today.",
      },
      {
        hash: "524d1d27bb68b3a325f90fefb625c91a4edb07c308bdb9011ea79c0aa4994c76",
        what: "ETH: prices agree (27 bps)",
        expect: "success",
        shows: "A successful ETH refresh call to Crosscheck v3.",
        notShows: "Independent confirmation of the ETH market price or its freshness today.",
      },
      {
        hash: "c5b9e40f259e6e44bacecd2d445ee82d9901d6145878aebc2d8855ee966eaab4",
        what: "tBTC: prices agree (10 bps)",
        expect: "success",
        shows: "A successful tBTC refresh call to Crosscheck v3.",
        notShows: "Independent confirmation of tBTC's market price or its freshness today.",
      },
      {
        hash: "01a55c99a9ed83d32cb419ba6ae6b92a4c39f7e82451c4d4be7e5d2203593ed7",
        what: "tUSDC: prices agree (0 bps)",
        expect: "success",
        shows: "A successful tUSDC refresh call to Crosscheck v3.",
        notShows: "That tUSDC always trades at the recorded price.",
      },
    ],
  },
  {
    title: "The attack, replayed on testnet",
    note: "15 Dec 2026, from a new wallet, against the v3 demo. The demo feed was moved 100×. Crosscheck outvoted it with Reflector and RedStone, so the Crosschecked pool kept the honest price: it refused the 3,000 borrow and kept lending honestly. The single-source pool lent.",
    items: [
      {
        hash: "6a1d11230b0deb043058b3bfd733b3962f1a1eff6130c89036167415fefe64d1",
        what: "Demo price of tXLM moved 100× ($0.1182 → $11.82)",
        expect: "success",
        shows: "The demo oracle accepted a move_price call for tXLM.",
        notShows: "A change in the market price or an effect on other oracles.",
      },
      RECEIPTS.attackVerdict,
      RECEIPTS.refusedBorrow,
      RECEIPTS.honestBorrow,
      RECEIPTS.singleSourceBorrow,
    ],
  },
  {
    title: "Two sources that disagree: no price at all",
    note: "14 Dec 2026, Crosscheck v2's demo, where tXLM had two sources. With one against one there is no majority, so Crosscheck gave no price and the pool stopped. v3 behaves the same with two sources.",
    items: [
      {
        hash: "880f2dae03767f04468773b03b5eb997be10e509494f40db785e4a1ccf379ca9",
        what: "Verdict during the move: disagreement, 9,801 bps",
        expect: "success",
        shows: "The two-source v2 demo Crosscheck accepted a tXLM refresh call.",
        notShows: "The outcome of a loan request. The failed borrow has a separate receipt.",
      },
      {
        hash: "e09db9df10ad8c5be9fdab1457875b547b28af7afd96c9b4a3cfcc2c2c0cbb36",
        what: "Crosschecked pool refused the 3,000 tUSDC borrow: no price, no loan",
        expect: "failed",
        shows: "The 3,000 tUSDC borrow failed on the two-source v2 demo pool.",
        notShows: "How other pools would respond or whether that pool could lend later.",
      },
    ],
  },
  {
    title: "Safety rules, enforced on the ledger",
    note: "Recorded on Crosscheck v2, whose timelock code v3 keeps unchanged. Feed changes wait one hour in public; anyone can finish a change once it unlocks.",
    items: [
      {
        hash: "39a17a8f0067b3f34b4597550c992bfa3fcdc3ef91051be409f82f88a0e1f48f",
        what: "Admin queues a source change for BTC (unlocks after 3,600 s)",
        expect: "success",
        shows: "Crosscheck v2 accepted a queue_set_feed call for BTC.",
        notShows: "That the queued feed took effect. Applying it is a separate transaction.",
      },
      {
        hash: "c8b8d6d28fcbbd127c88136644951fea6593d27b5fed06ff6fe10e07e9fc4cbe",
        what: "Applying a change early is refused: error #6 StillLocked",
        expect: "failed",
        shows: "Crosscheck v2 rejected an apply call for ETH.",
        notShows: "Whether a later apply call on that feed would succeed.",
      },
      {
        hash: "d4d13a83c4eb01c9156bb9fffc4ad4dce8ba3efc0e8f0ec550da88e42d54ec71",
        what: "After the hour, a non-admin account applies it",
        expect: "success",
        shows: "Crosscheck v2 accepted an apply call for BTC.",
        notShows: "That changes to any other feed were applied.",
      },
      {
        hash: "5da265f8c062e4cdc9fc415a02eac8e9e48e74ecd05e5584bcf609a1f6c86270",
        what: "Faucet refuses a second claim within 24 h: error #2 TooSoon",
        expect: "failed",
        shows: "The demo faucet rejected this claim call without transferring tokens.",
        notShows: "Whether a different account or a later claim would succeed.",
      },
    ],
  },
  {
    title: "Run with a real browser wallet",
    note: "15 Dec 2026, 20:26–20:37 UTC. The project author ran Try the attack and Launch a pool on this website with the Varial wallet, from a new testnet account made for the test. Every step is listed in docs/EVIDENCE.md.",
    items: [
      {
        hash: "bb6227bde42945371b4c9e8ad907e000e38919b022d0bd76fd0f62072be2999d",
        what: "Demo tXLM price moved 100×",
        expect: "success",
        shows: "The demo oracle accepted this browser-wallet run's move_price call for tXLM.",
        notShows: "A change in the market price or an effect on other oracles.",
      },
      {
        hash: "527cd2411955277191cde539229a7a2f2a4f382cd83ebe8b99b55c61d57dffe0",
        what: "Crosschecked pool refused the 3,000 tUSDC borrow: at the agreed $0.1191, ~$59.57 of collateral can't support it (Blend #1205)",
        expect: "failed",
        shows: "The protected demo pool rejected this browser-wallet run's 3,000 tUSDC borrow.",
        notShows: "How other pools would respond or whether a smaller borrow could succeed.",
      },
      {
        hash: "c88c4291a94c823828d467fd87f32ff238beacbd29db48c3e1c24ff934b80e04",
        what: "Crosschecked pool still lent an honest 20 tUSDC during the attack",
        expect: "success",
        shows: "The protected demo pool transferred 20 tUSDC to the browser-wallet borrower.",
        notShows: "That the price used by the pool was correct in the market.",
      },
      {
        hash: "3ad57edc9d21a054ab57fa245a199403108d66c544d1137c35b183437de3806c",
        what: "Single-source pool lent 3,000 tUSDC on the fake price",
        expect: "success",
        shows: "The single-source demo pool transferred 3,000 tUSDC to the browser-wallet borrower.",
        notShows: "Whether another pool would lend or what the collateral would sell for.",
      },
      RECEIPTS.launchOracle,
      RECEIPTS.launchPool,
      RECEIPTS.launchActive,
      RECEIPTS.singleSourceRepay,
      RECEIPTS.crosscheckedWithdraw,
    ],
  },
  {
    title: "A protected pool, launched from the website",
    note: "15 Dec 2026, 10:46–10:47 UTC. A fresh account ran the Launch a protected pool page: its own Crosscheck (same code as v3), then a Blend v2 pool priced by it, opened and active. At 14:40–14:43 UTC another fresh account did the same with its own choices of assets and settings, read back from the ledger.",
    items: [
      {
        hash: "dabb01a82a5b995fc59da2e35cf0918002223054ad78c41d79c991798242b952",
        what: "Deployed its own Crosscheck from the installed v3 code",
        expect: "success",
        shows: "A contract creation succeeded with the account and feed settings in the constructor arguments.",
        notShows: "That a pool was already active or used this oracle.",
      },
      {
        hash: "d3dc10b5296f6d484a99cc7d9d3273d1835cfca302a0b5e4d4e0580f03dfae95",
        what: "Blend's pool factory created a pool whose oracle is that Crosscheck",
        expect: "success",
        shows: "Blend's factory accepted the My protected pool deployment with the named Crosscheck as oracle.",
        notShows: "That the pool was active or had issued loans.",
      },
      {
        hash: "3cbaf37361d582485e37c0b0a6ae2b906046c9c0b60510cc8057d078c08887a9",
        what: "tBTC listed as a reserve (tUSDC the same way)",
        expect: "success",
        shows: "The new pool accepted set_reserve for tBTC.",
        notShows: "A tBTC deposit or any liquidity in that reserve.",
      },
      {
        hash: "76753fb5980f70a8f6c57fa7a1922e5e4f207bac6db9865eed27c8bbedc346c9",
        what: "50,000 LP tokens deposited as the pool's backstop",
        expect: "success",
        shows: "The backstop accepted a 50,000 LP token deposit for the named pool.",
        notShows: "That borrowers had taken loans or that the pool had lendable reserves.",
      },
      {
        hash: "126b2e78550890a3807ed6114625560ab059f2a386ac7ff7cb9e53a5823e1ce8",
        what: "Blend set the pool to active",
        expect: "success",
        shows: "The new pool accepted update_status.",
        notShows: "That the pool had borrowers or lending liquidity.",
      },
      {
        hash: "afb18698a5fe2465371b6359cb9b62e5dd1958435eb8e3236f75574bc8b8cf90",
        what: "With chosen settings: a Crosscheck for tUSDC, tBTC and tXLM, tBTC band 1%, timelock 6 h",
        expect: "success",
        shows: "Contract creation succeeded with tUSDC, tBTC and tXLM feeds, a 1% tBTC band and a six-hour timelock.",
        notShows: "Whether a Blend pool used these settings to price a loan.",
      },
      {
        hash: "ff79bc0062c87d00db1133376eed366cd82d0d97ea15dfa65d40b17b92992316",
        what: "tUSDC listed at the chosen 90% collateral factor",
        expect: "success",
        shows: "The custom pool accepted set_reserve for tUSDC.",
        notShows: "The collateral factor from this operation alone. That setting was supplied when the reserve was queued.",
      },
      {
        hash: "f90b2188de66d9b0f781b492acd13f500520c209ec0eecc9f716ea2ebc4fe8b3",
        what: "That three-asset pool set to active",
        expect: "success",
        shows: "The custom three-asset pool accepted update_status.",
        notShows: "That the pool had borrowers or lending liquidity.",
      },
    ],
  },
  {
    title: "A real Blend pool priced by Crosscheck",
    note: "Blend v2's own release contracts, unmodified. Crosscheck v3 is the pool's price source.",
    items: [
      {
        hash: "11c9e86f4eb2ff2cabf5859e70a06dd910ca8c6e656bcc4cacfe8b63fcba8ab6",
        what: "Pool \"Crosschecked\" created with Crosscheck v3 as its oracle",
        expect: "success",
        shows: "Blend's factory accepted a deployment for Crosschecked with Crosscheck v3 as oracle.",
        notShows: "That the newly created pool was already active or lending.",
      },
      {
        hash: "46699eb4bde686dfb385e85fb705add2a8efc59f6f9918c7ca76ad29d30deeda",
        what: "Borrower: 1 tBTC collateral → 10,000 tUSDC, priced through three sources",
        expect: "success",
        shows: "The borrower sent 1 tBTC to the pool, which transferred 10,000 tUSDC back.",
        notShows: "The correctness of the oracle price or the borrower's later debt balance.",
      },
      {
        hash: "9d45f65cb9e05dac2ee8f94e762c9fb66896074ea8e7cab09c4c7db8e062dc19",
        what: "Registered as unverified/crosscheck in the Stellar Registry",
        expect: "success",
        shows: "The registry accepted a crosscheck registration for the Crosscheck v2 contract.",
        notShows: "An audit, endorsement or the alias's current target.",
      },
    ],
  },
];

export const RELATED_RECEIPTS: Ev[] = [
  {
    hash: "85c38b5263ae51c0ce11c8285482c57584ba26a42251348eb800c9cffc52d8e1",
    what: "Repaid the Crosschecked demo loan",
    expect: "success",
    shows: "The Crosschecked demo pool received 20.0020469 tUSDC and refunded 0.0020000, for a net payment of 20.0000469.",
    notShows: "A zero debt balance. The withdrawal and final pool-state read are separate records.",
  },
  {
    hash: "c49caefe7578fc005a4660d0286e85a6c578089ee83f9f4bc6643662a3c723cf",
    what: "Withdrew collateral from the single-source demo pool",
    expect: "success",
    shows: "The single-source demo pool returned 500 tXLM to the borrower.",
    notShows: "The final debt or collateral balance. Those balances come from a separate pool-state read.",
  },
];
