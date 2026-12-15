# Crosscheck

**Lending pools only lend when prices agree.**

Lending pools need a price for every asset they lend against. Most Stellar pools get it from one source. Crosscheck asks several independent price sources and gives a price only when a majority of them agree. One wrong or manipulated source is outvoted and named; with no majority there is no price, so the pool makes no loan instead of a bad one.

> **Stellar testnet only. Not audited.** Mainnet is on the roadmap. Built on Stellar.

**Live website:** [crosscheck-five-flame.vercel.app](https://crosscheck-five-flame.vercel.app) (reads Stellar testnet live; connect any Stellar wallet set to Testnet to try the attack or launch a pool).

## Fastest way to judge

| Time | Do this | What you see |
|---|---|---|
| 1 min | Open **[crosscheck-five-flame.vercel.app](https://crosscheck-five-flame.vercel.app)** | Live verdicts from three sources; the *Verified source* badge (the code on the ledger = this repository's build) |
| 2 min | [Evidence](https://crosscheck-five-flame.vercel.app/#/evidence) page | Every claim's transaction checked against the ledger in your browser |
| 3 min | [Try the attack](https://crosscheck-five-flame.vercel.app/#/attack) with any wallet set to Testnet | Move a price 100×: the single-source pool lends, the Crosschecked pool refuses |
| 2 min | One command, no key needed: `cd scripts/evidence && npm ci && node verify.mjs` | All 145 cited transactions verified offline: hash, signatures, result |
| 10+ min (first build) | `cargo test` | 55 tests, including the attack on Blend v2's own release contracts |
| 2 min | `cd packages/crosscheck-mcp && npm install && npm test` | The MCP server's tools called live through the official MCP client |

Everything is on Stellar **testnet**; contract IDs are under [Testnet deployment](#testnet-deployment), and what was and wasn't tested is in [`docs/TESTING.md`](docs/TESTING.md). Full steps: [How to run](#how-to-run).

**Who it's for:**
- **People launching a lending pool.** Use Crosscheck as the pool's price source, or launch a protected Blend pool with your own Crosscheck from the website.
- **People depositing in a pool.** *Check a pool* shows whether a pool's prices are crosschecked or rely on one source.
- **Developers and AI agents.** A typed TypeScript client, a read-only [MCP server](packages/crosscheck-mcp), [`llms.txt`](llms.txt) and an integration [`skill.md`](skill.md).

**Why it matters:** on 22 Feb 2026 a Blend pool lost about $10M. One thin Stellar market pushed USTRY's price from about $1.06 to about $107, and the pool trusted that single price. The pool's wrapper only compared each price with the same feed's previous price, and the manipulated price persisted across windows. On 14 Dec 2026 that pool's price source (`CD74A3…MXXR`) still read a single source.

**Project docs:**
- [`docs/EVIDENCE.md`](docs/EVIDENCE.md): every contract ID, transaction hash and measurement behind each claim.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): how the pieces fit, and how a verdict is reached.
- [`SECURITY.md`](SECURITY.md): threat model, admin powers, known limits, how to report a problem.
- [`docs/TESTING.md`](docs/TESTING.md): what was tested, how, and the results (and what was not tested).
- [`CHANGELOG.md`](CHANGELOG.md): what changed in each contract version and on the website.
- [`docs/BRAND.md`](docs/BRAND.md): name, logo, colours, type.
- [`MASTER_PLAN.md`](MASTER_PLAN.md): the product, the plan and every decision. [`AGENTS.md`](AGENTS.md): rules for anyone working on the code.

## How it works

For each asset, the admin chooses:
- **1–5 existing price sources** (on testnet today: Reflector, RedStone and Chainlink);
- **how long each source may go without updating** (its heartbeat, at most 24 h for Blend);
- **how many sources must agree** (`min_sources`);
- **how far apart they may be** (the band, 2% on our feeds).

`lastprice` then returns one of three results:

| Result | Meaning |
|---|---|
| **Prices agree** | All fresh sources are within the band, or a strict majority of them are (and at least `min_sources`). Returns the median of the sources that agree. Any source outside the band is **outvoted** and named in `check` |
| **No majority agrees** | For example one source against one. Returns no price, so the pool can't lend against that asset |
| **Too few fresh sources** | Returns no price |

`check` returns the same verdict with every source's reading and status; `refresh` does the same as a transaction anyone can send, which records the verdict on the ledger.

**Admin powers are limited and visible:**
- **Timelock.** Feeds set at deployment take effect at once. Every later change (add, replace or remove a feed) is queued and waits a fixed delay (1 hour on our testnet deployment), so pool users see it coming. Anyone can apply it once the wait is over; the admin can cancel it.
- **Two-step hand-over.** A new admin must accept the role with their own signature.
- **Events** for every queued, applied or cancelled change and every admin change.
- **No upgrade function.** A new version is a new contract.

**Optional fallback (off unless a feed turns it on).** When no majority agrees, `lastprice` keeps returning the last agreed price for at most `hold_secs` (1 hour maximum), then stops. A manipulated source can't move that price.

Crosscheck implements the part of the standard Stellar price-oracle interface (SEP-40) that lending pools use: `base`, `assets`, `decimals` and `lastprice`. Blend v2 pools use it with no changes to Blend.

## Status (15 Dec 2026)

| Piece | State |
|---|---|
| `contracts/crosscheck`: the price check, majority rule, timelock, fallback | 44 tests pass (unit, property, and against Blend's own release contracts); fuzzed; **v3 live on testnet** |
| `contracts/redstone-adapter`, `contracts/chainlink-adapter`: RedStone's and Chainlink's testnet feeds in the SEP-40 format | 2 + 2 tests; on testnet |
| `contracts/demo-oracle`, `contracts/faucet`: **demo only**, for *Try the attack* and *Launch a protected pool* | 4 + 3 tests; on testnet |
| Blend v2 integration | A live Blend pool priced by Crosscheck v3, with a real borrow; proven in tests with Blend's own contracts |
| Attack replay | On testnet: the demo price was moved 100×; Crosscheck outvoted it, so the Crosschecked pool refused the 3,000 tUSDC borrow (a **failed transaction on the ledger**, Blend error #1205) and still lent honestly during the attack; the single-source pool lent 3,000 against about $59 of collateral |
| Website (`web/`) | **Home** (live verdict ticket, read every 20 s), **Try the attack** (replay with your own wallet), **Check a pool** (any Blend v2 pool, mainnet read-only or testnet), **Launch a protected pool** (your own Crosscheck and Blend pool, from your wallet), **Evidence** (every linked transaction checked against the ledger on load), **Developers** (docs with a sidebar, code in CLI, TypeScript, plain SDK and Rust, the interface and errors, `llms.txt` and `skill.md` in full, security and limits, changelog) |
| Developer kit | [`packages/crosscheck-client`](packages/crosscheck-client): a typed client generated from the deployed contract, with a runnable example; [`packages/crosscheck-mcp`](packages/crosscheck-mcp): a read-only MCP server (price, explain a verdict, check any Blend pool) that holds no keys; [`llms.txt`](llms.txt) and [`skill.md`](skill.md) for AI agents |
| Reproducible builds and CI | `stellar contract build` reproduces the deployed code byte for byte ([`deployments/wasm-hashes.txt`](deployments/wasm-hashes.txt)); [CI](.github/workflows/ci.yml) runs every test, rebuilds and compares the hashes on Linux, fuzzes for 5 minutes, builds the website and verifies the evidence archive |
| Stellar Registry | `unverified/crosscheck` on testnet, pointing at v3 |
| Verified source | Every deployed contract's code hash, read live from the ledger, equals a reproducible build of this repository: shown as a badge on the website, on *Check a pool* for any pool priced by Crosscheck, and by the MCP server's `check_pool` |
| Blend v2.1 | Compatible, nothing to change: v2.1's pool, pool factory and backstop run the same code as v2 (hashes read from mainnet on 15 Dec: pool `a41fc53d…`, factory `31328050…`, backstop `c1f4502a…`), the exact code our tests run; only the Comet LP behind the backstop is new |

**What's not real money:**
- **In tests**, price sources are settable mock oracles.
- **On testnet**, the pools' tokens (`tBLND`, `tUSDC`, `tBTC`, `tXLM`) are test tokens we issued. **Their prices are live** from Reflector, RedStone and Chainlink (BTC and USDC; XLM in the demo).

## Testnet deployment

| Contract | ID |
|---|---|
| Crosscheck v3 | `CCOL7QQWQCWI47JY36M7NIVE26BCTCZDAUH54HGRVGVMVKLPX2K3MUG2` |
| Blend v2 pool "Crosschecked" (price source = Crosscheck v3) | `CCPFBER5JQDNGETS5YLVFPMHKP4VMNO2BOXJHHYIQXGGT3W324L734QG` |
| Chainlink adapter | `CCGTZ374FPK5LYZDVHWPSNR2TISHCS3LYZBDRX7CPCDWTLUVWPZNB5BR` |
| RedStone adapter | `CAT3YOTIGO3EO4GIOUZQNEGKCG6QPGFEG4BIGVFTFIZ3FEHOU5JNJY5L` |
| Stellar Registry name (testnet, open "unverified" channel) | `unverified/crosscheck` → Crosscheck v3 |
| Demo contracts, tokens, and earlier versions (v1, v2, kept live as a record) | [`deployments/testnet.env`](deployments/testnet.env) and [`docs/EVIDENCE.md`](docs/EVIDENCE.md) |

**A borrow priced through Crosscheck v3:** 1 tBTC collateral → 10,000 tUSDC, tx [`46699eb4…`](https://stellar.expert/explorer/testnet/tx/46699eb4bde686dfb385e85fb705add2a8efc59f6f9918c7ca76ad29d30deeda) (ledger 6,261,116). On v2, a borrow through a three-source read used 15.0M CPU instructions against testnet's 400M per-transaction limit.

**Blend contracts used:** Blend's own release builds, unmodified, in `contracts/crosscheck/testdata/blend` (MIT; source and hashes in `NOTICE.md` there). Their hashes match Blend's own testnet deployment.

## How to run

**Website** (Node 22+): reads testnet directly; no backend, no keys. Wallet actions are signed in the visitor's own wallet.

```bash
cd web && npm install && npm run dev      # then open http://localhost:5173
```

**Contracts.** Requirements: Rust with the `wasm32v1-none` target (1.100.1 is pinned in `rust-toolchain.toml` and installs automatically) and Stellar CLI 30.x.

```bash
cargo test                                # all 55 tests, including the real Blend v2 pool and the attack replay

stellar contract build                    # reproduces the deployed code; compare:
cd target/wasm32v1-none/release && sha256sum -c ../../../deployments/wasm-hashes.txt

cd contracts/crosscheck/fuzz && cargo +nightly fuzz run verdict   # coverage-guided fuzzing (Linux or WSL)
```

**Read a live verdict** (a simulation: no key or fee; any existing account works as the source):

```bash
stellar contract invoke --id CCOL7QQWQCWI47JY36M7NIVE26BCTCZDAUH54HGRVGVMVKLPX2K3MUG2 \
  --source-account GC5GYMBRBSFQD3E2JAAWZD4T4KHRTAY3RQDTAJEV2JDSXWLSHEHKQYUR \
  --network testnet --send no -- check --asset '{"Other":"BTC"}'
```

**Check the evidence archive** (works offline, and after a testnet reset): every cited transaction's signed envelope and result are in [`docs/evidence-archive/`](docs/evidence-archive/README.md).

```bash
cd scripts/evidence && npm ci && node verify.mjs   # every archived transaction verified (145 on 15 Dec)
```

**MCP server** (Node 22.18+): read-only tools for AI agents; `npm test` calls every tool live through the official MCP client.

```bash
cd packages/crosscheck-mcp && npm install && npm test
```

**TypeScript** (Node 22.18+):

```bash
cd packages/crosscheck-client && npm install && npm run example -- ETH
```

On Windows, if linking fails with `LNK1104`, the folder path is too long. Set `CARGO_TARGET_DIR` to a short path such as `C:\cc`.

**Redeploy everything yourself on testnet** (free; test XLM comes from Friendbot):

```bash
stellar keys generate crosscheck-admin --network testnet --fund
OUT=deployments/my-testnet.env bash scripts/deploy-blend-testnet.sh       # Blend infrastructure and test tokens
OUT=deployments/my-testnet.env bash scripts/deploy-crosscheck-testnet.sh  # adapters, Crosscheck, pool, one borrow
OUT=deployments/my-testnet.env bash scripts/deploy-demo-testnet.sh        # optional: the demo-only Try the attack setup
```

## Design notes and known limits

- **Freshness is per source.** RedStone and Chainlink push on price moves or on a heartbeat (Chainlink's testnet USDC feed updates every 24 h). A single global max-age would silently drop them.
- **A majority, not a unanimity.** One bad source among three is outvoted and the pool keeps running, liquidations included. Two sources that disagree can't outvote each other, so that asset has no price until they agree again (`test_blend::crosschecked_pool_pauses_then_recovers`).
- **It can't outvote a majority.** If most sources fail the same way, Crosscheck follows them. Independent sources are the defence.
- **Sources must quote the same base.** The admin's configuration is trusted for that; Crosscheck doesn't convert between bases.
- **The returned timestamp is the oldest among the sources used.** Conservative; Blend refuses prices older than 24 h, so heartbeats stay at or below 24 h.
- **SEP-40 subset.** `resolution`, `price` (historical) and `prices` are not implemented; lending pools don't use them.
- **Not audited.** Testnet only.

## Roadmap

- **Mainnet launch.** Deploy Crosscheck reading Reflector, RedStone and Chainlink mainnet for XLM, USDC, BTC, EURC and USTRY. The admin key goes in the owner's own wallet.
- **Audit** before any pool relies on it with real funds.

## License

[MIT](LICENSE). Blend's release builds in `contracts/crosscheck/testdata/blend` are MIT, by Script3 (see `NOTICE.md` there).

"Stellar" is a trademark of the Stellar Development Foundation. This is independent software, not affiliated with, sponsored or endorsed by the Stellar Development Foundation.
