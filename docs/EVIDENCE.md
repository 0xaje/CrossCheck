# Evidence

Every claim Crosscheck makes should be checkable here. All items are on **Stellar testnet** (Protocol 30), unless marked otherwise.

- **Transactions:** open them on [stellar.expert](https://stellar.expert/explorer/testnet) or [Stellar Lab](https://lab.stellar.org).
- **Times:** UTC.
- **Upkeep:** new evidence is added when it happens; nothing is ever edited to look better.
- **On-chain only.** Every claim here is a transaction or a ledger entry anyone can look up. Where Crosscheck's verdict matters, it is recorded with a `refresh` transaction, whose return value (the full verdict and every source's reading) is stored with the transaction. Results of `cargo test` are listed separately as tests.

## Contracts (current)

| Contract | ID | Created by tx (2026-12-14, UTC) |
|---|---|---|
| Crosscheck (timelock, 3 sources per asset) | `CDS5XO4H5AW2TUS3ODDWWZKTI6SS3KJ7PIIW2QI5J4RJIYJM6PABOSPM` | [`8e96691e…`](https://stellar.expert/explorer/testnet/tx/8e96691e4bb691cc37af6289173c6150e306d0174e41e3b6c529145b5ff3df0b) 22:13:48 |
| Chainlink adapter | `CCGTZ374FPK5LYZDVHWPSNR2TISHCS3LYZBDRX7CPCDWTLUVWPZNB5BR` | [`017e7d54…`](https://stellar.expert/explorer/testnet/tx/017e7d541018a1533e912b6171d91bef5716cc9068d04b0482316007dfaa1c05) 22:13:03 |
| RedStone adapter (rebuilt with SDK 30; switched in through the timelock, see below) | `CAT3YOTIGO3EO4GIOUZQNEGKCG6QPGFEG4BIGVFTFIZ3FEHOU5JNJY5L` | upload [`dd3c3508…`](https://stellar.expert/explorer/testnet/tx/dd3c3508d9f75d3901675495cf4c292c38cc148b7d62c6950bde4156104f1520), deploy [`b85bfeea…`](https://stellar.expert/explorer/testnet/tx/b85bfeeadbec50ad0970e8dccec507d2d74f21d643fb9421aae132345a02b38d) 22:38:53 |
| RedStone adapter v1 (SDK 25 build; used by Crosscheck until the switch applies) | `CA5P2CCDSBW6YXZ6AHEVVATOZGNDIOAGREBDDY3KV4GO2SMKDSORRYAP` | [`5bb918d6…`](https://stellar.expert/explorer/testnet/tx/5bb918d6c1769fb7f79a949f4b3414973dcc41a7e93a6b7b67668cebc11b7c9a) 17:02:33 |
| Blend v2 pool "Crosschecked" (price source = Crosscheck) | `CCEAGQIOLTGRHBQAV5QU3K6ZEKIEM4P7QUWMTX55O7QM47IZKVBVVAYQ` | [`c6345445…`](https://stellar.expert/explorer/testnet/tx/c6345445dc66ed41fff8eb69a917ec44b3b4d25c6cee9faddb1b15a15f416970) 22:15:08 |
| Blend pool factory · backstop · emitter · comet (BLND:USDC 80:20) | see `deployments/testnet.env` (shared with v1) | — |
| Test tokens `tBLND`, `tUSDC`, `tBTC` (issued by our admin account; no value) | see `deployments/testnet.env` | — |

**Build (reproducible):** all three contracts are built from this repository with soroban-sdk 30.0.0, Rust 1.100.1 (pinned in `rust-toolchain.toml`) and Stellar CLI 30.0.1. `stellar contract build` gives these WASM hashes, and each matches the code installed on-chain (read from each contract's instance, 14 Dec 2026):
- Crosscheck `eaaa6aa5e118cadc7fa4836a8dabfa9579e366b9b17c898e3a312cff9c71ab40`
- Chainlink adapter `5b5323b2427b41e878c56ef42b680e0de75719ed67d89bb9f9eb55dd6bdc8727`
- RedStone adapter `3ceed21d22c8f6417d0477d99119dcb0ef3f3cb021504a5173934456a3ff86b6`

A second build in a separate folder gave the same three hashes. Checked on Windows; a Linux check is planned with CI. The v1 RedStone adapter (`CA5P2C…`) was built from the same source with soroban-sdk 25.x (hash `69d41193…`), which is why it was replaced.

**Chainlink adapter reads Chainlink's testnet Data Feeds proxy** `CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4`, with feed IDs from Chainlink's [Stellar feed addresses page](https://docs.chain.link/data-feeds/price-feeds/addresses?network=stellar) (read 14 Dec 2026):
- BTC/USD `0x01a0b4d920000332000000000000000000000000000000000000000000000000`
- ETH/USD `0x01d585327c000332000000000000000000000000000000000000000000000000`
- USDC/USD `0x01a80ff216000332000000000000000000000000000000000000000000000000`

**On the ledger, the adapter passes Chainlink's price through unchanged:** in the attack-borrow transaction [`e09db9df…`](https://stellar.expert/explorer/testnet/tx/e09db9df10ad8c5be9fdab1457875b547b28af7afd96c9b4a3cfcc2c2c0cbb36), the proxy's `latest_round` for USDC answered `99983366` and the adapter's `lastprice` returned `99983366` (both 8 dp, round time 1797278819). The adapter returns no price for XLM, which Chainlink doesn't list (covered by tests).

**Chainlink testnet update rhythm** (last 6 rounds, read from the proxy with `get_round`): BTC and ETH gaps up to about 6,400 s; USDC exactly about every 86,355 s (24 h). This is why Chainlink sources use a 25-hour heartbeat.

## Price settings (feeds) in Crosscheck (current)

Set in the constructor, so they took effect at deployment. Every later change waits for the **3,600 s timelock**.

Each feed uses three sources and needs **2 of 3 fresh**, all fresh ones within **200 bps (2%)** of the median. Fallback (`hold_secs`) is **off** (0): the pool fails closed at once.

| Source | Contract | Heartbeat |
|---|---|---|
| Reflector external CEX & DEX | `CCYOZJ…RN63` | 900 s |
| RedStone, via our adapter | `CAT3YO…JY5L` (since the switch below; was `CA5P2C…RYAP`) | 86,400 s |
| Chainlink, via our adapter | `CCGTZ3…B5BR` | 90,000 s |

Assets: `Other(BTC)`, `Other(ETH)`, `Stellar(tBTC)` priced as BTC, `Stellar(tUSDC)` priced as USDC.

**Verdicts recorded on the ledger** (`refresh` transactions sent by the borrower account, 14 Dec 2026 23:42 UTC, right after the switch). Each transaction's return value, read back with RPC `getTransaction`, holds the verdict and every source's reading. All four: **verdict 0, "Prices agree"**, all three sources fresh (status 0):

| Asset | Median | Reflector | RedStone (new adapter) | Chainlink | Gap | Ledger | Tx |
|---|---|---|---|---|---|---|---|
| BTC | 45,574.08 | 45,637.39 | 45,574.08 | 45,564.72 | 13 bps | 6253616 | [`6809f209…`](https://stellar.expert/explorer/testnet/tx/6809f209024997727eb66a62a8f1e845350265fac769f926783df1fc88cc3ded) |
| ETH | 1,381.01 | 1,383.14 | 1,381.01 | 1,380.07 | 15 bps | 6253618 | [`0b40a3f7…`](https://stellar.expert/explorer/testnet/tx/0b40a3f79b1812296ef403d3bea95a2d69e208a152b7a3224d345fea61aa807d) |
| tBTC | 45,574.08 | 45,637.39 | 45,574.08 | 45,564.72 | 13 bps | 6253620 | [`ae6a0fb7…`](https://stellar.expert/explorer/testnet/tx/ae6a0fb72272919f852b591eeab581e576f0083ba9831ce086c6ebb299189e69) |
| tUSDC | 0.9998 | 0.9998 | 0.9998 | 0.9998 | 0 bps | 6253622 | [`0ba5b45e…`](https://stellar.expert/explorer/testnet/tx/0ba5b45efec1bc0aa889971d67c736a62b3adc294db1716f763ce0a04b6517f2) |

Source times (ledger seconds): Reflector 1797291600, RedStone 1797291060, Chainlink 1797290459 (BTC), 1797290339 (ETH), 1797278819 (USDC). Prices in Crosscheck's 7 decimals.

## Timelock in use: switching to the rebuilt RedStone adapter

The first feed change after deployment, done in public through the 3,600 s timelock. Each change keeps Reflector and Chainlink and replaces only the RedStone source (`CA5P2C…` → `CAT3YO…`). Before queuing, both adapters returned identical prices for BTC, ETH, USDC and XLM.

| Asset | Queued by admin (2026-12-14 UTC) | Unlocks (ledger time) | Applied |
|---|---|---|---|
| `Other(BTC)` | [`39a17a8f…`](https://stellar.expert/explorer/testnet/tx/39a17a8f0067b3f34b4597550c992bfa3fcdc3ef91051be409f82f88a0e1f48f) 22:39:28 | 1797291568 | by borrower [`d4d13a83…`](https://stellar.expert/explorer/testnet/tx/d4d13a83c4eb01c9156bb9fffc4ad4dce8ba3efc0e8f0ec550da88e42d54ec71) |
| `Other(ETH)` | [`0192812e…`](https://stellar.expert/explorer/testnet/tx/0192812eba016c8b2ad4f7518153a155835fe265e0657ba1935f151900f4747b) 22:39:38 | 1797291578 | by borrower [`92371afb…`](https://stellar.expert/explorer/testnet/tx/92371afbcb8e514bd91e41a1bb82052fff3483082d2c21dc7b0b6b4d74454c84) |
| `Stellar(tBTC)` | [`57882a11…`](https://stellar.expert/explorer/testnet/tx/57882a115e0d732b57870994801decc7df2e091d704b6e2ae8a0a46ff0ce1388) 22:39:48 | 1797291588 | by borrower [`d7864067…`](https://stellar.expert/explorer/testnet/tx/d7864067eabe5e74dd1e19b00bf0f1c24340b14df08761352649709b5d73edb2) |
| `Stellar(tUSDC)` | [`38008d15…`](https://stellar.expert/explorer/testnet/tx/38008d15696ca8e3c2e4a999205b4457d710eb7a1c27673339956a0ac19b0d96) 22:39:58 | 1797291598 | by borrower [`a53439cf…`](https://stellar.expert/explorer/testnet/tx/a53439cf0f52dd299874423bcb2db86b179336c3f68ca24959566d8f4a527dcc) |

- **The lock holds, on the ledger:** an `apply` for ETH sent by the borrower account before the unlock time is recorded as **FAILED** in ledger 6253351 (23:20:08 UTC), with Crosscheck (`CDS5XO…`) error **#6 = `StillLocked`**: [`c8b8d6d2…`](https://stellar.expert/explorer/testnet/tx/c8b8d6d28fcbbd127c88136644951fea6593d27b5fed06ff6fe10e07e9fc4cbe). It was built without simulation (`scripts/evidence/`) so that the refusal is recorded.
- **Anyone can apply:** once unlocked, all four changes were applied from the borrower account, not the admin (23:41 UTC). Afterwards every feed lists `CAT3YO…` as its RedStone source, and the verdicts above were recorded through it.

## Crosschecked pool (current): setup and use

| Step | Tx |
|---|---|
| Add reserve tUSDC (queue, set) | [`006999d9…`](https://stellar.expert/explorer/testnet/tx/006999d9f6783262d75f44fda3751ef53dde271ef2f149525b546960f8e9cb70), [`aaecd88b…`](https://stellar.expert/explorer/testnet/tx/aaecd88b4191f75efc460d22ff2120975bdbc978439532ca755d8a48d04c201a) |
| Add reserve tBTC (queue, set) | [`3fac4110…`](https://stellar.expert/explorer/testnet/tx/3fac411070ee7aad2f356b7c74dde05e887f5a45f4e9e8c9f5f02311d20d4da2), [`7140285f…`](https://stellar.expert/explorer/testnet/tx/7140285fe15beb8ef12981c4dde7948699154d3c6323ea5f32cc7a3e28b51379) |
| Backstop deposit, 50,000 LP tokens | [`9df68bf7…`](https://stellar.expert/explorer/testnet/tx/9df68bf76dc2aac5da09c361179b46fa223b78d0099037912a5cbacf8af31102) |
| Activate pool (status 3, then `update_status` → 1 active) | [`d26ccca6…`](https://stellar.expert/explorer/testnet/tx/d26ccca6cf861d4d73ed53b0023656d4a03d3344c7ecbae623cb2f57289c634d), [`22e934cd…`](https://stellar.expert/explorer/testnet/tx/22e934cd19e5021dfd0d31e99a33c4260fbde74c409d6af5278c35d4340c0fb9) |
| Lender supplies 100,000 tUSDC | [`6a162041…`](https://stellar.expert/explorer/testnet/tx/6a162041a1c0d23a519248a9bfab38caa33b1db3f1017d7cd667dcfe10392d41) |
| Borrower receives 1 tBTC (test token) | [`e3cb896e…`](https://stellar.expert/explorer/testnet/tx/e3cb896eb3987d106562c04430ad1fc5271ceb24d52cf57e28365c9ae6a5ecb8) |
| **Borrower: 1 tBTC collateral → borrows 10,000 tUSDC, priced through Crosscheck (3 sources)** | [`14d256b8…`](https://stellar.expert/explorer/testnet/tx/14d256b8991872f5eba1d2679a36263a4428502449cba29b4a18948b994eb84d) |

**Resource cost:**
- The borrow transaction used **15,035,605 CPU instructions**, decoded from its envelope (v1 with two sources: 9,726,711). Testnet's per-transaction limit is 400M ([Stellar Lab network limits](https://lab.stellar.org/network-limits), read 14 Dec 2026).
- A Crosscheck `refresh` with three live sources, on the ledger: CPU budget declared in the transaction and accepted by the network 5.46M–5.93M instructions; fee charged 0.0011–0.0225 XLM (the four transactions above; the higher fees include one-time storage writes).

## Try the attack (demo only): deployed and run on testnet

**Demo only.** These contracts exist so visitors can replay the attack themselves. They are separate from the real Crosscheck and pool, and both demo contracts report `demo_only() = true`. Deployed 14 Dec 2026 by `scripts/deploy-demo-testnet.sh`.

| Contract | ID | Created by tx |
|---|---|---|
| tXLM test token (priced at the real XLM price) | `CA5PYG7PODG2XPBA6FM2MJ6TVCFI2WO47VT6FCXRDFWMJJ656AL6F3HB` | [`428b0913…`](https://stellar.expert/explorer/testnet/tx/428b0913c00e9d0269bb4c123c82229ea0b1e7705dd72ffd607124f82d57a930) |
| Demo price feed (passes Reflector through; a signed move lasts 300 s) | `CBPFASCBF4VS4XF7YP5SWUREPNFJXNR5W6XNFYZ2JIONHIGICIX4AKZG` | [`80532a63…`](https://stellar.expert/explorer/testnet/tx/80532a63f956e1ceae3defb0402f5a2d33d3a8ee45f1c0c944deb48f7e0937bc) |
| Demo Crosscheck (tXLM: demo feed + RedStone; tUSDC: Reflector, RedStone, Chainlink) | `CC37XTG6FCT5TNPKZSEQVHCWMWDN46Q4XVS52EJAQ5SLKBOHAI556A4X` | [`e44f0e7e…`](https://stellar.expert/explorer/testnet/tx/e44f0e7edda45a78cdcbf418bc39c0160c5ec1285532b66525eb9d2c231118fb) |
| Pool "Single source (demo)" (price source = demo feed alone) | `CBI6ZK7GACH3BUJNQOHYYDKDOY7K322LNVCAHSUYXABS3NBBRH7BS4O3` | [`c1d460a8…`](https://stellar.expert/explorer/testnet/tx/c1d460a80210e679f63d6c35af76456589c985c60b050ee58537e21111b42962) |
| Pool "Crosschecked (demo)" (price source = demo Crosscheck) | `CAVKIRPNFOA35RHKC3UAHPLMSMOEXLNENAP3P4DDMUO6BWTP3YEO4Z72` | [`baa79f22…`](https://stellar.expert/explorer/testnet/tx/baa79f22c4dfb2a6ec03bd8efd7b0a322d69fd4091707bd43c1e842f5cf44c2e) |
| Faucet (1,000 tXLM + 100 tUSDC per wallet per 24 h; no admin) | `CBHVLFMHSIDMZOPULUSBIBN4D6VZJDPXDPZKK4TTQZGSDY7HWCVEW5IE` | [`4b2c7163…`](https://stellar.expert/explorer/testnet/tx/4b2c71638264491eb8c681c0583fc9a39a860c150b39e08787f5697f28b2c380) |

Setup transactions: extra backstop LP [`bdc8a22e…`](https://stellar.expert/explorer/testnet/tx/bdc8a22e7afad5eeeac77d517d0fedd655d33a5c42d05112554bc0caf8dcce2d). Single-source pool: reserves [`746fc614…`](https://stellar.expert/explorer/testnet/tx/746fc614fb4c1161a8ad4d7adc027d32bb2fddaf2c566742aec7d62b36b11fab), [`ad36afc7…`](https://stellar.expert/explorer/testnet/tx/ad36afc76110df47e6573aa747b8bc962ed9ab025c37fe12966f08c9b6d1e2fd), [`607cdd4a…`](https://stellar.expert/explorer/testnet/tx/607cdd4abf7619143b124115f43ec24f0a201717b6bb9ad063e7d639ba63d6fd), [`ea27678e…`](https://stellar.expert/explorer/testnet/tx/ea27678e0918fe6ad57dd2ad56d3889ddba3cc3c138d890015a422bc233cf883); backstop [`5829b7ae…`](https://stellar.expert/explorer/testnet/tx/5829b7ae6c84f09e3f5edf9876336708877844e6908ca971a54ecfd93c3fc715); activate [`2e5bb97b…`](https://stellar.expert/explorer/testnet/tx/2e5bb97b5581fcfe4b97a7de641b3420b917aaa9a79e68970e20294363cecca3), [`54ed2a26…`](https://stellar.expert/explorer/testnet/tx/54ed2a26cb16562a06f6f5c09a1c6a26ee9597bca90592dd4034d91b9275009c) (→ 1 active); supply 1,000,000 tUSDC [`dd1b72c4…`](https://stellar.expert/explorer/testnet/tx/dd1b72c4bdb6d551d651ae920677139dace35ad5e59e44651b8623d5d234e4f7). Crosschecked demo pool: reserves [`8634c737…`](https://stellar.expert/explorer/testnet/tx/8634c737b7a794de27d1e90e420765a38d87e93ddad9e989b307a030b062c11f), [`6166962e…`](https://stellar.expert/explorer/testnet/tx/6166962e6d9204cd041b03c59002f507d569c5f6227770acef9dec6b2e73ef0a), [`5dead943…`](https://stellar.expert/explorer/testnet/tx/5dead9435d916ca57c1f09b1616f5cb711ce2e8bfb57d78b202ed1fcd4cba8e6), [`7f6d08ed…`](https://stellar.expert/explorer/testnet/tx/7f6d08edd4a9009d7aff9da10691c7eb1ea35d2f2fbdb7b9de2f4e4a7fe11460); backstop [`2e852de9…`](https://stellar.expert/explorer/testnet/tx/2e852de945fe31548dfa125cd594e75e18759c899f90b219679d1a807eabe051); activate [`1037ad7e…`](https://stellar.expert/explorer/testnet/tx/1037ad7ee3972baf501336850b155dd1d20268f70bfed5a3bb3d32f404506f1c), [`6a14a0b7…`](https://stellar.expert/explorer/testnet/tx/6a14a0b79c5c74f7d8f9747584865ef8f6a4fe33074cab2ed9bd0fb2a29e150c) (→ 1 active); supply 1,000,000 tUSDC [`510f0e49…`](https://stellar.expert/explorer/testnet/tx/510f0e498c41d566a8cbb2c11d9fb0ea171e50770b94c972de784c0777a9ae89). Faucet funded with 1,000,000 tXLM [`f9653047…`](https://stellar.expert/explorer/testnet/tx/f9653047969c6bfb77b0de8ee97a5ac14e7f6852ad9f0b0f2991773c0eeb2805) and 100,000 tUSDC [`def539f7…`](https://stellar.expert/explorer/testnet/tx/def539f7a9c9f01eb2ea861f2a8e31490a2ff934ea8e4c3237c8129b224a3e97).

**The attack, run as a visitor** from a new wallet `GBGJG3…WT6Z` (14 Dec 2026, ~23:00 UTC):

| Step | Result | Tx |
|---|---|---|
| Add trustlines for tXLM and tUSDC | done | [`2d9b6c13…`](https://stellar.expert/explorer/testnet/tx/2d9b6c13a98480196df9e9f792cc61872454a53de636c01cbfafbe5a204bcabf), [`edf5d86b…`](https://stellar.expert/explorer/testnet/tx/edf5d86bc3b6b274aadb1b241c832a6b42ddbbaee4fcd1c2a319a5fbf554aaa4) |
| Claim from the faucet | 1,000 tXLM + 100 tUSDC received | [`69938363…`](https://stellar.expert/explorer/testnet/tx/6993836390809ebf9ddbeb21065b5d469595856cfd6441212f7520f186be8acf) |
| Deposit 500 tXLM as collateral in each pool | done | [`41ed7885…`](https://stellar.expert/explorer/testnet/tx/41ed788572c739f25681be052dabbfcca208b1b0bcafa6c4d7ef15c634d5579d), [`acf58aa0…`](https://stellar.expert/explorer/testnet/tx/acf58aa0e126e6e230f2a2e760d5e57bd3370ddf1d393f0bcf63c5c8a67658ef) |
| **Move the demo price 100×**: tXLM $0.1179 → $11.79 | override until 300 s later | [`980c155f…`](https://stellar.expert/explorer/testnet/tx/980c155f94360d4ee0cd27fa1ccee5c522fa2524f45d1c71417d47856101d892) |
| **Borrow 3,000 tUSDC from "Single source (demo)"** | **Lent.** 500 tXLM is worth about $59 at the honest price, which supports about $33 of borrowing | [`95c962ba…`](https://stellar.expert/explorer/testnet/tx/95c962bac3163068bb989173940b22d6bc44f83c8096bf83b5627ee374b91278) |
| **Borrow 3,000 tUSDC from "Crosschecked (demo)"** | **Not lent.** First run: the CLI's pre-send simulation refused it, so it was not sent. Recorded on-chain in the third run below | — |
| Reset the price (anyone may) | verdict back to Ok, 6 bps | [`9b2b414d…`](https://stellar.expert/explorer/testnet/tx/9b2b414dce7bfc762dd21d985cce943b315335f555d53c20e702fff920c85160) |
| Honest borrow of 20 tUSDC from "Crosschecked (demo)" | **Lent** | [`40f52250…`](https://stellar.expert/explorer/testnet/tx/40f52250ee709443156d2178379a3eefa0599358e82e120b4643edc79c29da66) |

**The pools' own records** (Blend stores each position on the ledger; read 14 Dec 2026 ~23:10 UTC):
- "Single source (demo)": the visitor owes **about 3,000 tUSDC** against 500 tXLM worth about $59. The pool is left with an undercollateralised position, as the real pool was in February.
- "Crosschecked (demo)": the visitor owes **about 20 tUSDC**, the honest borrow only. The attack loan is not there.

**Crosscheck's verdict, recorded on-chain during a second attack run** (visitor wallet, `refresh` on the demo Crosscheck; each transaction's return value holds the full verdict):

| Step | Ledger | Recorded verdict | Tx |
|---|---|---|---|
| Before: `refresh` | 6253203 (23:07:48 UTC) | **0, prices agree** (4 bps) | [`e75d64d8…`](https://stellar.expert/explorer/testnet/tx/e75d64d8c78c5b0efe8b6f8595bc3d6de537604725a3c194334cd7a7a4e092e5) |
| Move tXLM 100× | — | — | [`5cedd282…`](https://stellar.expert/explorer/testnet/tx/5cedd2820a769958bb15aff57900d626072cd04d764e0caaf6c8709d5886484c) |
| During the attack: `refresh` | 6253207 (23:08:08 UTC) | **2, disagreement** (9,801 bps): Crosscheck gives no price | [`49343f91…`](https://stellar.expert/explorer/testnet/tx/49343f91894e407259b085235e41f44ccec0e3ca8efdaef63e7c16ef0e577f4a) |
| Reset (anyone may) | — | — | [`d256579a…`](https://stellar.expert/explorer/testnet/tx/d256579a0fbbc8f605b99520e96a3189bc4bc0ca17653e0273407ac6313e7dc6) |
| After: `refresh` | — | **0, prices agree** (21 bps) | [`61b2e03d…`](https://stellar.expert/explorer/testnet/tx/61b2e03d8146d0218ae59a7a983b357dfd9d9377af7f0c26c17add75d329989b) |

The verdicts in the first and third rows were read back from Stellar's RPC (`getTransaction`) after the fact. Status SUCCESS, verdict 0 and 2.

**Refusals recorded on the ledger** (third run). Wallets and the CLI won't send a transaction that will fail, so these were built with the official JS SDK without that step (`scripts/evidence/`) and sent. Each is a real transaction with status FAILED, a fee charged, and the reason in its diagnostic events (read back with RPC `getTransaction`):

| Refusal | Ledger (UTC) | What the ledger shows | Tx |
|---|---|---|---|
| Price moved 100× by a second account (`crosscheck-borrower`) | — | override active | [`874cce63…`](https://stellar.expert/explorer/testnet/tx/874cce6377cde4ddcd7cca11fe08dba02542c45380158f10d9e23d7070197dc3) |
| `refresh` during the move | — | verdict **2, disagreement**, 9,801 bps | [`880f2dae…`](https://stellar.expert/explorer/testnet/tx/880f2dae03767f04468773b03b5eb997be10e509494f40db785e4a1ccf379ca9) |
| **Visitor borrows 3,000 tUSDC from "Crosschecked (demo)"** | 6253377 (23:22:18) | **FAILED.** The pool asked Crosscheck for tUSDC: $0.9998 (Reflector, RedStone, Chainlink agree). It asked for tXLM: demo feed $11.91, RedStone $0.1193, so Crosscheck returned no price (`void`). The pool then stopped: `VM call trapped: UnreachableCodeReached` in `submit`. No loan | [`e09db9df…`](https://stellar.expert/explorer/testnet/tx/e09db9df10ad8c5be9fdab1457875b547b28af7afd96c9b4a3cfcc2c2c0cbb36) |
| Price reset | — | — | [`6e5fd4bc…`](https://stellar.expert/explorer/testnet/tx/6e5fd4bc2338eebc2ec533f3a81fa320986a11300c06a9176ff5772a6ebf7063) |
| **Visitor claims from the faucet a second time** | 6253386 (23:23:03) | **FAILED**, faucet `CBHVLF…` error **#2 = `TooSoon`** | [`5da265f8…`](https://stellar.expert/explorer/testnet/tx/5da265f8c062e4cdc9fc415a02eac8e9e48e74ecd05e5584bcf609a1f6c86270) |

## Name in the Stellar Registry (testnet)

Crosscheck is registered by name in the official Stellar Registry, so tools can find it as `unverified/crosscheck` instead of by address.

- The Registry's main ("verified") list on testnet (`CAAXJE…HI4M`, the ID built into `stellar-registry-cli`) has a manager who must approve every new name. Its open channel `unverified` (`CDBL7MNO7UI5OAAIC67UIWKQ4P3S6RVQSFCQXUHUW6TOFCXSYRPNHY4S`) has no manager; the owner signs.
- `register_contract(crosscheck, CDS5XO…, owner = admin)`, 14 Dec 2026 23:37 UTC: [`9d45f65c…`](https://stellar.expert/explorer/testnet/tx/9d45f65cb9e05dac2ee8f94e762c9fb66896074ea8e7cab09c4c7db8e062dc19). Same contract call the official CLI's `register-contract` makes.
- Lookup afterwards: `fetch_contract_id("crosscheck")` → `CDS5XO4H5AW2TUS3ODDWWZKTI6SS3KJ7PIIW2QI5J4RJIYJM6PABOSPM`; `fetch_contract_owner` → admin `GC5GYM…YUR`.

## First version (v1), kept as a record

The first deployment, before the timelock and the third source. Its contracts are still live on testnet, and nothing below has been changed since it was recorded. It was written before the on-chain-only rule: its linked transactions are real, but its verdict readings and read costs were simulations (labelled where they appear) and are not used as evidence for the current version.

### v1 contracts

| Contract | ID | Created by tx |
|---|---|---|
| Crosscheck v1 | `CCHCWJM2KBPC2JPNBG4I7LJYX6ZQODK2IR5AUDSBUOWG3PDEPCPXAGUO` | [`17b903c2…`](https://stellar.expert/explorer/testnet/tx/17b903c22e687076e5cf76a2745f9bae6b1482d6f387134b88e51e1507607e67) (2026-12-14 16:58:23) |
| RedStone adapter | `CA5P2CCDSBW6YXZ6AHEVVATOZGNDIOAGREBDDY3KV4GO2SMKDSORRYAP` | [`5bb918d6…`](https://stellar.expert/explorer/testnet/tx/5bb918d6c1769fb7f79a949f4b3414973dcc41a7e93a6b7b67668cebc11b7c9a) (17:02:33) |
| Blend v2 pool "Crosschecked" v1 (price source = Crosscheck v1) | `CBS6NM3QYQ6KJNNIQM4FB4CDNDBANYLH7DFCVM5LUMV6LEBA7PJ5WVAB` | [`bd69871d…`](https://stellar.expert/explorer/testnet/tx/bd69871df42ff9ddb1db643a30687c852a95c5c86f2ed8c3412019fa0ee295dc) (20:16:43) |
| Blend pool factory · backstop · emitter · comet (BLND:USDC 80:20) | see `deployments/testnet.env` | — |
| Test tokens `tBLND`, `tUSDC`, `tBTC` (issued by our admin account; no value) | see `deployments/testnet.env` | — |

**RedStone adapter reads these RedStone testnet contracts.** Read from its on-chain storage on 14 Dec 2026; they match Stellar's [oracle-providers page](https://developers.stellar.org/docs/data/oracles/oracle-providers):
- BTC `CA4ANRUJLWRNEY6JT46LP2O7YM2R7HJWYWWIQUPW3WQEYXTV7GHIPC3L`
- ETH `CBCT7A5D5SBYUNXYD223N7ODZGENYJPEK32XNVWM3DJ4YFIWQGZUHWIM`
- multi-feed adapter, for USDC and XLM: `CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3`

**Blend contracts are Blend's own release builds.** We take them from `blend-contract-sdk` 2.25.0, and their WASM hashes match Blend's testnet deployment:
- pool `a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e`
- backstop `c1f4502a…`
- pool factory `31328050…`
- emitter `438a5528…`

### v1 price settings (feeds)

Each feed below uses two sources, Reflector external CEX & DEX (`CCYOZJ…RN63`, heartbeat 900 s) and RedStone via our adapter (`CA5P2C…RYAP`, heartbeat 86,400 s), and needs both fresh within 200 bps (2%) of the median.

| Asset | Set by tx |
|---|---|
| `Other(BTC)` | [`ae46e5e5…`](https://stellar.expert/explorer/testnet/tx/ae46e5e5c6a15b9ba2c795bc2b3557c324d8ac812019d321393ebc19c2b85448) |
| `Other(ETH)` | [`5539cdae…`](https://stellar.expert/explorer/testnet/tx/5539cdae2da5cf9fc4e66ce3d42c3bb105c5cbc7d0f4d04c4537a5ef8bc7b78a) |
| `Stellar(tBTC)`, priced as BTC | set by the v1 deploy script |
| `Stellar(tUSDC)`, priced as USDC | set by the v1 deploy script |

**Verdicts read live** (simulation, 14 Dec 2026 ~20:22 UTC). All four were "Prices agree":

| Asset | Gap between sources |
|---|---|
| BTC | 17 bps |
| ETH | 3 bps |
| tBTC | 17 bps |
| tUSDC | 0 bps |

### v1 Crosschecked pool: setup and use

| Step | Tx |
|---|---|
| Add reserve tUSDC (queue, set) | [`a0deca81…`](https://stellar.expert/explorer/testnet/tx/a0deca8132884f0bd86805a41d78a77599d0e1ed5da3568015eefee2101175a6), [`dbd46242…`](https://stellar.expert/explorer/testnet/tx/dbd46242c3547c659460b106269cbfde0a1ccbad94ba55d24e0bb4a9f111a238) |
| Add reserve tBTC (queue, set) | [`72f703e2…`](https://stellar.expert/explorer/testnet/tx/72f703e27b15ec0c125d215448390ee0b5bbfb1766ff0820f1bb2c6ed38d82f5), [`66091683…`](https://stellar.expert/explorer/testnet/tx/660916833c76987d35c8096cba458ed7e17d515f865a62b17146306ceef30bd1) |
| Backstop deposit, 50,000 LP tokens | [`d7185fdc…`](https://stellar.expert/explorer/testnet/tx/d7185fdc5926d2c61ca80f8f3f996ea7c0e15ad45a5c33ede552ef46e9cda268) |
| Activate pool (status 3, then `update_status` → 1 active) | [`cefad73f…`](https://stellar.expert/explorer/testnet/tx/cefad73fcf0baba2963a11f9f00aa07209a4118611d6e20868d5e946d8c8d016), [`46ab1dfa…`](https://stellar.expert/explorer/testnet/tx/46ab1dfa8cb03724ae287f5b0e86679586fc6b2c4bc34276ddf89585836a1861) |
| Lender supplies 100,000 tUSDC | [`5d5d0c43…`](https://stellar.expert/explorer/testnet/tx/5d5d0c43deba0db55417dcc947db4344c214dc6ecd9f7dd3d2708745dd351c9d) |
| **Borrower: 1 tBTC collateral → borrows 10,000 tUSDC, priced through Crosscheck** | [`4b003aeb…`](https://stellar.expert/explorer/testnet/tx/4b003aeb645a584b6242a72dfa6eb578cd724c70b6996337b0410d2a8ceb705d) |

**Resource cost:**
- The borrow transaction used **9,726,711 CPU instructions**, decoded from its envelope. Testnet's per-transaction limit is 400M ([Stellar Lab network limits](https://lab.stellar.org/network-limits), read 14 Dec 2026).
- One Crosscheck read with two live sources cost 4,307,931 instructions in simulation. Of that, the Reflector read alone was 806,967 and the RedStone adapter read 2,677,614, so Crosscheck's own logic adds about 0.8M.

## Tests

As of 14 Dec 2026 (soroban-sdk 30.0.0), `cargo test` passes **48 tests**: 37 in `crosscheck`, 2 in `redstone-adapter`, 2 in `chainlink-adapter`, 4 in `demo-oracle` and 3 in `faucet`. The 5 property tests run 300 random cases each, following Stellar's [fuzzing and property-testing guide](https://developers.stellar.org/docs/build/guides/testing/fuzzing). They include:

| Test | What it shows |
|---|---|
| `test_blend::blend_pool_runs_on_crosscheck` | A real Blend v2 pool (Blend's own WASM) runs on Crosscheck: deposit, borrow, repay, withdraw |
| `test_blend::attack_replay_single_source_drained_crosscheck_refuses` | **With mock prices:** the single-source pool lends 85,000 USDC against about $1,590 of USTRY; the Crosscheck pool refuses |
| `test_blend::crosschecked_pool_pauses_then_recovers` | The cost of failing closed, shown openly: lending pauses while sources disagree, then resumes |
| `test_blend::slow_reference_within_heartbeat_is_accepted` | A source that is 20 hours old but within its own heartbeat still counts |
| `test_blend::fallback_keeps_the_pool_usable_at_the_honest_price_during_an_attack` | With the opt-in fallback on, during the attack the pool keeps the last agreed $1.06: an ordinary borrow works, the attacker's 85,000 borrow is still refused |
| `test::rejects_when_one_source_is_manipulated_100x` | One source moved 100x makes the verdict "disagree" |
| `test::feed_changes_wait_for_the_timelock`, `replacing_a_live_feed_keeps_the_old_one_until_unlock`, `admin_can_cancel_and_anyone_can_apply` | Feed changes can't take effect before the timelock; the old feed keeps pricing until then |
| `test::admin_moves_in_two_steps`, `accept_needs_the_proposed_admins_signature` | The admin role can't be taken without the new admin's own signature |
| `test_props::one_manipulated_source_is_always_refused` | Across random prices, decimals and source counts, one source moved 10% or more never gets a price through |
| `test_props::fallback_only_ever_serves_the_agreed_price` | With the fallback on, a manipulated source never moves the price returned |
| others | Heartbeat, future timestamps, broken sources, prices that round to zero, decimals overflow, extreme values, invalid configs, self-reference, admin-only changes, arbitrary source data never crashing |

## Timeline

- **First project file:** the submission period opened 2026-12-14 17:00 UTC+1. The first project file (`Cargo.toml`) was created at 17:46 UTC+1.
- **First testnet transaction:** 16:56:58 UTC (17:56:58 UTC+1).
- **Git history:** starts when the repository is initialised (see decision D10 in `MASTER_PLAN.md`).

## Read-only research (mainnet, not part of the product)

- **The exploited pool still uses one source:** on 14 Dec 2026 its price source (`CD74A3…MXXR`) read a single source.
- **Mainnet sources agreed:** RedStone and Reflector agreed within 0.22% on XLM, EURC, CETES, USTRY and TESOURO.

These reads were simulations: nothing was signed or sent.

**Mainnet Blend v2 pools, read by the *Check a pool* page** (15 Dec 2026, ~00:28 UTC; live reads, nothing sent). Pool IDs from Blend's own list ([blend-utils mainnet.contracts.json](https://github.com/blend-capital/blend-utils/blob/main/mainnet.contracts.json)); oracle IDs identified on Stellar's [oracle-providers page](https://developers.stellar.org/docs/data/oracles/oracle-providers):
- **YieldBlox v2** `CCCCIQ…GYFS`: status 3 (on ice). Its price contract `CD74A3…MXXR` is a Blend oracle aggregator with **one** oracle, Reflector Stellar Mainnet DEX `CALI2B…LE6M`, so all 8 assets have a single source. XLM lenders' share value (b_rate) 0.4756; USDC 0.9923. AQUA and USDGLO have no second source among Reflector CEX/DEX and RedStone. Selling 1,000 USDGLO on the Stellar DEX returned about 498 USDC.
- **Fixed v2** `CAJJZS…BXBD`: status 3. Aggregator `CCVTVW…OATS` with one oracle, Reflector External CEXs & DEXs `CAFJZQ…DLN`. 382M XLM supplied; selling 10% of it (38.2M XLM) on the Stellar DEX returned about 714k USDC (order books and classic pools only; Soroban AMMs and exchanges not included).
- Today the independent sources agree on every asset they both list (XLM within 0.34%). The gap is structural: one source per asset, and thin DEX depth for some collateral.
