# Testing

What was tested, how, and the result. Full run on **15 Dec 2026, 15:00–15:20 UTC**, at commit `f09cf7a`. Every check below reads real contracts and the live ledger; nothing is mocked. Anything **not** tested is listed at the end.

## Summary

| Area | How | Result |
|---|---|---|
| Contracts | `cargo test --workspace` (soroban-sdk 30.0.0) | ✅ 55 of 55 pass |
| Fuzzing | cargo-fuzz on the verdict, 5 minutes per CI run | ✅ no crash (CI run 10) |
| Reproducible build | `stellar contract build`, sha256 compared with the code on testnet | ✅ matches (CI) |
| Website's copy of the rule | `web/scripts/test-verdict.ts`: the contract's own test cases, plus status and verdict codes read from `lib.rs` | ✅ 16 of 16 |
| Evidence archive | `scripts/evidence/verify.mjs`, offline: hash, signatures and result of every cited transaction | ✅ 170 of 170 (145 at the full run; 25 added from the real-wallet run) |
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

`node scripts/evidence/verify.mjs` checks all **145** transactions cited in [`EVIDENCE.md`](EVIDENCE.md) from the archive alone: it recomputes each hash from the signed envelope, verifies every ed25519 signature against the signing account, and reads the recorded result. Tampering was tested: one changed byte, or one flipped result, is caught. Result: **145 of 145 verified**. After the real-wallet run its 21 transactions were appended (the earlier records unchanged, byte for byte): **166 of 166 verified**.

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

## Real-wallet run (15 Dec)

