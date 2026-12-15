# Testing

What was tested, how, and the result. Full run on **15 Dec 2026, 15:00–15:20 UTC**, at commit `f09cf7a`. Every check below reads real contracts and the live ledger; nothing is mocked. Anything **not** tested is listed at the end.

## Summary

| Area | How | Result |
|---|---|---|
| Contracts | `cargo test --workspace` (soroban-sdk 30.0.0) | ✅ 55 of 55 pass |
| Fuzzing | cargo-fuzz on the verdict, 5 minutes per CI run | ✅ no crash (CI run 10) |
| Reproducible build | `stellar contract build`, sha256 compared with the code on testnet | ✅ matches (CI) |
| Website's copy of the rule | `web/scripts/test-verdict.ts`: the contract's own test cases, plus status and verdict codes read from `lib.rs` | ✅ 16 of 16 |
| Evidence archive | `scripts/evidence/verify.mjs`, offline: hash, signatures and result of every cited transaction | ✅ 145 of 145 |
| MCP server | `packages/crosscheck-mcp`, `npm test`: the official MCP client calls every tool live | ✅ 8 of 8 checks |
| TypeScript client | `packages/crosscheck-client`, `npm run example` for BTC and ETH, from a clean install | ✅ live verdicts read |
| Secret scan | gitleaks 8.30.1 over every commit, plus a Stellar secret seed rule | ✅ nothing found |
| Live website | the six pages on [crosscheck-five-flame.vercel.app](https://crosscheck-five-flame.vercel.app), read in a browser | ✅ see below |
| Keyboard and layout | keyboard-only navigation; 375 px, 768 px and 1280 px | ✅ see below |
| CI | GitHub Actions, 8 jobs on every push | ✅ runs 2–10 pass; run 11 passed every job except fuzzing, still running when this was written |

## Contracts

```
crosscheck          44 passed   (unit tests, 6 property tests of 300 random cases each, attacks on Blend v2's own release contracts)
chainlink-adapter    2 passed
redstone-adapter     2 passed
demo-oracle          4 passed
faucet               3 passed
total               55 passed, 0 failed
```

Blend's contracts in the tests are its unmodified v2 release WASM (sha256 in `contracts/crosscheck/testdata/blend/NOTICE.md`). CI also fails if the test count shown on the website differs from what `cargo test` runs.

## The rule, in TypeScript

The Launch page previews each verdict before anything is signed, using Crosscheck's rule ported to TypeScript (`web/src/lib/verdict.ts`). It is checked three ways:
- 15 cases taken from the contract's own unit tests give the same verdicts, medians and statuses;
- a 16th case reads the `SourceStatus` and `Verdict` codes from `contracts/crosscheck/src/lib.rs`, so the two can't drift apart. This test found and fixed one mismatch on 15 Dec: the preview had "missing" and "stale" swapped;
- live: the preview equalled the deployed v3 contract's `check` exactly for tBTC (median 450600209430, spread 15 bps) and tUSDC (median 9998308, spread 0).

## Evidence

`node scripts/evidence/verify.mjs` checks all **145** transactions cited in [`EVIDENCE.md`](EVIDENCE.md) from the archive alone: it recomputes each hash from the signed envelope, verifies every ed25519 signature against the signing account, and reads the recorded result. Tampering was tested: one changed byte, or one flipped result, is caught. Result: **145 of 145 verified**.

On the live website, the Evidence page looks every listed transaction up on Horizon: **26 of 26 match the ledger**.

## Launch a protected pool, end to end

Run on testnet through the website's own code (a local build of the same page, signed with a test key in place of a wallet extension) with custom choices: three assets (tUSDC, tBTC, tXLM), tUSDC at a 90% collateral factor, tBTC with a 1% band, tXLM with two sources, timelock 6 h. 12 transactions, from Crosscheck deploy (`afb18698…`) to the pool set active (`f90b2188…`). The settings were read back from the ledger and match the choices. Details in [`EVIDENCE.md`](EVIDENCE.md).

The account was a fresh, throwaway testnet account; its key was deleted afterwards.

## MCP server

`npm test` builds the server, starts it over stdio with the official MCP client, and calls every tool against the live ledger:

| Check | Result |
|---|---|
| Four tools listed, every one marked read-only | ✅ |
| `list_assets`: BTC, ETH, tBTC, tUSDC with their sources | ✅ |
| `get_price BTC`: a price, with the verdict "prices agree" | ✅ |
| `explain_verdict eth`: three sources fresh, used, with ages | ✅ |
| `get_price DOGE`: refused, "not configured" | ✅ |
| `check_pool` on our pool: recognised as priced by a Crosscheck | ✅ |
| `check_pool` on the single-source demo pool: recognised as not | ✅ |
| `check_pool` on YieldBlox (mainnet, read only): "on ice", not a Crosscheck | ✅ |
| `get_price` with a malformed contract address: refused by input validation | ✅ |

The YieldBlox reading agrees with the website's *Check a pool*, read separately: on ice, assets priced by a single source.

## Live website

Checked in a browser on the deployed site, at commit `f09cf7a`:

| Page | Checked | Result |
|---|---|---|
| Home | live verdicts; the figures | ✅ BTC and ETH "prices agree"; 145 archived transactions and 55 tests, as in the repository |
| Try the attack | loads | ✅ (a wallet run is the founder's, below) |
| Check a pool | YieldBlox on mainnet, read only | ✅ "On ice: no new borrowing"; single-source assets named |
| Launch a pool | suggested settings and live preview | ✅ tUSDC and tBTC on, 10 signatures, no problems |
| Evidence | every transaction against Horizon | ✅ 26 of 26 |
| Developers | sections, code panels, agent files | ✅ 8 code panels; `llms.txt` and `skill.md` shown identical to the served files |

| Served | Result |
|---|---|
| `/llms.txt`, `/skill.md` | 200, `text/plain`, identical to the repository |
| Headers | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security` |
| Unknown path | 404 |
| Old `#/integrate` links | open Developers |

## Keyboard, accessibility and layout

- **Keyboard only:** Tab shows *Skip to content* first; Enter moves focus to the page. Opening a page from the menu moves focus to its heading, on all six pages. Code panel tabs move with the arrow keys. Inputs and selects show a focus ring.
- **Structure, on all six pages:** every link, button and input has a name; one `h1` per page; no positive `tabindex`; `lang="en"`.
- **Widths:** no sideways scrolling at 375 px (phone, light theme), 768 px (tablet) or 1280 px. Wide code and tables scroll inside their own panels.

## Added later on 15 Dec

**Blend v2.1 compatibility.** Blend's docs list a v2.1 deployment on mainnet. Its code hashes, read from the ledger:

| v2.1 contract (mainnet) | Code hash | Our test fixtures |
|---|---|---|
| Pool factory `CACUXR…63AL`, and the pool code it deploys | factory `31328050…`, pool `a41fc53d…` | identical |
| Backstop `CCS4AZ…OQMJ` | `c1f4502a…` | identical |
| Comet v1.1 (BLND:USDC behind the backstop) | `d735c339…` | not used by the price path |

The pool is the contract that asks the oracle for prices, and it is byte for byte the code our 55 tests run. Blend's testnet list (`blend-utils/testnet.contracts.json`) uses the same pool, factory and backstop hashes. Result: compatible, nothing to change.

**Verified source.** Each deployed contract's code hash read from testnet, compared with `deployments/wasm-hashes.txt` (which CI reproduces from source):

| Contract | On the ledger | Build |
|---|---|---|
| Crosscheck v3, Crosscheck (demo), the Crosscheck made by the Launch run | `c12ed080…` | `crosscheck.wasm` ✅ |
| RedStone adapter | `3ceed21d…` | `redstone_adapter.wasm` ✅ |
| Chainlink adapter | `5b5323b2…` | `chainlink_adapter.wasm` ✅ |
| Demo feed | `96113713…` | `demo_oracle.wasm` ✅ |
| Faucet, backstop-token faucet | `209f8879…` | `faucet.wasm` ✅ |
| Crosscheck v2 (kept as a record) | `eaaa6aa5…` | none: built from earlier code, as expected |

On the website the badge reads *7 of 7*. *Check a pool* shows "Verified source" for our pool, "an earlier Crosscheck version" for the v2 pool, and nothing for the single-source demo pool or YieldBlox (mainnet). The MCP server's `check_pool` gives the same answers (9 of 9 live checks, plus a check that its built-in hash equals `wasm-hashes.txt`).

### Check a pool speed (15 Dec)

Timed in the browser from the click until every asset was read.

| Pool | Live site before | Local build after |
|---|---|---|
| YieldBlox (mainnet, 8 assets) | 7.1 s, 7.2 s | 2.4 to 3.3 s (4 runs back to back) |
| Fixed (mainnet) | 3.9 s | 1.6 to 2.4 s |
| Crosschecked (ours, testnet) | 4.4 s | 2.5 to 2.6 s |
| Single source (demo, testnet) | 4.1 s | 3.0 to 3.2 s |

The pool's settings now show after about 1 s. Two mainnet providers refuse bursts (seen as CORS errors, as their refusals carry no CORS header); with the 5-second rest those reads move to another provider: 0 to 2 refusals per check, no failed check. The verdict for each of the 8 YieldBlox assets matched the live (old) version.

### Launch everything (15 Dec)

Type-checked and built; the page loads with no errors. **Not run end to end**: it needs a wallet that signs, which only you can do. The real-wallet run of *Launch a pool* covers it.

## Not tested

- **Signing with a real wallet extension** (Freighter and others) on *Try the attack* and *Launch a pool*. The flows were run with a test key in the same code path; a run with a real wallet is the founder's to do.
- **Screen readers.** The structure above was checked; no screen reader was run.
- **Load and performance.** Not measured.
- **Real phones and tablets.** Widths were emulated in a desktop browser.
- **Mainnet.** Crosscheck runs on testnet only; mainnet was only read.
