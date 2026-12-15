# Changelog

What changed, newest first. Contract versions are separate deployments on Stellar testnet; every earlier version is kept live as a record. Transactions for each claim are in [`docs/EVIDENCE.md`](docs/EVIDENCE.md).

## Website and developer kit

### 15 Dec 2026
- **Repay and withdraw in *Try the attack*:** two new steps finish the loan. *Repay* reads each pool's debt (debt tokens × the pool's current debt rate), adds 0.01% for interest while signing, and repays it; *Withdraw* takes the 500 tXLM collateral back once a pool is repaid. Both stay available after a reload, whenever there is a debt or collateral to act on. Run with a real wallet the same evening: both loans repaid and both collateral positions returned, 4 transactions in `docs/EVIDENCE.md`.
- **Evidence archive:** the 21 real-wallet transactions are cited in `docs/EVIDENCE.md`, archived and verified offline (166 of 166), and the key ones are on the website's Evidence page. `archive.mjs` is now append-only, so a saved record is never rewritten.
- **Real-wallet run:** *Try the attack* and *Launch a pool* (with *Launch everything*) run end to end on the live site with the Varial wallet from a new testnet account: the 3,000 borrow was refused (#1205), the honest 20 borrow and the single-source 3,000 borrow went through, and the launched pool is active and priced by its own Crosscheck. Every transaction is listed in [`docs/TESTING.md`](docs/TESTING.md).
- **One wallet button:** connect and disconnect only from the top bar, on every page and screen size (it was hidden on phones). Connected, it shows your address; one click on it disconnects (it reads *Disconnect* on hover). *Try the attack* and *Launch a pool* no longer have their own connect buttons; they show whether you are connected.
- **Faster *Check a pool*:** independent reads go out together, each source's decimals are read once, a provider that refuses rests for 5 s while the others answer, and the pool appears at once with each asset filling in as it is read. Measured on the live site before (7.1 s for YieldBlox, about 4 s for the others) and locally after (1.6 to 3.3 s, six checks back to back); the verdicts for all 8 YieldBlox assets were identical before and after.
- **Launch everything:** one button runs every remaining launch step in order, so you only approve the wallet requests (10 for two assets), with no clicks between them. It stops at once on an error or a rejected signature. The number of signatures is unchanged: each Soroban transaction makes one contract call, and Blend needs its steps as separate calls.
- **Verified source:** the website reads each deployed contract's code hash from the ledger and compares it with the reproducible build of this repository: a badge on Home, a full table on Developers, and a line on *Check a pool* for any pool priced by Crosscheck. The MCP server's `check_pool` reports the same.
- **Blend v2.1:** checked on mainnet; its pool, pool factory and backstop run the same code as v2, the code our tests use. Compatible, nothing to change.
- **README:** a *Fastest way to judge* table at the top, and run steps for the MCP server.
- **Test report:** [`docs/TESTING.md`](docs/TESTING.md), a full run of every check (contracts, rule port, evidence, MCP server, client, secret scan, live website, keyboard and layout), with what was not tested.
- **Keyboard:** a *Skip to content* link; after each page change, focus moves to the new page's heading; text inputs and selects show a focus ring again. Checked on all six pages: every control has a name, one heading per page, no positive tab order.
- **Secret scan in CI:** gitleaks 8.30.1 (official release, checksum verified) scans every commit with its default rules plus a rule for Stellar secret seeds (`.gitleaks.toml`).
- **MCP server** (`packages/crosscheck-mcp`): read-only tools for AI agents, `list_assets`, `get_price`, `explain_verdict` and `check_pool` (any Blend v2 pool, mainnet read only). It holds no keys and signs nothing. A live test through the official MCP client runs in CI.
- **Developers area** replaces Integrate: a docs sidebar, editor-style code panels (file tabs, line numbers, copy, download), a quickstart in the CLI, TypeScript, the plain SDK and Rust, the interface with types, verdict steps and errors, Blend integration, the TypeScript client, `llms.txt` and `skill.md` shown in full, security and limits, and this changelog. Old `#/integrate` links still work.
- **Fix:** the preview's source status codes now match the contract (1 missing, 2 stale). A test reads them from `lib.rs`.
- **Launch a protected pool:** choose the assets (tUSDC, tBTC, tXLM), each asset's sources and their maximum ages, the agreement band, how many sources must agree, the collateral factor and the timelock, within fixed limits. A live preview shows the verdict each asset would get right now, using Crosscheck's rule ported to TypeScript (`web/src/lib/verdict.ts`). The port is checked against 15 of the contract's own test cases in CI.
- **Hosting:** live at [crosscheck-five-flame.vercel.app](https://crosscheck-five-flame.vercel.app) (Vercel, free plan), deployed on every push to `main`.
- **Evidence archive:** every transaction cited in `docs/EVIDENCE.md` is saved with its signed envelope, result and effects in [`docs/evidence-archive/`](docs/evidence-archive/README.md). `scripts/evidence/verify.mjs` checks them offline, including after a testnet reset; CI runs it.
- **Accurate numbers:** the Home page's transaction count is read from the archive at build time, and CI fails if the test count it shows differs from what `cargo test` runs.
- **CI:** GitHub actions moved to their Node 24 versions.
- **Launch a protected pool (first version):** deploys your own Crosscheck and a Blend v2 pool priced by it from your wallet. It also brought a demo faucet for backstop tokens.
- **Developer kit:** a TypeScript client generated from the deployed contract (`packages/crosscheck-client`) with a runnable example, plus `llms.txt` and `skill.md` for AI agents.
- **Website:** Home with live verdicts, Try the attack, Check a pool (mainnet read-only and testnet), Evidence (each transaction checked against the ledger), and Integrate.

## Contracts

### Crosscheck v3 · 15 Dec 2026 · `CCOL7QQWQCWI47JY36M7NIVE26BCTCZDAUH54HGRVGVMVKLPX2K3MUG2`
- **Majority rule.** Prices from a strict majority of fresh sources that agree within the band set the median. Sources outside it are outvoted and reported (status 4, `Outlier`). With no majority there is no price.
  - In v2, one outlier among three sources removed the price, which paused borrowing and liquidations alike.
- Maximum source age capped at 86,400 s, because Blend refuses older prices. The Chainlink sources use 86,400 s (previously 90,000).
- The interface is unchanged (SEP-40 plus `check`, `refresh`, the timelock and the admin hand-over), so pools need no changes.
- Tests: 44 in the Crosscheck crate, including 7 new ones for the majority rule; 55 in the workspace. A coverage-guided fuzz target runs in CI.
- Registered as `unverified/crosscheck` in the Stellar Registry (testnet), now pointing at v3.

### Crosscheck v2 · 14 Dec 2026 · `CDS5XO4H5AW2TUS3ODDWWZKTI6SS3KJ7PIIW2QI5J4RJIYJM6PABOSPM`
- Moved to soroban-sdk 30.0.0. Tests load Blend v2's unmodified release contracts.
- Feed changes wait behind a timelock (1 h on testnet). Anyone may apply a change once it unlocks; the admin may cancel it.
- The admin role moves in two steps: the new admin must sign to accept.
- Optional fallback per feed (`hold_secs`, up to 1 h): serves only the last price the sources agreed on. Off on our feeds.
- Third source added: a Chainlink adapter (SEP-40 view over Chainlink's Data Feeds proxy on testnet).
- Rebuilds reproduce the deployed code byte for byte; the hashes are in `deployments/wasm-hashes.txt`.

### Crosscheck v1 · 14 Dec 2026 · `CCHCWJM2KBPC2JPNBG4I7LJYX6ZQODK2IR5AUDSBUOWG3PDEPCPXAGUO`
- First version: two sources (Reflector and RedStone through an adapter), median within a 2% band, a maximum age per source, and no price when they disagree.
