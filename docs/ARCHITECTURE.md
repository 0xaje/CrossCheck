# Architecture

Crosscheck has three parts: Soroban contracts on Stellar testnet, a static website that reads and writes the ledger straight from the visitor's browser, and a developer kit. There is **no backend**: no server, no database, no keys held by us. Everything a visitor sees is read from Stellar RPC or Horizon, and everything they do is signed in their own wallet.

```
 Price sources (testnet)                 Crosscheck (Soroban)                    Consumers
 ─────────────────────────               ─────────────────────────────           ──────────────────────────
 Reflector  CCYOZJ… (SEP-40) ─────┐      lastprice(asset)  SEP-40                 Blend v2 pool "Crosschecked"
 RedStone feeds ─ redstone-adapter ┼──▶  check(asset)      verdict + readings ──▶  (oracle = Crosscheck)
 Chainlink proxy ─ chainlink-adapter┘    refresh(asset)    same, as a tx          Any SEP-40 reader
                                          queue_set_feed → apply (timelock)       crosscheck-client (TS)
                                          propose_admin → accept_admin             Website
```

## Contracts (`contracts/`)

| Crate | Role |
|---|---|
| `crosscheck` | The price check. Per asset, a feed lists 1–5 sources, each with its own heartbeat, plus `min_sources`, `max_dev_bps` and an optional `hold_secs` fallback. |
| `redstone-adapter` | Presents RedStone's testnet feeds (not SEP-40) as SEP-40, 8 decimals. |
| `chainlink-adapter` | Presents Chainlink's Stellar Data Feeds proxy (`latest_round`) as SEP-40, 8 decimals. |
| `demo-oracle` | DEMO ONLY. Passes Reflector through; anyone may move a price for 5 minutes, so visitors can replay the attack. |
| `faucet` | DEMO ONLY. Fixed test-token amounts, once per wallet per day, no admin. |

### How a verdict is reached (`evaluate` in `contracts/crosscheck/src/lib.rs`)

1. **Read every source** in the same call. A source that fails or returns nothing is `Missing`; a non-positive price, a timestamp more than 60 s in the future, or a price that overflows or rounds to zero when rescaled to 7 decimals is `Invalid`; one older than its heartbeat is `Stale`.
2. **Too few fresh** (fewer than `min_sources`): verdict 1, no price.
3. **All fresh sources within the band** of their median: verdict 0, the price is the median.
4. **Otherwise, majority:** take the fresh sources within the band of the overall median; their median is the candidate price. The sources within the band of that candidate must be a **strict majority of the fresh sources** and at least `min_sources`. If so: verdict 0, the candidate is the price, the others are marked `Outlier`. If not: verdict 2, no price.
5. The **timestamp** returned is the oldest among the sources used (conservative). Heartbeats stay at or below 24 h because Blend refuses older prices.
6. With `hold_secs > 0`, `lastprice` keeps serving the last agreed price for at most that long once agreement is lost. A manipulated source can't move a held price, and a new feed configuration clears it.

Cost: a Blend borrow priced through a three-source read used 15.0 million CPU instructions on testnet (tx `14d256b8…`, docs/EVIDENCE.md), against a limit of 400 million per transaction.

### Admin and storage

- Instance storage: admin, proposed admin, base, decimals, timelock delay, asset list. Persistent: one `Feed` and at most one `Pending` change per asset. Temporary: the last agreed price per asset (fallback only).
- Every TTL is extended on use (30-day threshold, 60-day extension).
- Events: `FeedQueued`, `FeedApplied`, `FeedCancelled`, `AdminProposed`, `AdminChanged`.
- No upgrade function. A new version is a new contract; earlier versions stay live as a record (see `docs/EVIDENCE.md`).

## Website (`web/`)

Vite + React + TypeScript, a static build (`npm run build` → `web/dist`) that any static host can serve.

| Module | Job |
|---|---|
| `lib/config.ts` | Every testnet address (must match `deployments/testnet.env`) |
| `lib/chain.ts` | Reads by simulation (free), transactions built with the Stellar JS SDK and signed in the visitor's wallet, failure reasons read from RPC |
| `lib/wallet.ts` | Stellar Wallets Kit: Varial (Freighter), xBull, Lobstr, Albedo, Hana and others |
| `lib/live.ts` | Live hooks: the verdict every 20 s, the latest ledger, a transaction looked up on Horizon |
| `lib/pools.ts` | *Check a pool*: reads any Blend v2 pool (mainnet read-only, or testnet), its reserves and oracle, second opinions from Reflector and RedStone, and DEX depth from Horizon |
| `lib/evidence.ts` | The transactions behind every claim, checked against the ledger when the Evidence page opens |
| `pages/` | Home, Try the attack, Check a pool, Launch a protected pool, Evidence, Developers |

## Developer kit (`packages/crosscheck-client`)

A typed client generated from the deployed contract by the Stellar JS SDK's binding generator, with a runnable example. `llms.txt` and `skill.md` describe the integration for AI agents. `packages/crosscheck-mcp` is a read-only MCP server (official TypeScript SDK, stdio) with four tools: `list_assets`, `get_price`, `explain_verdict`, `check_pool`. It holds no keys; every tool is a simulated read.

## Reproducibility and CI (`.github/workflows/ci.yml`)

- Rust 1.100.1 is pinned in `rust-toolchain.toml`. `stellar contract build` reproduces the deployed code byte for byte; `deployments/wasm-hashes.txt` lists the on-chain hashes, and CI rebuilds on Linux and compares.
- CI also runs every test, five minutes of coverage-guided fuzzing (`contracts/crosscheck/fuzz`), and the website build.
