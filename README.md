# Crosscheck

Crosscheck is a price source for Stellar lending pools that checks prices from independent oracles before a lending pool uses them. With the published settings, a majority of fresh sources can outvote a manipulated feed. If there is no qualifying majority, Crosscheck returns no price. It was built for [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) and runs on Stellar testnet. The current oracle is Crosscheck v3, used by unmodified Blend v2 lending pools.

> **Stellar testnet only. Not audited.** Mainnet is on the roadmap. "Stellar" is a trademark of the Stellar Development Foundation. This is independent software, not affiliated with, sponsored or endorsed by the Stellar Development Foundation.

## Judge in five minutes

1. Open the [live price ticket](https://crosscheck-five-flame.vercel.app) to see each source's reading, freshness and current verdict.
2. [Check a pool](https://crosscheck-five-flame.vercel.app/#/check). Compare YieldBlox (mainnet, read-only) with Crosschecked (testnet).
3. [Watch the recorded demo](https://youtu.be/zuefobf4rfE) or [read the attack receipts](https://crosscheck-five-flame.vercel.app/#/attack).
4. [Inspect the recorded pool launch](https://crosscheck-five-flame.vercel.app/#/launch) and preview how your choices would price each asset.
5. [Check transaction outcomes](https://crosscheck-five-flame.vercel.app/#/evidence) and [compare deployed code hashes with the build](https://crosscheck-five-flame.vercel.app/#/developers/verified).

All five steps work without a wallet.

| Testnet receipt | What it shows | What it does not show |
|---|---|---|
| [Protected pool refused the inflated borrow](https://stellar.expert/explorer/testnet/tx/30520afdbdcce4e53188ab6e64a1ac82737dbedafc4411bf49de3d9b21f64502) | Blend recorded a failed 3,000 tUSDC borrow in the protected demo pool. | That another pool would also refuse, or that no honest loan went through. See the next row. |
| [Protected pool still lent at the agreed price](https://stellar.expert/explorer/testnet/tx/a14bc82ec5fab1e0fdf9aec85f2b004cab5b76cddbae49f720a6452551c02e87) | A 20 tUSDC borrow succeeded in the same demo while the outlier was present. | That the agreed price was correct in the market. |
| [Browser-wallet launch reached active status](https://stellar.expert/explorer/testnet/tx/ca51de977cfeb6349b4925d3081cdf70e0399233f4bb718ea037ba43c8c11694) | Blend activated the pool created in the recorded launch. | That the new pool had lending liquidity or borrowers. Those require separate deposit or borrow records. |

The badge on the Evidence page shows how many receipt outcomes have been verified on Horizon. Anyone can repeat the check with `curl https://horizon-testnet.stellar.org/transactions/<hash>` and inspect the `successful` field.

The live page checks success or failure for its selected receipts. The [complete evidence record](docs/EVIDENCE.md) explains the effects and the [offline archive](docs/evidence-archive/README.md) covers every cited transaction.

[CI results](https://github.com/0xaje/CrossCheck/actions/workflows/ci.yml) · [Architecture](docs/ARCHITECTURE.md)

<details>
<summary>Product details, architecture, roadmap and developer setup</summary>

## Contents

- [The problem](#the-problem)
- [The solution](#the-solution)
- [See it working](#see-it-working)
- [Why Stellar](#why-stellar)
- [How it works](#how-it-works)
- [Live on the network](#live-on-the-network)
- [Engineering and quality](#engineering-and-quality)
- [What's next](#whats-next)
- [For developers](#for-developers)

## The problem

On 22 Feb 2026 a Blend lending pool on Stellar lost about $10M. One thin market on the Stellar DEX pushed USTRY's price from about $1.06 to about $107, the pool trusted that single price, and lent against collateral that was not worth it ([BlockSec's analysis](https://blocksec.com/blog/yieldblox-dao-incident-on-stellar-oracle-misconfiguration-enabled-a-10m-drain)). On 14 Dec 2026 that pool's price source (`CD74A3…MXXR`) still read a single source.

Why the usual setup doesn't stop it:

1. **One source per asset.** The two Blend v2 pools on mainnet that we read on 15 Dec 2026 (YieldBlox and Fixed) each route every asset to one oracle; in YieldBlox all 8 assets have a single source ([`docs/EVIDENCE.md`](docs/EVIDENCE.md#read-only-research-mainnet-not-part-of-the-product)).
2. **A feed checked against itself.** The pool's wrapper compared each price with the same feed's previous price, and the manipulated price persisted across windows. A source can't catch its own error.
3. **DEX depth is thinner than the amounts lent.** In the Fixed pool, selling 10% of the XLM supplied (38.2M XLM) on the Stellar DEX would have returned about 714k USDC in our read, far below its value at the oracle price. Where depth is thin, a few trades can set a price.

## The solution

| Feature | What it means |
|---|---|
| Majority of independent sources | Each asset can use 1–5 sources. Crosscheck requires the configured minimum and agreement within the band (2% on the published feeds) among a strict majority of fresh sources. |
| Outvoted, and named | One bad source among three is outvoted, the pool keeps working at the honest price, and `check` names the source that disagreed. |
| No majority, no price | When sources split, Crosscheck returns nothing, so Blend makes no loan against that asset until they agree again. |
| Drop-in for Blend | Crosscheck speaks the standard Stellar price-oracle interface (SEP-40), so a Blend v2 pool uses it as its oracle with no change to Blend. |
| Visible admin powers | Every source change waits out a timelock that anyone can see, admin hand-over takes two signatures, and there is no upgrade function. |
| Verdicts on the record | `refresh` writes the verdict and every source's reading to the ledger as a transaction anyone can send. |
| Check any pool | A read-only page shows where any Blend v2 pool's prices come from, mainnet or testnet, and how deep the DEX is for its collateral. |
| Repay and withdraw | The demo runs the loan's whole cycle: deposit, borrow, repay with interest, withdraw the collateral. Run with a real wallet on 15 Dec 2026: both loans repaid, no debt left. |
| Launch your own | From your wallet, deploy your own Crosscheck and a Blend pool priced by it, in one run of up to ten approvals. |
| Verified source | The code hash of every deployed contract is read from the ledger and matched against a reproducible build of this repository. |

## See it working

Screenshots of the live site, taken on 15 Dec 2026 with every figure read from the ledger at the time.

<table>
  <tr>
    <td width="50%"><a href="https://crosscheck-five-flame.vercel.app/#/"><img src="docs/media/home.webp" alt="Home: the live BTC price from Reflector, RedStone and Chainlink, marked prices agree"></a><br><sub><b>Home.</b> The live price for the pool, with each source's reading.</sub></td>
    <td width="50%"><a href="https://crosscheck-five-flame.vercel.app/#/attack"><img src="docs/media/attack.webp" alt="Try the attack: move the price 100 times and watch which pool lends"></a><br><sub><b>Try the attack.</b> Push one price 100× from your wallet and watch who lends.</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="https://crosscheck-five-flame.vercel.app/#/check?net=mainnet&pool=CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS"><img src="docs/media/check-pool.webp" alt="Check a pool: a mainnet Blend pool with 8 of 8 assets priced by a single source"></a><br><sub><b>Check a pool.</b> A mainnet Blend pool: 8 of 8 assets on a single source.</sub></td>
    <td width="50%"><a href="https://crosscheck-five-flame.vercel.app/#/launch"><img src="docs/media/launch.webp" alt="Launch a pool: choose assets and sources and see the verdict they would get now"></a><br><sub><b>Launch a pool.</b> Choose assets and sources, see today's verdict, then deploy.</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="https://crosscheck-five-flame.vercel.app/#/evidence"><img src="docs/media/evidence.webp" alt="Evidence page showing a historical snapshot of receipt status"></a><br><sub><b>Evidence.</b> Historical screenshot. Open the live page for the current receipt list and status.</sub></td>
    <td width="50%"><a href="https://crosscheck-five-flame.vercel.app/#/developers/verified"><img src="docs/media/verified.webp" alt="Verified source: 7 of 7 contracts match the reproducible build"></a><br><sub><b>Verified source.</b> The code on the ledger equals this repository's build.</sub></td>
  </tr>
</table>

## Why Stellar

Crosscheck is built for Stellar because the pieces it needs are already here, and we measured them:

- **The pools that need it are here.** Blend v2 asks its oracle for a price on every borrow, withdrawal and liquidation. Crosscheck takes that oracle slot with no change to Blend; our tests run Blend's own release builds, whose code hashes match Blend's deployments, including v2.1 on mainnet.
- **Several independent oracles are live.** Reflector, RedStone and Chainlink all publish prices on Stellar (listed on Stellar's [oracle providers page](https://developers.stellar.org/docs/data/oracles/oracle-providers)). A majority needs at least three independent sources, and Stellar has them.
- **One standard price interface.** SEP-40 lets Reflector be read directly and RedStone and Chainlink through small adapters, and lets any SEP-40 reader use Crosscheck as if it were a single oracle.
- **Checking every source is affordable.** A Blend borrow priced through three sources used 15.0 million CPU instructions against Soroban's limit of 400 million per transaction. The 24 transactions of our real-wallet run cost 3.77 test XLM in fees in total.
- **Fast settlement.** During that run, ledgers closed about every 5 seconds (22 ledgers in 110 s), so a ten-step pool launch took under two minutes.
- **Code anyone can verify.** The Stellar CLI's reproducible builds, the code hash stored on the ledger and the Stellar Registry let anyone confirm which code is running.

**What we do not claim.** That other chains can't do this; that Stellar's oracles are unreliable (in our reads the independent sources agreed on every asset they both list; XLM within 0.34%); that Crosscheck is audited or ready for mainnet funds.

| | One oracle per asset | Crosscheck |
|---|---|---|
| Sources per asset | 1 | 3 today, up to 5 |
| One source pushed 100× | The pool lends on the fake price ([`3ad57edc…`](https://stellar.expert/explorer/testnet/tx/3ad57edc9d21a054ab57fa245a199403108d66c544d1137c35b183437de3806c)) | Outvoted: the 3,000 borrow is refused ([`527cd241…`](https://stellar.expert/explorer/testnet/tx/527cd2411955277191cde539229a7a2f2a4f382cd83ebe8b99b55c61d57dffe0)) and an honest 20 is lent ([`c88c4291…`](https://stellar.expert/explorer/testnet/tx/c88c4291a94c823828d467fd87f32ff238beacbd29db48c3e1c24ff934b80e04)) |
| Sources disagree with no majority | The pool can't tell | No price, no loan, until they agree |
| Changes to Blend | None | None |

## How it works

<p align="center"><img src="docs/media/story.png" alt="The attack, run with a real wallet on 15 Dec 2026: the demo feed was pushed to $11.91; the single-source pool lent 3,000 tUSDC; the pool priced by Crosscheck saw Reflector and RedStone agree at $0.1191, refused the 3,000 borrow and still lent 20" width="100%"></p>

<p align="center"><img src="docs/media/architecture.png" alt="Architecture: Reflector, RedStone and Chainlink feed Crosscheck v3, which serves Blend v2 pools and any SEP-40 reader; the website, TypeScript client, MCP server and evidence archive sit beside it" width="100%"></p>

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

More in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Live on the network

**Contracts on Stellar testnet** (the full list, demo contracts and earlier versions included, is in [`deployments/testnet.env`](deployments/testnet.env)):

| Contract | ID | Code |
|---|---|---|
| Crosscheck v3 | [`CCOL7Q…MUG2`](https://stellar.expert/explorer/testnet/contract/CCOL7QQWQCWI47JY36M7NIVE26BCTCZDAUH54HGRVGVMVKLPX2K3MUG2) | `c12ed080…`, verified source |
| Blend v2 pool "Crosschecked" (oracle = Crosscheck v3) | [`CCPFBE…34QG`](https://stellar.expert/explorer/testnet/contract/CCPFBER5JQDNGETS5YLVFPMHKP4VMNO2BOXJHHYIQXGGT3W324L734QG) | Blend's release build |
| RedStone adapter | [`CAT3YO…JY5L`](https://stellar.expert/explorer/testnet/contract/CAT3YOTIGO3EO4GIOUZQNEGKCG6QPGFEG4BIGVFTFIZ3FEHOU5JNJY5L) | `3ceed21d…`, verified source |
| Chainlink adapter | [`CCGTZ3…B5BR`](https://stellar.expert/explorer/testnet/contract/CCGTZ374FPK5LYZDVHWPSNR2TISHCS3LYZBDRX7CPCDWTLUVWPZNB5BR) | `5b5323b2…`, verified source |
| Reflector (not ours: the source we read) | [`CCYOZJ…RN63`](https://stellar.expert/explorer/testnet/contract/CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63) | |
| Demo pools for *Try the attack* (demo only) | [`CBI6ZK…S4O3`](https://stellar.expert/explorer/testnet/contract/CBI6ZK7GACH3BUJNQOHYYDKDOY7K322LNVCAHSUYXABS3NBBRH7BS4O3) single source, [`CCZ2RZ…5ECI`](https://stellar.expert/explorer/testnet/contract/CCZ2RZYQMA6RWLHIUGZXHOAZOPQV4WZQPQ6Z72BUCJDDMY4LHOW45ECI) Crosschecked | |
| Stellar Registry name | `unverified/crosscheck` → Crosscheck v3 | |

**Recorded results.** Each links to the transaction on stellar.expert; the [Evidence page](https://crosscheck-five-flame.vercel.app/#/evidence) checks the selected transaction outcomes against Horizon when it opens, and [`docs/EVIDENCE.md`](docs/EVIDENCE.md) lists every one.

| Transaction | What it shows | What it does not show |
|---|---|---|
| [`b23d9625…`](https://stellar.expert/explorer/testnet/tx/b23d9625f248a57559079cc2ee220b1dc0efb1cdc82204565b085f36945b121f) | A successful BTC refresh call. The recorded verdict reports 10 bps agreement. | Independent confirmation of the BTC market price or its freshness today. |
| [`46699eb4…`](https://stellar.expert/explorer/testnet/tx/46699eb4bde686dfb385e85fb705add2a8efc59f6f9918c7ca76ad29d30deeda) | The borrower sent 1 tBTC to the pool, which transferred 10,000 tUSDC back. | The correctness of the oracle price or the borrower's later debt balance. |
| [`30520afd…`](https://stellar.expert/explorer/testnet/tx/30520afdbdcce4e53188ab6e64a1ac82737dbedafc4411bf49de3d9b21f64502) | The 3,000 tUSDC borrow failed on the protected demo pool. | How another pool would respond or whether a smaller borrow could succeed. |
| [`47f2317f…`](https://stellar.expert/explorer/testnet/tx/47f2317f5c594a26e2ab8939fd90e03ee447d1986991b5f2f92f4f07c21dc542) | The single-source demo pool transferred 3,000 tUSDC to the borrower. | How the protected pool would respond or how the collateral would trade in the market. |
| [`a14bc82e…`](https://stellar.expert/explorer/testnet/tx/a14bc82ec5fab1e0fdf9aec85f2b004cab5b76cddbae49f720a6452551c02e87) | The protected demo pool transferred 20 tUSDC to the borrower. | That the agreed price was correct in the market. |
| [`e09db9df…`](https://stellar.expert/explorer/testnet/tx/e09db9df10ad8c5be9fdab1457875b547b28af7afd96c9b4a3cfcc2c2c0cbb36) | The 3,000 tUSDC borrow failed on the two-source v2 demo pool. | How other pools would respond or whether that pool could lend later. |
| [`c8b8d6d2…`](https://stellar.expert/explorer/testnet/tx/c8b8d6d28fcbbd127c88136644951fea6593d27b5fed06ff6fe10e07e9fc4cbe) | Crosscheck v2 rejected an early apply call for ETH (StillLocked). | Whether a later apply call on that feed would succeed. |
| [`527cd241…`](https://stellar.expert/explorer/testnet/tx/527cd2411955277191cde539229a7a2f2a4f382cd83ebe8b99b55c61d57dffe0) | The protected demo pool rejected this browser-wallet run's 3,000 tUSDC borrow. | How other pools would respond or whether a smaller borrow could succeed. |
| [`ca51de97…`](https://stellar.expert/explorer/testnet/tx/ca51de977cfeb6349b4925d3081cdf70e0399233f4bb718ea037ba43c8c11694) | The new Blend pool accepted `update_status`. The recorded pool-state read confirms active status. | That the new pool had lending liquidity or borrowers. |
| [`1b1a18f3…`](https://stellar.expert/explorer/testnet/tx/1b1a18f3cfb206c92048218a9ea8c2c6cce544f54259597e81437f04746393c9) | The single-source demo pool received 3,000.3069285 tUSDC and refunded 0.2999873, for a net payment of 3,000.0069412. | A zero debt balance or Crosscheck oracle behavior. The withdrawal shows collateral returned, and a separate pool-state read shows the final position. |
| [`1ad00a44…`](https://stellar.expert/explorer/testnet/tx/1ad00a4438a42391db6273641622b0a6075c65e5e95f7db72298fd554e8bf6d3) | The Crosschecked demo pool returned 500 tXLM to the borrower. | The final debt or collateral balance. Those balances come from a separate pool-state read. |
| [`9d45f65c…`](https://stellar.expert/explorer/testnet/tx/9d45f65cb9e05dac2ee8f94e762c9fb66896074ea8e7cab09c4c7db8e062dc19) | The registry accepted a crosscheck registration for the Crosscheck v2 contract. | An audit, endorsement or the alias's current target. |

The [repayments and withdrawals](docs/EVIDENCE.md#real-wallet-run-on-the-live-website-15-dec-2026) are four separate receipts. The final zero positions in both demo pools come from separate pool state reads.

The [offline archive](docs/evidence-archive/README.md) holds the full set of transactions cited in the evidence record, including the receipts featured on the live page.

## Engineering and quality

- **Tests:** 55 contract tests pass (44 for Crosscheck, including 6 property tests of 300 random cases each and attacks run against Blend v2's own release contracts; 11 for the adapters, demo feed and faucet). The verdict rule is fuzzed for 5 minutes on every CI run. Details: [`docs/TESTING.md`](docs/TESTING.md).
- **CI on every push:** 8 jobs: contract tests, a rebuild that must match the code on testnet byte for byte, fuzzing, the website build, the evidence archive, the TypeScript client and the MCP server run live, and a secret scan of the whole history (gitleaks).
- **Real-wallet run:** on 15 Dec 2026, *Try the attack* and *Launch a pool* were run end to end on the live site with the Varial wallet from a new testnet account, then both loans were repaid and the collateral withdrawn: 24 transactions, all as expected ([`docs/TESTING.md`](docs/TESTING.md#real-wallet-run-15-dec)).
- **Security:** threat model, admin powers and known limits in [`SECURITY.md`](SECURITY.md). No upgrade function; source changes are timelocked; no keys in the repository.
- **Accessibility:** a skip link, focus moved to each page's heading, every control named, one heading per page; checked by keyboard and at 375, 768 and 1280 px.
- **Evidence:** the live page checks the outcomes of selected testnet receipts. The append-only archive preserves the full set cited in the evidence record.

## What's next

1. **Pyth as a fourth source.** Pyth's verifier contract is live on Stellar testnet (`CAYFT5…RU52`, zero verification fee, checked 15 Dec 2026). Its prices are posted on demand, so it needs a small service that posts updates.
2. **Mainnet launch** with Reflector, RedStone and Chainlink mainnet feeds for XLM, USDC, BTC, EURC and USTRY, the admin key in the owner's own wallet.
3. **An audit** before any pool relies on it with real funds.
4. **Fewer signatures to launch a pool,** with a launcher contract that does the setup in one or two transactions.

Full roadmap: [below](#roadmap) and in [`MASTER_PLAN.md`](MASTER_PLAN.md). Current state: [status](#status-15-dec-2026). Every change: [`CHANGELOG.md`](CHANGELOG.md).

## For developers

**Project docs:**
- [`docs/EVIDENCE.md`](docs/EVIDENCE.md): every contract ID, transaction hash and measurement behind each claim.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): how the pieces fit, and how a verdict is reached.
- [`SECURITY.md`](SECURITY.md): threat model, admin powers, known limits, how to report a problem.
- [`docs/TESTING.md`](docs/TESTING.md): what was tested, how, and the results (and what was not tested).
- [`CHANGELOG.md`](CHANGELOG.md): what changed in each contract version and on the website.
- [`docs/BRAND.md`](docs/BRAND.md): name, logo, colours, type. README images: [`docs/media/`](docs/media), regenerated with `node scripts/media/render.mjs`.
- [`MASTER_PLAN.md`](MASTER_PLAN.md): the product, the plan and every decision. [`AGENTS.md`](AGENTS.md): rules for anyone working on the code.

**For developers and AI agents:** a typed TypeScript client ([`packages/crosscheck-client`](packages/crosscheck-client)), a read-only [MCP server](packages/crosscheck-mcp), [`llms.txt`](llms.txt) and an integration [`skill.md`](skill.md).

### Status (15 Dec 2026)

| Piece | State |
|---|---|
| `contracts/crosscheck`: the price check, majority rule, timelock, fallback | 44 tests pass (unit, property, and against Blend's own release contracts); fuzzed; **v3 live on testnet** |
| `contracts/redstone-adapter`, `contracts/chainlink-adapter`: RedStone's and Chainlink's testnet feeds in the SEP-40 format | 2 + 2 tests; on testnet |
| `contracts/demo-oracle`, `contracts/faucet`: **demo only**, for *Try the attack* and *Launch a protected pool* | 4 + 3 tests; on testnet |
| Blend v2 integration | A live Blend pool priced by Crosscheck v3, with a real borrow; proven in tests with Blend's own contracts |
| Attack replay | On testnet: the demo price was moved 100×; Crosscheck outvoted it, so the Crosschecked pool refused the 3,000 tUSDC borrow (a **failed transaction on the ledger**, Blend error #1205) and still lent honestly during the attack; the single-source pool lent 3,000 against about $59 of collateral |
| Website (`web/`) | **Home** (live verdict ticket, read every 20 s), **Try the attack** (recorded outcomes and optional wallet steps), **Check a pool** (any Blend v2 pool, mainnet read-only or testnet), **Launch a protected pool** (recorded launch, live verdict preview and optional wallet steps), **Evidence** (selected transaction outcomes checked against the ledger on load), **Developers** (docs with a sidebar, code in CLI, TypeScript, plain SDK and Rust, the interface and errors, `llms.txt` and `skill.md` in full, security and limits, changelog) |
| Developer kit | [`packages/crosscheck-client`](packages/crosscheck-client): a typed client generated from the deployed contract, with a runnable example; [`packages/crosscheck-mcp`](packages/crosscheck-mcp): a read-only MCP server (price, explain a verdict, check any Blend pool) that holds no keys; [`llms.txt`](llms.txt) and [`skill.md`](skill.md) for AI agents |
| Reproducible builds and CI | `stellar contract build` reproduces the deployed code byte for byte ([`deployments/wasm-hashes.txt`](deployments/wasm-hashes.txt)); [CI](.github/workflows/ci.yml) runs every test, rebuilds and compares the hashes on Linux, fuzzes for 5 minutes, builds the website and verifies the evidence archive |
| Stellar Registry | `unverified/crosscheck` on testnet, pointing at v3 |
| Verified source | Every deployed contract's code hash, read live from the ledger, equals a reproducible build of this repository: shown as a badge on the website, on *Check a pool* for any pool priced by Crosscheck, and by the MCP server's `check_pool` |
| Blend v2.1 | Compatible, nothing to change: v2.1's pool, pool factory and backstop run the same code as v2 (hashes read from mainnet on 15 Dec: pool `a41fc53d…`, factory `31328050…`, backstop `c1f4502a…`), the exact code our tests run; only the Comet LP behind the backstop is new |

**What's not real money:**
- **In tests**, price sources are settable mock oracles.
- **On testnet**, the pools' tokens (`tBLND`, `tUSDC`, `tBTC`, `tXLM`) are test tokens we issued. **Their prices are live** from Reflector, RedStone and Chainlink (BTC and USDC; XLM in the demo).

### Testnet deployment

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

### How to run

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
cd scripts/evidence && npm ci && node verify.mjs   # verify the archived transaction envelopes and results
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

### Design notes and known limits

- **Freshness is per source.** RedStone and Chainlink push on price moves or on a heartbeat (Chainlink's testnet USDC feed updates every 24 h). A single global max-age would silently drop them.
- **A majority, not a unanimity.** One bad source among three is outvoted and the pool keeps running, liquidations included. Two sources that disagree can't outvote each other, so that asset has no price until they agree again (`test_blend::crosschecked_pool_pauses_then_recovers`).
- **It can't outvote a majority.** If most sources fail the same way, Crosscheck follows them. Independent sources are the defence.
- **Sources must quote the same base.** The admin's configuration is trusted for that; Crosscheck doesn't convert between bases.
- **The returned timestamp is the oldest among the sources used.** Conservative; Blend refuses prices older than 24 h, so heartbeats stay at or below 24 h.
- **SEP-40 subset.** `resolution`, `price` (historical) and `prices` are not implemented; lending pools don't use them.
- **Not audited.** Testnet only.

### Roadmap

- **Pyth as a fourth source.** Confirmed on 15 Dec 2026: Pyth's verifier is deployed on Stellar testnet (`CAYFT5JE3UQTKT4Q6ZOZK4FXVYVT6RE3MFC7STA4UB6WAEGBT65MRU52`, with a trusted signer set) and charges no verification fee on Stellar. Needed: an adapter contract presenting Pyth as SEP-40, a free Pyth API key, and a small service that posts signed price updates so the price stays fresh. Planned after the hackathon.
- **Mainnet launch.** Deploy Crosscheck reading Reflector, RedStone and Chainlink mainnet for XLM, USDC, BTC, EURC and USTRY. The admin key goes in the owner's own wallet.
- **Audit** before any pool relies on it with real funds.
- **A launcher contract** so that launching a pool takes one or two signatures instead of ten.

</details>

## License

[MIT](LICENSE). Blend's release builds in `contracts/crosscheck/testdata/blend` are MIT, by Script3 (see `NOTICE.md` there).

"Stellar" is a trademark of the Stellar Development Foundation. This is independent software, not affiliated with, sponsored or endorsed by the Stellar Development Foundation.