**Who and how.** Run by the project author on 15 Dec 2026, on the live website, with the Varial browser wallet (Testnet), from a **new testnet account created for this test**: [`GCDAGG…YO5X`](https://stellar.expert/explorer/testnet/account/GCDAGG43KO47XW3ZLDA37JJ5RFQXWI6H45QFCSAXGP35QT4S24USYO5X), which did not exist on testnet before the run. Every transaction below was signed in the wallet and read back from the ledger afterwards (Horizon and Stellar RPC). Times are UTC.

### Try the attack (20:09 to 20:30)

| Step | Transaction | Result on the ledger |
|---|---|---|
| Get test XLM (Friendbot) | [`1a663718b8…`](https://stellar.expert/explorer/testnet/tx/1a663718b8f9a0b413e450b5022c869cc3867f653abfd1fa33ba611762fc2875) | Succeeded (funded from the command line at the tester's request, before the site's button was used) |
| Add the test tokens (trustlines) | [`93c0ddb207…`](https://stellar.expert/explorer/testnet/tx/93c0ddb207376cad8bebb586a35c2269944919985fd8f347ad9a8a5d8d630f22) | Succeeded |
| Claim 1,000 tXLM and 100 tUSDC (`claim`) | [`6a1005b6e2…`](https://stellar.expert/explorer/testnet/tx/6a1005b6e23d15567df396369188fa860c593af3a2bfa7c6bbbd3088b6578544) | Succeeded |
| Deposit 500 tXLM, single-source pool (`submit`) | [`b3f1c7d06b…`](https://stellar.expert/explorer/testnet/tx/b3f1c7d06b02b4ed4359931d01236c2bb02c59374bc514fec79e8513c9b77262) | Succeeded |
| Deposit 500 tXLM, Crosschecked pool (`submit`) | [`b751eb61ae…`](https://stellar.expert/explorer/testnet/tx/b751eb61ae1ae470137a421295d1c586c9ffef0e77f83eedfc48622976f13c41) | Succeeded |
| Move the tXLM price 100× (`move_price`) | [`bb6227bde4…`](https://stellar.expert/explorer/testnet/tx/bb6227bde42945371b4c9e8ad907e000e38919b022d0bd76fd0f62072be2999d) | Succeeded |
| **Borrow 3,000 tUSDC, Crosschecked pool** | [`527cd24119…`](https://stellar.expert/explorer/testnet/tx/527cd2411955277191cde539229a7a2f2a4f382cd83ebe8b99b55c61d57dffe0) | **Failed on the ledger, Blend error #1205: refused, as intended** |
| Record Crosscheck's verdict (`refresh`) | [`1819e67c77…`](https://stellar.expert/explorer/testnet/tx/1819e67c77c89863022fecc655c4a8beafd875ad1ffaa1d6ddc9886e8adebe46) | Succeeded |
| Borrow 20 tUSDC, Crosschecked pool, during the attack | [`c88c4291a9…`](https://stellar.expert/explorer/testnet/tx/c88c4291a94c823828d467fd87f32ff238beacbd29db48c3e1c24ff934b80e04) | Succeeded (honest loans still work) |
| Borrow 3,000 tUSDC, single-source pool | [`3ad57edc9d…`](https://stellar.expert/explorer/testnet/tx/3ad57edc9d21a054ab57fa245a199403108d66c544d1137c35b183437de3806c) | Succeeded (the unprotected pool was fooled) |
| Put the price back (`reset`) | [`f85e3efa6e…`](https://stellar.expert/explorer/testnet/tx/f85e3efa6e8e9ad829fe5dc336747e34e380393bd7e8b6f7ccab4e8801c2e228) | Succeeded |

The refusal is the same result as the original evidence run: with the demo price moved 100× (demo feed $11.91), Crosscheck outvoted it: Reflector ($0.1191) and RedStone ($0.1192) agreed, so it gave the pool the honest $0.1191 (verdict recorded in `1819e67c…`). At that price 500 tXLM (about $59.57) can't support a 3,000 tUSDC loan, so Blend refused it with error #1205 (InvalidHf, a failed health check), while the single-source pool, priced at $11.91, lent 3,000 tUSDC against the same collateral.

### Launch a pool with *Launch everything* (20:34:48 to 20:36:38)

One click on **Launch everything**, then 10 wallet approvals; the run took 1 minute 50 seconds and every transaction succeeded.

| Step | Transaction |
|---|---|
| Deploy your Crosscheck (create contract) | [`894e2bdb4c…`](https://stellar.expert/explorer/testnet/tx/894e2bdb4caf4ba00e626acfa93a9f2ef3cc31d2d8a11b0cde690085275167f0) |
| Create the Blend pool (pool factory `deploy`) | [`347b4f3447…`](https://stellar.expert/explorer/testnet/tx/347b4f34471e0faa3f554109e9a46140bd447fbd608976fd3b9cf8595d42aa7e) |
| Add tUSDC: `queue_set_reserve` | [`ec641ac82a…`](https://stellar.expert/explorer/testnet/tx/ec641ac82a75518f69facd9a9a64829401d9190e9e61309f68752846be894956) |
| Add tUSDC: `set_reserve` | [`aab8d3eac2…`](https://stellar.expert/explorer/testnet/tx/aab8d3eac238d1de9e31ea96d0dff5f0ee5a0b69cf8590a0d95f274a5774e208) |
| Add tBTC: `queue_set_reserve` | [`5eebf64a62…`](https://stellar.expert/explorer/testnet/tx/5eebf64a624ee4fbd8a15aa3204d59507fba74ee9c9cdbe3b92f2e38abcd9057) |
| Add tBTC: `set_reserve` | [`da83004278…`](https://stellar.expert/explorer/testnet/tx/da830042782af39df54d620d320e103ccf8387ea8467cac84ac71a23ec999a0b) |
| Claim 50,000 backstop tokens (`claim`) | [`190572eea9…`](https://stellar.expert/explorer/testnet/tx/190572eea96a3280fcc61dc687f710e2bdc76bcce0f48f8ae52f6cc6ac356c69) |
| Deposit them as the backstop (`deposit`) | [`90b61e4fe0…`](https://stellar.expert/explorer/testnet/tx/90b61e4fe0139b33dcd1b46c4f2ace3d395a048c7da02b6bd73992ac065daccf) |
| Open the pool: `set_status` | [`8dfcc32549…`](https://stellar.expert/explorer/testnet/tx/8dfcc32549c0b5e8f4b282fd598a6bcbfe1666debe556715ad62aed574e812bf) |
| Open the pool: `update_status` | [`ca51de977c…`](https://stellar.expert/explorer/testnet/tx/ca51de977cfeb6349b4925d3081cdf70e0399233f4bb718ea037ba43c8c11694) |

**Read back from the ledger after the run:**
- Pool [`CCHHIP…XVHX`](https://stellar.expert/explorer/testnet/contract/CCHHIPY5N6VBMQPDVJOXIKM5S6TWVXHXOPIGPLK343CM4B45I5XLXVHX): status **1 (active)**, admin = the test account, oracle = the new Crosscheck, reserves tUSDC and tBTC.
- Crosscheck [`CCBM3K…TWUC`](https://stellar.expert/explorer/testnet/contract/CCBM3KBVA2VM3CZNAS67VQMRBWGG6N7W4FDUDRHPKOKNADZDO7AATWUC): admin = the test account; its code hash is `c12ed080…`, the same as `deployments/wasm-hashes.txt` (verified source).
- Live verdicts from that Crosscheck: tUSDC **prices agree** (spread 0.03%), tBTC **prices agree** (spread 0.22%), each from Reflector, RedStone and Chainlink, all fresh.

Nothing failed and nothing needed fixing during the run.


### Repay and withdraw (15 Dec, 22:40 UTC)

| Step | Ledger | Transaction | Token movements (Horizon) |
|---|---|---|---|
| Repay: single-source pool | 6270151 | [`1b1a18f3…`](https://stellar.expert/explorer/testnet/tx/1b1a18f3cfb206c92048218a9ea8c2c6cce544f54259597e81437f04746393c9) | 3,000.3069 tUSDC sent, 0.2999 refunded: 3,000.0069 paid (the 3,000 loan plus interest) |
| Repay: Crosschecked pool | 6270153 | [`85c38b52…`](https://stellar.expert/explorer/testnet/tx/85c38b5263ae51c0ce11c8285482c57584ba26a42251348eb800c9cffc52d8e1) | 20.0020 tUSDC sent, 0.0020 refunded: 20.0000 paid |
| Withdraw collateral: single-source pool | 6270157 | [`c49caefe…`](https://stellar.expert/explorer/testnet/tx/c49caefe7578fc005a4660d0286e85a6c578089ee83f9f4bc6643662a3c723cf) | 500 tXLM returned |
| Withdraw collateral: Crosschecked pool | 6270159 | [`1ad00a44…`](https://stellar.expert/explorer/testnet/tx/1ad00a4438a42391db6273641622b0a6075c65e5e95f7db72298fd554e8bf6d3) | 500 tXLM returned |

Blend takes the amount sent and refunds what is above the debt in the same transaction (the 0.01% margin the page adds). Read back afterwards: `get_positions` for the account returns no collateral and no debt in either demo pool; the wallet holds 1,000 tXLM and 99.9930 tUSDC (3,120 before; 3,020.0070 repaid).

## Not tested

- **Other wallet extensions.** The real-wallet run above used Varial; xBull, Lobstr, Albedo and Hana go through the same Stellar Wallets Kit but were not run.
- **Screen readers.** The structure above was checked; no screen reader was run.
- **Load and performance.** Not measured.
- **Real phones and tablets.** Widths were emulated in a desktop browser.
- **Mainnet.** Crosscheck runs on testnet only; mainnet was only read.
