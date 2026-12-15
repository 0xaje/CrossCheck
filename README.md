# Crosscheck

**Lending pools only lend when prices agree.**

Lending pools need a price for every asset they lend against. Most Stellar pools get it from one source. Crosscheck asks several independent price sources and gives a price only when they agree. If one source is wrong or manipulated, lending pauses instead of losses happening.

**Who it's for:**
- **People launching a lending pool.** Use Crosscheck as the pool's price source.
- **People depositing in a pool.** See whether that pool's prices are crosschecked or rely on one source (coming: *Check a pool*).

**Why it matters:** on 22 Feb 2026 a Blend pool lost about $10M. One thin Stellar market pushed USTRY's price from about $1.06 to about $107, and the pool trusted that single price. The pool's wrapper only compared each price with the same feed's previous price, and the manipulated price persisted across windows. On 14 Dec 2026 that pool's price source (`CD74A3…MXXR`) still read a single source.

**Project docs:**
- [`MASTER_PLAN.md`](MASTER_PLAN.md): the product, the plan and the decisions.
- [`docs/EVIDENCE.md`](docs/EVIDENCE.md): every contract ID, tx hash and measurement.
- [`AGENTS.md`](AGENTS.md): rules for anyone working on the code.

## How it works

For each asset, the admin chooses:
- **1–5 existing price sources** (on testnet today: Reflector, RedStone and Chainlink);
- **how long each source may go without updating** (its heartbeat);
- **how many sources must be fresh**;
- **how far any source may sit from the middle price.**

`lastprice` then returns one of three results:

| Result | Meaning |
|---|---|
| **Prices agree** | Returns the middle (median) price |
| **Prices disagree: paused** | Returns no price, so the pool can't lend against it |
| **Not enough fresh prices** | Returns no price |

`check` returns the same verdict with each source's reading, for dashboards.

**Admin powers are limited and visible:**
- **Timelock.** Feeds set at deployment take effect at once. Every later change (add, replace or remove a feed) is queued and waits a fixed delay (1 hour on testnet), so pool users see it coming. Anyone can apply it once the wait is over; the admin can cancel it.
- **Two-step hand-over.** A new admin must accept the role with their own signature.
- **Events** for every queued, applied or cancelled change and every admin change.

**Optional fallback (off unless a feed turns it on).** When sources stop agreeing, `lastprice` keeps returning the last price they *did* agree on, for at most `hold_secs` (1 hour maximum), then stops. A manipulated source can't move that price. This keeps liquidations possible during a short incident.

Crosscheck implements the part of the standard Stellar price-oracle interface (SEP-40) that lending pools use: `base`, `assets`, `decimals` and `lastprice`. Blend v2 pools use it with no changes to Blend.

## Status (15 Dec 2026, work in progress)

**Crosscheck runs on Stellar testnet only. Mainnet is on the roadmap.**

| Piece | State |
|---|---|
| `contracts/crosscheck`: the price check, timelock, fallback | Built; 37 tests pass (incl. property tests); on testnet |
| `contracts/redstone-adapter`: makes RedStone's testnet feeds readable in the standard format | Built; 2 tests; on testnet |
| `contracts/chainlink-adapter`: makes Chainlink's Stellar Data Feeds readable in the standard format | Built; 2 tests; on testnet |
| `contracts/demo-oracle`, `contracts/faucet`: **demo only**, for *Try the attack* | Built; 4 + 3 tests; on testnet |
| Blend v2 integration | Proven in tests with Blend's own contracts, and on testnet with a live pool |
| Attack replay | Runs in `cargo test`, and **on testnet**: a visitor moved the demo price 100×, the single-source demo pool lent 3,000 tUSDC against about $59 of collateral, and the Crosschecked demo pool refused. The refusal is a **failed transaction on the ledger** with its reason (`docs/EVIDENCE.md`) |
| Evidence | Every claim in `docs/EVIDENCE.md` links to a testnet transaction: verdicts recorded with `refresh`, refusals recorded as failed transactions (timelock, attack, faucet) via `scripts/evidence/` |
| Stellar Registry | Registered as `unverified/crosscheck` on testnet |
| Website (`web/`) | Built, runs locally; not yet hosted. **Home** with a live view of all three sources (read from the ledger every 20 s), **Try the attack** (visitors replay it with their own wallet; the refused borrow is recorded on-chain as a failed transaction), **Check a pool**, **Evidence** (checks every linked transaction against the ledger on load), **Integrate** |
| *Check a pool* web page | Built. Reads any Blend v2 pool live (mainnet read-only, or testnet): where each asset's price comes from, second opinions from Reflector and RedStone, whether Crosscheck's rule would agree today, and how much the Stellar DEX could absorb. Nothing is signed |
| Pool setup for admins | Planned |

**What's mocked:**
- **In tests**, all price sources are settable mock oracles.
- **On testnet**, the pool's tokens (`tBLND`, `tUSDC`, `tBTC`) are test tokens we issued. **Their prices are live** from Reflector, RedStone and Chainlink (BTC and USDC).

