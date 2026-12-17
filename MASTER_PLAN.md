# Crosscheck: Master Plan

> **What this file is:** the single source of truth for what we are building, why, how, and in what order. If anything is unclear later, come back here first.
>
> **Owners:** the two partners (founder plus Claude as engineering and design partner).
> **Status:** 15 Dec 2026. Decisions D1–D8 and D10 (hosting) approved; all planned pieces built on testnet. Website live on Vercel. Launch wizard, Developers area, MCP server, quality pass and full test run done (docs/TESTING.md). Remaining (founder): a run with a real wallet extension, and the DoraHacks submission.
> **Rule:** any change to scope, architecture, contracts or plan is written into the [change log](#12-change-log) only *after* the partner approves it.

---

## 1. The product in one breath

**Crosscheck: lending pools only lend when prices agree.**

- **The problem.** Lending pools on Stellar decide how much you can borrow from a price. Most pools take that price from **one** source.
- **What went wrong.** On 22 Feb 2026, one thin market pushed one source's USTRY price about 100x, and a Blend pool lent out about $10M against worthless collateral.
- **What Crosscheck does.** It asks **several independent price sources** and returns a price only when a strict majority of the fresh ones agree. A bad or manipulated source in the minority is outvoted and named; with no majority there is no price, so the pool makes no loan instead of a bad one.
- **Who it's for.**
  1. **Pool creators** use Crosscheck as their pool's price source.
  2. **Depositors** can see whether a pool's prices are crosschecked or come from a single source.
  3. **Developers** can call Crosscheck from their own contracts, using the standard Stellar price interface (SEP-40).

**It's a product, not a prototype:** every screen uses real contracts and real price data on Stellar testnet, and anyone can use it with a testnet wallet.

## 2. Why this wins *this* hackathon

The rules were re-read on 14 Dec 2026: [Official Rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules), last updated 9 Dec 2026.

| What the organizer says | Where | How Crosscheck answers |
|---|---|---|
| "Never trust a single price feed for anything that moves money. Check freshness and the liquidity behind it." | Resources page, Oracles section | It's literally our product: multiple sources, per-source freshness, and liquidity shown on *Check a pool* |
| SDF wants "price deviation guards… **multi-source consensus**, and circuit breakers that pause sensitive functions"; "Trust no single price feed" | [SDF DeFi Security Standards, 20 Jul 2026](https://stellar.org/blog/ecosystem/stellar-defi-security-standards-and-best-practices) | Crosscheck *is* multi-source consensus: a majority of fresh sources sets the price, a minority is outvoted, and with no majority there is no price, so the pool won't lend |
| "Price guard" listed as an idea; "a sharp, working 'mild' project beats an unfinished moonshot" | Ideas page | A sharp, working, deeply verified version of exactly that |
| Judges "clone, build and run", "check on-chain references"; "Claims the judges can't confirm count as not done" | Rules §5 | Every claim gets a tx hash or a test, in [docs/EVIDENCE.md](docs/EVIDENCE.md) |
| Working product 30 · Innovation 25 · Market fit 25 · Code quality 20; ties go to Working product | Rules §5 | Scorecard in §8 targets every line |
| Only work done 14–29 Dec is scored; the repo at the deadline is judged | Rules §4 | All our files were created after 17:00 UTC+1 on 14 Dec. The first file, `Cargo.toml`, was created at 17:46 UTC+1, and the first testnet transaction was at 17:57 UTC+1. |
| Own original work, or third-party code we're licensed to use; plagiarism disqualifies | Rules §4, §10 | Our own design and code. We use open-source tools under their licenses with attribution (Blend's release builds, Stellar's SDKs and tools, Stellar Wallets Kit, Fontsource fonts). We never copy another project's code, branding or concept. |

**Plugs into what they listed:** Blend, the lending protocol on their "DeFi to plug into" list; Reflector, RedStone and Chainlink from their oracle-provider page; and their tools (Stellar CLI, Scaffold Stellar, Stellar Wallets Kit, JS SDK, Stellar Lab, fuzzing guide).

## 3. What we build (the complete product)

### 3.1 On-chain (Soroban, Rust)

| Piece | Purpose | State today |
|---|---|---|
| `crosscheck` contract | SEP-40 price source: 1–5 sources, per-source heartbeat; the median of a strict majority that agrees within the band, outliers outvoted and named; no price without a majority. `check()` explains every verdict. Feed changes behind a timelock (D2); two-step admin hand-over; opt-in fallback (D4). | v3: 44 tests (unit, property, real Blend), fuzzed; live on testnet (`CCOL7Q…MUG2`); v1 and v2 kept live as a record |
| `redstone-adapter` | Makes RedStone's testnet feeds readable in SEP-40 format | Built, 2 tests, live on testnet |
| `chainlink-adapter` | Third independent source: SEP-40 view over Chainlink's Data Feeds proxy | Built, 2 tests, live on testnet (`CCGTZ3…B5BR`) |
| Demo contracts (testnet only) | `demo-oracle`: passes an honest price through; any visitor can sign a move that lasts a few minutes, then the honest price returns by itself. `faucet`: no admin, fixed amounts, once per wallet per cooldown (one for test tokens, one for backstop LP tokens for *Launch a pool*). All report `demo_only() = true`. They run on a separate demo Crosscheck and demo pools, so moves never touch the real pool | Built, 4 + 3 tests; on testnet; attack and launch run end to end (EVIDENCE) |

### 3.2 Website (one app, six pages)

1. **Home: "Why prices need a second opinion."**
   - It tells the story: one price lied, a pool lost about $10M, and here is how Crosscheck stops it.
   - It shows **live verdicts** from our testnet contract on a price ticket: every source's reading, the agreed price, and a verdict stamp ("prices agree" or "no price"), read from the ledger every 20 s.
2. **Try the attack** (interactive, real testnet transactions).
   - The page opens with receipts and the recorded video. The visitor can reveal the wallet steps to use the two demo pools.
   - The visitor connects a testnet wallet, gets free test tokens, pumps the fake price 100x, and tries to borrow from both.
   - One pool lends; the Crosscheck pool refuses (recorded on-chain as a failed transaction) and still lends honestly during the attack. Every outcome links to the real transaction.
3. **Check a pool.**
   - For each lending pool: where each asset's price comes from, with flags for "single source" and "crosschecked"; whether today's sources agree; and how much of each collateral asset could actually be sold, compared with how much the pool accepts.
   - Reads mainnet pools read-only, and testnet pools (D5).
4. **Launch a protected pool.** (Built 15 Dec.) The page leads with the recorded launch and keeps the live verdict preview available without a wallet.
   - A guided wizard: the visitor's wallet deploys their own Crosscheck (from the installed v3 code), a Blend v2 pool through Blend's factory with it as the oracle, reserves, a backstop, and opens the pool. Ten signatures; live verdict and pool status read back from the ledger. Testnet.
   - Before signing, the visitor chooses the assets (tUSDC, tBTC, tXLM), each asset's sources and maximum ages, the band, the minimum, the collateral factor and the timelock, within fixed limits, starting from suggested settings; a live preview shows the verdict each asset would get right now (Crosscheck's rule in TypeScript, matched against the contract). Run end to end with custom choices on 15 Dec (EVIDENCE).
5. **Evidence.** Checks the recorded success or failure of selected testnet receipts when the page opens. The linked evidence record and offline archive cover all cited transactions.
6. **Developers** (built 15 Dec, Phase 3): a docs sidebar and editor-style code panels (tabs, line numbers, copy, download). Quickstart in CLI, TypeScript, the plain SDK and Rust (the Rust example compiled against soroban-sdk 30); interface, types, verdict steps and errors; Blend integration; the TypeScript client; `llms.txt` and `skill.md` shown in full; security and limits; changelog. `#/integrate` still opens it.

### 3.3 Developer kit

- **TypeScript client** (`packages/crosscheck-client`, built 15 Dec), generated from the deployed contract with the Stellar JS SDK's binding generator (`stellar-js generate`), with a runnable example that reads live verdicts.
- **`skill.md` and `llms.txt`** (built 15 Dec) so AI agents can integrate Crosscheck; also served from the website root.
- **Read-only MCP server** (`packages/crosscheck-mcp`, built 15 Dec, founder approved, official MCP TypeScript SDK 1.32.2): `list_assets`, `get_price`, `explain_verdict`, `check_pool` (mainnet read only). No keys, no signing. A live test through the official MCP client runs in CI.
- **Read-only CLI example:** "check this asset now" (in the README).

### 3.4 Not building (scope guard)

- Our own oracle network.
- A lending protocol.
- RWA liquidation markets.
- The full Exitability Atlas.
- Anything on mainnet. **Mainnet is roadmap**: about 31–33 XLM, when the founder decides.

## 4. Stellar tools we use, all from Stellar's own docs or the hackathon Resources page

The Resources page specifies: Protocol 30; Stellar CLI 30.0.1; Soroban Rust SDK 30.0.0; JavaScript SDK 17.4.0 on Node 22.12+. Current versions are always on the [software-versions page](https://developers.stellar.org/docs/networks/software-versions).

| Need | Official tool | Source | Notes |
|---|---|---|---|
| Contracts | Soroban Rust SDK 30.0.0 | Resources page | In use (D1 done) |
| Build and deploy | Stellar CLI 30.0.1 | Resources page | In use |
| App scaffold and typed clients | Vite + React + TypeScript (the stack Scaffold Stellar generates); typed client from the JS SDK's binding generator | Resources page; [docs](https://developers.stellar.org/docs/tools/scaffold-stellar) | In use. `stellar scaffold init` itself not used: it would restructure the repo |
| Wallet connection | Stellar Wallets Kit (`@creit.tech/stellar-wallets-kit` 2.8.0, MIT) | Resources page | Supports Varial (formerly Freighter) and the other major wallets |
| Chain access | `@stellar/stellar-sdk` 17.5.0 (17.4.0 listed on the Resources page; 17.5.0 is the next release of the same line) | Resources page | In use |
| UI components | Stellar Design System (`@stellar/design-system` 4.0.3, Apache-2.0, used by Stellar Lab) | stellar/stellar-design-system on GitHub | Not used: our own design system (D7) |
| Inspect and fund | Stellar Lab, Friendbot | Resources page | Evidence links and test funding |
| Price sources | Reflector, RedStone, Chainlink (Pyth needs a subscription, so it's excluded) | [Oracle providers](https://developers.stellar.org/docs/data/oracles/oracle-providers) | Addresses below |
| Lending protocol | Blend v2 (release WASMs from `blend-contract-sdk` 2.25.0, unmodified, in `contracts/crosscheck/testdata/blend`; hashes match Blend's testnet deployment) | Resources page, "DeFi to plug into" | In use |
| Testing | Fuzzing and property testing guide | Resources page | In use: property tests and a cargo-fuzz target |
| Contract names | Stellar Registry | Resources page | In use: `unverified/crosscheck` on testnet (D8) |
| Data | RPC (`simulateTransaction`, `getLedgerEntries`, beta `queryEvents`); Horizon for DEX order books and paths | Resources page | Reads are free |
| AI help | Stellar Docs MCP, Raven MCP, Stellar Skills | Resources page | Optional; decision D9 |

**Price sources on testnet** (from Stellar's oracle-providers page, read 14 Dec 2026):

| Source | Testnet address | Interface | Use |
|---|---|---|---|
| Reflector, external CEX & DEX | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` | SEP-40 | In use |
| Reflector, Stellar DEX | `CAVLP5DH2GJPZMVO7IJY4CVOD5MWEFTJFVPD2YY2FQXOQHRGHK4D6HLP` | SEP-40 | Candidate |
| RedStone, multi-feed adapter | `CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3` | RedStone (not SEP-40) | In use, via our adapter |
| RedStone BTC / ETH feeds | `CA4ANRUJ…PC3L` / `CBCT7A5D…HWIM` | RedStone | In use, via our adapter |
| Chainlink Data Feeds proxy | `CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4` | `latest_round(data_id, decimals)`, answer as I256 at the requested decimals, not SEP-40 | In use, via our adapter (feed IDs from docs.chain.link: BTC, ETH, USDC) |

**Brand rules** ([SDF Brand Policy](https://stellar.org/brand-policy)):
- We may say **"Built on Stellar"** and show the unaltered Stellar logo, kept apart from our own branding.
- We must include: *"Stellar" is a trademark of the Stellar Development Foundation. This is independent software, not affiliated with, sponsored or endorsed by the Stellar Development Foundation.*
- We may **not** put "Stellar" in our product name or domain. "Crosscheck" is fine.

## 5. Architecture

```
                 ┌──────────────── testnet ────────────────┐
 Reflector ──────┼─▶                                         │
 RedStone ─adapter─▶ Crosscheck ──────────▶ Blend v2 pool "Crosschecked"
 Chainlink ─adapter▶ (heartbeat per source · majority      (lastprice per asset)
                 │    within the band · min sources)         │
                 └──────────────────┬───────────────────────┘
                                    │ simulateTransaction (free reads) · signed txs via wallet
                 Website (Vite + React · Stellar Wallets Kit · stellar-sdk), static, no backend
                 Home · Try the attack · Check a pool · Launch a pool · Evidence · Developers
```

- **Majority rule:** a minority of bad sources is outvoted; with no majority there is no price, and no price means no lending against that asset.
- **Fallback option:** opt-in per feed, max 1 hour, serves only the last agreed price (D4). Off on our testnet feeds.
- **Security posture**, following SDF's standards:
  - admin powers are documented;
  - feed changes wait for a timelock (1 hour on testnet) and anyone can see them queued (D2);
  - the admin role moves only with the new admin's signature;
  - "not audited, testnet only" is stated everywhere;
  - no secrets go in the repo.

## 6. Design direction

**Concept: "the ledger."** Crosscheck's promise is that every claim is a record anyone can check, so the design is built from records:
- a live price **ticket** for each asset, with every source's reading and a verdict **stamp** (cobalt when prices agree, ember when refused);
- **receipts** for recorded transactions, each looked up on the ledger as it is shown;
- a **ticker tape** of the evidence transactions;
- a footer that ends like the bottom of a receipt.

**Principles:**
- originality, and a story told in order: the incident, the attack, the refusal, the proof;
- equal light and dark themes;
- accessibility: WCAG AA contrast, keyboard, visible focus, reduced motion;
- design tokens in one place (`web/src/styles.css`);
- every state designed: loading, empty, error, success;
- motion only where it means something (a live read, a verdict landing);
- no decoration without meaning, no generic dashboard cards.

**Stellar identity:** "Built on Stellar" with the trademark notice, explorer links for every transaction, and Stellar wallets through Stellar Wallets Kit.

The full brand kit (logo "Overlap", palette, type, components, motion, accessibility) is in [`docs/BRAND.md`](docs/BRAND.md).

## 7. Plan, day by day (deadline 29 Dec 2026, 21:00 UTC+1)

| Day | Deliverable | Done when | Status (15 Dec) |
|---|---|---|---|
| 15 Dec | Decisions answered. Repo under git. Contract upgrades approved in D1–D4. | Tests pass; changes logged in §12 | ✅ Done |
| 16 Dec | Adversarial and property tests, Chainlink adapter, redeploy on testnet, coverage-guided fuzzing | `docs/EVIDENCE.md` updated with new IDs and hashes | ✅ Done (fuzzing runs in CI) |
| 17 Dec | Brand kit (logo, wordmark, colours, type, motion) and design tokens, in light and dark | `docs/BRAND.md` plus a tokens file | ✅ Done (`docs/BRAND.md`, tokens in `web/src/styles.css`) |
| 18–19 Dec | Website foundation (Vite + React, Wallets Kit) and **Home** with live verdicts | Live testnet data on screen; no mock in the user path | ✅ Done |
| 20–21 Dec | **Try the attack**: demo feed, faucet, two pools | A visitor completes it end to end with a testnet wallet | ✅ Run end to end on testnet; founder's own-wallet run still to do |
| 22 Dec | **Check a pool** | Real pools listed with source and exit-capacity data | ✅ Done |
| 23 Dec | **Launch a protected pool** wizard | A new pool deployed from the UI, with its tx hash recorded | ✅ Done: asset choice, suggested settings, live preview; deployed from the UI with custom choices (EVIDENCE) |
| 24 Dec | TypeScript client, `skill.md`, `llms.txt`, Docs pages | An integration example runs | ✅ Done: client, example, agent files, Developers area |
| 25 Dec | Polish: responsive, accessibility, motion, both themes | Checklist in §10 passes | ⏳ Partly (contrast fixed; keyboard and tablet checks to do) |
| 26 Dec | Independent review as judge, security reviewer, first-time user and partner. Fix what we find. | Review notes plus fixes logged | ⏳ To do |
| 27 Dec | Clean-clone test on a fresh machine; demo video (optional); final docs | Every command in the README works from scratch | ⏳ Clean copy tested on this machine and in CI; fresh machine to do |
| 28 Dec | **Submit on DoraHacks** (founder's account) | Submission live | ⏳ To do |
| 29 Dec | Buffer only. No new features. | — | — |

## 8. Scorecard: the 95 bar

95/100 is **our internal quality bar**, scored against the official rubric. It isn't a prediction or a promise: we can't see the other entries (135 builds on 15 Dec), and the judges decide. Each line below says what "full marks" requires; we score honestly on 26 Dec.

| Criterion | Max | What full marks requires | Evidence |
|---|---|---|---|
| Working product | 30 | Every page works on testnet with real data; a judge can run the attack themselves; one-command local run; nothing mocked in the user path | Live link, tx hashes, `cargo test`, clean-clone run |
| Innovation | 25 | Per-source freshness, an explained verdict (`check`), the interactive real-attack replay, outvoted sources named on-chain, launching a protected pool from a wallet, an agent-ready integration kit | Demo, docs |
| Market fit | 25 | Answers the ecosystem's biggest 2026 incident and SDF's own written standard; real pools analysed; a pool creator can launch a protected pool in minutes | *Check a pool*, wizard, cited sources |
| Code quality | 20 | Small, readable contracts; unit, property, fuzz and adversarial tests; CI; documented admin powers; no secrets; typed clients | Repo, tests, `SECURITY.md` |

## 9. Decisions

D1–D8 were approved on 14 Dec, D10's hosting choice on 15 Dec (see the change log). D9 is optional and open.

| # | Decision | Outcome | Why it matters |
|---|---|---|---|
| D1 | **Move contracts from Soroban SDK 25.3.2 to 30.0.0**, the version the Resources page specifies | Done: soroban-sdk 30.0.0. Blend's release WASMs are loaded directly in tests (no SDK-25 test kit needed), and integration is proven on testnet. | Matches the organizer's stated versions; the Resources page warns about some 25.x builds |
| D2 | **Timelock on feed changes** (queue, then apply after a delay, like Blend's own `queue_set_reserve`) | Yes | SDF standard: "Timelocks on non-urgent privileged changes". Done: 1 h on testnet, used publicly (EVIDENCE). |
| D3 | **Add Chainlink as a third source** via a small adapter | Done: Chainlink adapter live | With 3 sources, one bad source is outvoted and the pool keeps running |
| D4 | **Fallback when sources disagree** (time-limited conservative price instead of a hard pause) | Done: opt-in per asset (`hold_secs`, max 1 h), off on our feeds | A hard pause also blocks liquidations; we must show we handled that |
| D5 | ***Check a pool* reads mainnet pools (read-only, free, no deployment)** | Done: labelled read-only; everything we *deploy* stays testnet | Testnet has no real pools; real data is what proves market fit |
| D6 | **Public demo contracts on testnet**: a fake price feed anyone can move, and a faucet for test tokens | Done: all report `demo_only() = true` | Lets judges run the attack themselves |
| D7 | **Stellar Design System**: use it as a base, or build our own components on Stellar's tools | Our own visual system (`docs/BRAND.md`); SDS not used | Uniqueness vs speed |
| D8 | **Register "crosscheck" in the Stellar Registry** (testnet) | Done: `unverified/crosscheck`, pointing at v3 | Uses a tool the organizer highlighted |
| D9 | **Connect Stellar's Docs or Raven MCP** to my tools | Optional, open. It needs the founder to add a connector. | Faster, more accurate Stellar answers |
| D10 | **Publishing**: a public GitHub repo under your account; free hosting; a DoraHacks submission from your account | Repo public (15 Dec), CI green. Hosting: **Vercel, free plan**, live at https://crosscheck-five-flame.vercel.app since 15 Dec (deploys on every push to main; the founder signed in, Claude configured and deployed). `crosscheck.vercel.app` belongs to someone else, so Vercel assigned this name; the founder chose to keep it. DoraHacks submission: to do | All three are outward actions only you can approve |

## 10. Quality gates (nothing ships without these)

Ticked only where verified; status 15 Dec.

- [x] Every claim in every doc has a test, a tx hash or a cited source. (The Evidence page checks every listed transaction against the ledger; to recheck in the 26 Dec review.)
- [x] No mock data in any user-facing screen. Demo-only contracts are labelled.
- [x] `cargo test` passes; fuzz and adversarial suites pass. (Locally and in CI.)
- [ ] A clean clone runs per the README on a fresh machine. (A clean copy passes here and in CI; a different machine is still to do.)
- [ ] Light and dark themes reviewed on desktop, tablet and mobile. (Desktop and phone done; tablet to do.)
- [ ] Keyboard-only run-through; visible focus; reduced-motion respected; contrast AA. (Focus ring, reduced motion and AA contrast done; keyboard-only run to do.)
- [x] Brand-policy notices are present.
- [ ] No secrets in the repo (a secret scan passes). (Pattern scan for Stellar secret keys and private keys passed on every commit; a dedicated scanner still to run.)
- [ ] An independent review from four viewpoints is done, and its findings are fixed or listed under "Known limits".

## 11. Risks

| Risk | Plan |
|---|---|
| Many "price guard" entries (135 builds on 15 Dec) | Win on depth: real Blend integration, an interactive real-attack replay, evidence, and design quality |
| RedStone testnet data goes stale or is archived | Per-source heartbeats; show the "Not enough fresh prices" state honestly; a third source (D3) |
| Testnet resets or RPC outage during judging | Checked 15 Dec on [developers.stellar.org/docs/networks](https://developers.stellar.org/docs/networks): testnet resets 2–4 times a year at 17:00 UTC, announced at least two weeks ahead; none left in 2026, none announced yet for 2027. So no reset can happen before the 29 Dec deadline; one during judging in 2027 would be announced first. Backups: the three redeploy scripts, the evidence file, a recorded video; and an archive of every evidence transaction's signed envelope and full result in `docs/evidence-archive/` (145 transactions on 15 Dec), checked offline by `scripts/evidence/verify.mjs` in CI |
| Scope too big for 15 days | All planned pieces built by 15 Dec; the remaining days are for review and fixes. Never cut: Home, Try the attack, evidence. |
| Unclear rules on testnet-only entries | The rules allow testnet ("runs on Stellar testnet or mainnet") |

## 12. Change log

| Date | Change | Approved by |
|---|---|---|
| 14 Dec 2026 | Project chosen; 48h experiment passed | Founder |
| 14 Dec 2026 | Renamed to Crosscheck | Founder |
| 14 Dec 2026 | Everything on testnet; mainnet moved to the roadmap | Founder |
| 14 Dec 2026 | New public pool "Crosschecked" replaces the first test pool; old-name traces removed | Founder |
| 14 Dec 2026 | Decisions D1–D8 approved as recommended (SDK 30, feed timelock, Chainlink source, opt-in fallback, read-only mainnet *Check a pool*, public demo contracts, own visual design on Stellar tools, Stellar Registry) | Founder |
| 14 Dec 2026 | D1 done: soroban-sdk 30.0.0; Blend's real contracts (MIT, unmodified wasm, sha256 in `testdata/blend/NOTICE.md`) loaded directly in tests | Build |
| 14 Dec 2026 | D2 done in code: feed changes queued behind a timelock (anyone applies after unlock, admin can cancel); two-step admin hand-over; events for every change | Build |
| 14 Dec 2026 | D4 done in code: opt-in `hold_secs` (max 1h) serves only the last price the sources agreed on; a new feed config clears it | Build |
| 14 Dec 2026 | Tests: 37 Crosscheck (incl. 5 Blend-pool and 5 property tests, 300 random cases each), 2 RedStone adapter, 2 Chainlink adapter: all pass | Build |
| 14 Dec 2026 | D3 in code: `chainlink-adapter` (SEP-40 view over Chainlink's testnet proxy `CBUF6I…K6O4`, feed IDs from docs.chain.link); live testnet reads checked by simulation. Not yet deployed | Build |
| 14 Dec 2026 | Deployed on testnet (founder approved): Chainlink adapter `CCGTZ3…B5BR`, Crosscheck `CDS5XO…OSPM` (3 sources per asset, 2 of 3 fresh, 2% band, 1 h timelock, fallback off), new "Crosschecked" pool `CCEAGQ…VAYQ`; borrow tx `14d256b8…` (15.0M instructions). v1 (`CCHCWJ…` and pool `CBS6NM…`) kept live as a record. Scripts split into two steps | Founder |
| 14 Dec 2026 | Reproducible builds: Rust 1.100.1 pinned; all three deployed WASM hashes match a rebuild. RedStone adapter rebuilt on SDK 30 (`CAT3YO…JY5L`); switch queued through the 1 h timelock (first public timelock use), to be applied from a non-admin account | Founder |
| 14 Dec 2026 | D6 in code: `demo-oracle` (self-expiring, signed price moves over an honest reference) and `faucet` (no admin, cooldown per wallet). Demo runs on its own Crosscheck and pools, never the real one. 48 tests pass. Not yet deployed | Build |
| 14 Dec 2026 | D6 deployed on testnet (`scripts/deploy-demo-testnet.sh`): tXLM, demo feed, demo Crosscheck, pools "Single source (demo)" and "Crosschecked (demo)" (1M tUSDC each), faucet. Attack run from a new wallet: single-source pool lent 3,000 tUSDC on ~$59 collateral; Crosschecked pool refused; honest 20 tUSDC borrow then worked | Build |
| 15 Dec 2026 | Evidence rule (founder): on-chain only, no simulation or mock behind any claim. Refusals now recorded as real FAILED transactions with their reason (timelock `StillLocked`, attack borrow refused, faucet `TooSoon`), built with the official JS SDK (`scripts/evidence/`). Verdicts recorded with `refresh` transactions | Founder |
| 15 Dec 2026 | D8 done: Crosscheck registered as `unverified/crosscheck` in the official testnet Stellar Registry (tx 9d45f65c). The verified list needs the Registry manager’s approval; can be requested later | Claude |
| 15 Dec 2026 | RedStone switch applied through the timelock by a non-admin account (4 apply txs, 23:41 UTC). Four live verdicts recorded on-chain with `refresh` (all agree, 0–15 bps). Simulated readings in EVIDENCE replaced by ledger records; all 87 linked txs checked on testnet (84 successful, 3 deliberate failed refusals) | Claude |
| 15 Dec 2026 | Website built (founder approved: "the front end should communicate everything… like a live website"). `web/`: Vite + React + TypeScript (the stack Scaffold Stellar generates), Stellar Wallets Kit 2.8.0, stellar-sdk 17.5.0. Pages: Home (live verdict for each asset and the ±2% band), Try the attack (9 wallet-signed steps; the refused borrow is sent anyway and recorded as FAILED), Evidence (16 key txs checked live against Horizon), Integrate. Contract calls use the SDK directly rather than generated bindings; `stellar scaffold init` was not used because it would restructure the repo. Attack flow tested on testnet with the site's own code: move 2e972956, refused borrow b00fb8e8 (FAILED: "Crosscheck returned no price for tXLM"), verdict 47490752 (2, 9,801 bps), reset 0b577825. Not yet hosted (D10) | Claude |
| 15 Dec 2026 | D5 built: *Check a pool* page (`web/src/pages/CheckPool.tsx`, `web/src/lib/pools.ts`), founder's go-ahead "Check a pool page". Reads any Blend v2 pool, mainnet read-only or testnet. Presets: YieldBlox v2 and Fixed v2 (Blend's official mainnet list), our three testnet pools. Finding: both mainnet v2 pools price every asset from one Reflector feed via Blend's oracle aggregator; both are on ice. Mainnet reads use plain JSON-RPC to providers on Stellar's RPC-provider list (the SDK's credentialed requests are refused by their CORS) | Claude |
| 15 Dec 2026 | Website redesigned to the founder's direction: our own concept. Concept "the ledger": live price ticket with a verdict stamp, receipts for recorded txs (each looked up on Horizon as shown), ticker tape of the 16 evidence txs, one-hour-lock timeline. Founder approved palette A (cobalt = agree, ember = refused; colour-blind safe) and logo "Overlap" (three sources, a dot where they agree). Fonts: Instrument Serif, Geist, Geist Mono (OFL, via Fontsource). Light/dark toggle; Stellar trademark notice in the footer. Hero kept two-column at the founder's request, receipt beside the ticket. Checked at 1900, 1366 and phone widths | Claude |
| 15 Dec 2026 | Full review at the founder's request (scored about 71/100). Weaknesses found: one outlier among three sources paused the pool, liquidations included; Chainlink's 90,000 s heartbeat exceeded Blend's 24 h price-age limit. Founder: fix every weakness and build everything missing ("everything... don't skip anything") | Founder |
| 15 Dec 2026 | Crosscheck v3 (interface unchanged): a strict majority of fresh sources within the band sets the price, outliers reported (status 4); heartbeats capped at 86,400 s; 7 new tests including one on Blend's own pool for the 24 h limit. Deployed on testnet: Crosscheck `CCOL7Q…MUG2`, pool "Crosschecked" `CCPFBE…34QG` with a borrow, demo Crosscheck and pool with three tXLM sources; attack re-run (refused borrow FAILED #1205, honest borrow during the attack lent); Registry name moved to v3 (tx 6bf13e0f). v2 kept live as a record | Founder |
| 15 Dec 2026 | Code-quality pieces: `LICENSE` (MIT; the founder asked for a licence file, MIT chosen, the same licence as Blend's contracts; the founder can change it), `SECURITY.md`, cargo-fuzz target (31,172 inputs in 600 s on Linux, no failure), GitHub Actions CI (tests, Linux rebuild with hash check, fuzzing, website build), `deployments/wasm-hashes.txt` (Linux rebuild byte-identical to testnet) | Founder |
| 15 Dec 2026 | Developer kit: TypeScript client generated from the deployed contract with the JS SDK's `stellar-js generate` (live example run for BTC and ETH), `llms.txt`, `skill.md`. `docs/BRAND.md` and `docs/ARCHITECTURE.md` written; four colour tokens darkened to pass WCAG AA 4.5:1 | Founder |
| 15 Dec 2026 | *Launch a protected pool* built (`web/src/pages/Launch.tsx`) with a backstop-token faucet `CAS2YP…6MEH` (DEMO ONLY). Run end to end on testnet from a fresh account: Crosscheck `CAU36P…KGOR`, pool `CDPK3P…6LQL` active (11 txs in EVIDENCE). Website: pages and the wallet kit load on demand; `vercel.json` for hosting (D10: Vercel, free) | Founder |
| 15 Dec 2026 | Git history cleaned at the founder's request: no references to other projects or to the earlier front-end prompt; the old graph component renamed; commit dates kept. Force-pushed after the founder's approval; repository made public by the founder. CI fixed (website lockfile written with npm 10 so Node 22 accepts it): all four jobs pass | Founder |
| 15 Dec 2026 | Testnet reset schedule checked on Stellar's networks page: none left in 2026, none announced for 2027, two weeks' notice. Master plan brought in line with the code (sections 1, 3, 4, 5, 7, 8, 9, 10, 11) | Founder |
| 15 Dec 2026 | Evidence archive (founder approved): all 133 transactions cited in EVIDENCE.md saved with signed envelope, result and full effects (`docs/evidence-archive/`); `verify.mjs` recomputes each hash and checks each signature and result offline (133 of 133; a tampered copy fails); new CI job runs it | Founder |
| 15 Dec 2026 | Website live on Vercel (free plan): https://crosscheck-five-flame.vercel.app, built from `web/` on every push to main; all six pages checked live, security headers and agent files served. CI actions moved to Node 24 versions | Founder |
| 15 Dec 2026 | Launch wizard completed (Phase 2): choose assets (tUSDC, tBTC, tXLM), sources, maximum ages, band, minimum, collateral factor and timelock within fixed limits; live preview of each verdict by Crosscheck's rule ported to TypeScript (`web/src/lib/verdict.ts`, 15 contract test cases in CI, and an exact live match with v3's `check`). Run end to end on testnet with custom choices; settings read back from the ledger (EVIDENCE) | Founder |
| 15 Dec 2026 | Developers area built (Phase 3), replacing Integrate: docs sidebar, editor-style code panels, quickstart in CLI, TypeScript, plain SDK and Rust (compiled against soroban-sdk 30), interface, types, errors, Blend integration, TypeScript client, `llms.txt` and `skill.md` in full (checked identical to the served files), security and limits, changelog. `CHANGELOG.md` added. Preview status codes fixed to the contract's (1 missing, 2 stale), with a test that reads them from `lib.rs` | Founder |
| 15 Dec 2026 | Read-only MCP server built (`packages/crosscheck-mcp`, official MCP TypeScript SDK 1.32.2, stdio): `list_assets`, `get_price`, `explain_verdict`, `check_pool` (testnet, or mainnet read only). No keys, simulated reads only, every tool marked read-only. Live test through the official MCP client: 8 checks pass (prices, verdict explanation, unknown asset refused, our pool seen as a Crosscheck, the demo pool and a mainnet pool seen as not, bad input refused); added to CI | Founder |
| 15 Dec 2026 | Quality pass, part 1: keyboard (skip link, focus moved to each new page's heading, focus rings on inputs; all six pages checked: every control named, one h1, no positive tabindex); tablet (768 px: no page overflows); secret scan (gitleaks 8.30.1 in CI over every commit, with a Stellar-seed rule; a local scan of all 14 commits found none) | Founder |
| 15 Dec 2026 | Quality pass, part 2 (review from four viewpoints: judge, integrating developer, pool user, security reviewer): the Developers page's test count now comes from the CI-checked constant; SECURITY.md covers the website, the MCP server and the secret scan; CHANGELOG linked from the README; a CI job runs the TypeScript client's example live (BTC and ETH), passing locally from a clean install. CI run 10: all jobs pass, gitleaks found nothing in any commit | Founder |
| 15 Dec 2026 | Full test run documented in `docs/TESTING.md` (commit `f09cf7a`): 55/55 contract tests, 16/16 rule-port cases, 145/145 archived transactions, 8/8 live MCP checks, client example live, gitleaks clean, live site 26/26 evidence rows match the ledger, all six pages, headers, agent files, keyboard and widths. Not tested, stated there: real wallet extensions, screen readers, performance, real devices | Founder |
| 15 Dec 2026 | Hackathon fit review (founder asked; Details, Ideas, Resources and Rules re-read): Crosscheck is the Ideas tab's "Price guard" with deeper proof; work is inside the submission window (first tx 16:56 UTC 14 Dec, window opened 16:00 UTC). Founder approved 3 follow-ups, done: Blend v2.1 checked on mainnet (pool, factory and backstop code identical to v2 and our fixtures; compatible); verified-source badge (live on-chain code hash = reproducible build, 7 of 7; also on Check a pool and in the MCP server); README *Fastest way to judge* | Founder |