## Testnet deployment

| Contract | ID |
|---|---|
| Crosscheck | `CDS5XO4H5AW2TUS3ODDWWZKTI6SS3KJ7PIIW2QI5J4RJIYJM6PABOSPM` |
| Chainlink adapter | `CCGTZ374FPK5LYZDVHWPSNR2TISHCS3LYZBDRX7CPCDWTLUVWPZNB5BR` |
| RedStone adapter | `CAT3YOTIGO3EO4GIOUZQNEGKCG6QPGFEG4BIGVFTFIZ3FEHOU5JNJY5L` |
| Blend v2 pool "Crosschecked" (price source = Crosscheck) | `CCEAGQIOLTGRHBQAV5QU3K6ZEKIEM4P7QUWMTX55O7QM47IZKVBVVAYQ` |
| Stellar Registry name (testnet, open "unverified" channel) | `unverified/crosscheck` → Crosscheck |
| Other contracts, tokens and the first version (v1) | see `deployments/testnet.env` and `docs/EVIDENCE.md` |

**A borrow priced through Crosscheck (3 sources):** 1 tBTC collateral → 10,000 tUSDC, tx [`14d256b8…`](https://stellar.expert/explorer/testnet/tx/14d256b8991872f5eba1d2679a36263a4428502449cba29b4a18948b994eb84d). It used 15.0M CPU instructions against testnet's 400M per-transaction limit.

**Blend contracts used:**
- Blend's own release builds, unmodified, in `contracts/crosscheck/testdata/blend` (MIT; source and hashes in `NOTICE.md` there).
- Their hashes match Blend's own testnet deployment: pool `a41fc53d…`, backstop `c1f4502a…`, factory `31328050…`, emitter `438a5528…`.

## How to run

**Website:** `cd web && npm install && npm run dev`, then open http://localhost:5173. It reads testnet directly; no backend, no keys. Wallet actions are signed in the visitor's own wallet.


Requirements: Rust with the `wasm32v1-none` target (the exact version, 1.100.1, is pinned in `rust-toolchain.toml` and installs automatically), and Stellar CLI 30.x. Contracts use soroban-sdk 30.0.0. `stellar contract build` reproduces the exact WASM hashes deployed on testnet (listed in `docs/EVIDENCE.md`).

```bash
# All tests, including the real Blend v2 pool, the attack replay and the property tests
cargo test

# Read a live verdict on testnet. This is a simulation: no key or fee is needed,
# and any public account address works as the source.
stellar contract invoke --id CDS5XO4H5AW2TUS3ODDWWZKTI6SS3KJ7PIIW2QI5J4RJIYJM6PABOSPM \
  --source-account GC5GYMBRBSFQD3E2JAAWZD4T4KHRTAY3RQDTAJEV2JDSXWLSHEHKQYUR \
  --network testnet --send no -- check --asset '{"Other":"BTC"}'
```

On Windows, if linking fails with `LNK1104`, the folder path is too long. Set `CARGO_TARGET_DIR` to a short path such as `C:\cc`.

To redeploy everything yourself on testnet (free; test XLM comes from Friendbot):

```bash
stellar keys generate crosscheck-admin --network testnet --fund
OUT=deployments/my-testnet.env bash scripts/deploy-blend-testnet.sh       # step 1: Blend infrastructure and test tokens
OUT=deployments/my-testnet.env bash scripts/deploy-crosscheck-testnet.sh  # step 2: adapters, Crosscheck, pool, one borrow
OUT=deployments/my-testnet.env bash scripts/deploy-demo-testnet.sh        # optional: the demo-only Try the attack setup
```

## Design notes and known limits

- **Freshness is per source.** RedStone and Chainlink push on price moves or on a heartbeat (Chainlink's testnet USDC feed updates every 24 h). A single global max-age (e.g. 1h) would silently drop them.
- **Fails closed by default.** While sources disagree, the pool can't price that asset for anyone, liquidations included. `test_blend::crosschecked_pool_pauses_then_recovers` shows the pause and the recovery. The opt-in fallback bounds this, and is off on our testnet feeds.
- **Sources must quote the same base.** The admin's configuration is trusted for that; Crosscheck doesn't convert between bases.
- **The returned timestamp is the oldest fresh source's.** This is conservative; Blend rejects prices older than 24h.
- **SEP-40 subset.** `resolution`, `price` (historical) and `prices` are not implemented; lending pools don't use them.
- **Not audited.** Testnet only.

## Roadmap

- **Mainnet launch.** Deploy Crosscheck reading Reflector, RedStone and Chainlink mainnet for XLM, USDC, BTC, EURC and USTRY. Estimated about 31–33 XLM in fees and reserves. The admin key goes in the owner's own wallet.
- **Audit** before any pool relies on it with real funds.
