# AGENTS.md

Instructions for any AI agent or developer working on Crosscheck. Read this and [`MASTER_PLAN.md`](MASTER_PLAN.md) before changing anything.

## What this project is

**Crosscheck** is a SEP-40 price source for Stellar lending pools. It returns a price only when independent oracles agree. It's built for Stellar Hacks: Full Orbit (deadline 29 Dec 2026, 21:00 UTC+1). It's a product for real users, not a prototype.

**Scope:**
- Everything we deploy is on Stellar **testnet**.
- Mainnet is roadmap only. Never deploy to mainnet or sign a mainnet transaction.

## Commands

```bash
cargo test                         # all contract tests (55, incl. property and real-Blend tests)
stellar contract build             # build WASM (wasm32v1-none)
bash scripts/deploy-blend-testnet.sh       # step 1: Blend infrastructure + test tokens (see header)
bash scripts/deploy-crosscheck-testnet.sh  # step 2: adapters, Crosscheck, pool, one borrow
bash scripts/deploy-demo-testnet.sh        # step 3: demo pools, demo feed, faucet
cd web && npm install && npm run dev       # website on http://localhost:5173 (reads testnet live)
cd web && npm run build                    # type-check + static build in web/dist
```

- **Windows:** set `CARGO_TARGET_DIR` to a short path, or linking fails with `LNK1104`.
- **Versions:**
  - Stellar CLI 30.0.1.
  - Contracts use soroban-sdk 30.0.0. Tests load Blend's release WASMs directly from `contracts/crosscheck/testdata/blend`.

## Layout

```
contracts/crosscheck/        the price check (lib.rs), unit tests (test.rs), property tests (test_props.rs),
                             real-Blend tests (test_blend.rs, blend_fixture.rs, testdata/blend)
contracts/redstone-adapter/  SEP-40 view over RedStone's testnet feeds
contracts/chainlink-adapter/ SEP-40 view over Chainlink's Stellar Data Feeds proxy
contracts/demo-oracle/       DEMO ONLY: price feed visitors can move for a few minutes (Try the attack)
contracts/faucet/            DEMO ONLY: test-token faucet, no admin (also the backstop-token faucet for Launch a pool)
contracts/crosscheck/fuzz/   cargo-fuzz target with the verdict's invariants (own workspace; nightly, Linux)
packages/crosscheck-client/  TypeScript client generated from the deployed contract; regenerate, don't hand-edit src/
llms.txt, skill.md           for AI agents; copied into the website at build time (web/scripts/copy-agent-docs.mjs)
.github/workflows/ci.yml     tests, reproducible-build hash check, fuzzing, website build
deployments/wasm-hashes.txt  sha256 of each deployed WASM; must still match after any change that should not touch code
scripts/                     reproducible testnet deployment; scripts/evidence/ records refusals as failed txs
web/                         website (Vite + React + TypeScript, Stellar Wallets Kit, @stellar/stellar-sdk);
                             addresses in web/src/lib/config.ts must match deployments/testnet.env
deployments/testnet.env      live contract IDs (public addresses only)
docs/EVIDENCE.md             every tx hash, contract ID and measurement backing a claim
docs/evidence-archive/       every cited transaction (signed envelope, result, effects); re-run scripts/evidence/archive.mjs after adding evidence
MASTER_PLAN.md               product, plan, decisions, change log
```

## Rules (non-negotiable)

1. **Partner approval for changes.** Don't change scope, architecture, contract interfaces or the plan without the founder's approval. Propose the change, say why, wait, then record it in `MASTER_PLAN.md` §12.
2. **Hackathon rules first.**
   - Follow the [Official Rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules).
   - Use Stellar's own documented tools first (Resources page, developers.stellar.org).
   - Only reuse third-party code we're licensed to use, with attribution. Never copy another project's code, branding or concept.
3. **Real data only.**
   - Never fabricate transactions, prices, balances, users, test results or partnerships.
   - Label demo-only contracts as demo.
   - If a real integration fails, show the failure. Never silently fall back to mock data.
4. **Evidence for every claim.**
   - A claim in any doc or UI must be backed by a test, a tx hash in `docs/EVIDENCE.md`, or a cited source.
   - Separate *documented* (someone says so) from *verified* (we ran it).
5. **No secrets in the repo.**
   - Keys live in the Stellar CLI config (`~/.config/stellar`), never in this folder.
   - Public `G…` and `C…` addresses are fine.
6. **Test the bad paths.** Every feature gets adversarial tests: unauthorised calls, bad inputs, stale or broken sources, extreme values.
7. **Docs match the code.** When behaviour changes, update the README, `EVIDENCE.md` and the plan in the same change.
8. **Don't rewrite verified work.** Inspect what exists, keep what's proven, and continue from the actual state.
9. **Say what you don't know.** If something isn't verified or remembered, say so and check. Don't guess.

## Brand and legal

- Say "Built on Stellar". The Stellar logo must be unaltered and kept apart from ours.
- Include, near the first use of the Stellar brand: *"Stellar" is a trademark of the Stellar Development Foundation. This is independent software, not affiliated with, sponsored or endorsed by the Stellar Development Foundation.*
- Never put "Stellar" in our product name or domain.
- Say clearly, everywhere: **not audited, testnet only.** SDF's DeFi security standards require this for hackathon projects.

## Definition of done (any feature)

- [ ] Works against real testnet contracts and data.
- [ ] Tests cover the happy path and the bad paths.
- [ ] Loading, empty, error and success states designed (UI).
- [ ] Light and dark themes, mobile to desktop, keyboard, reduced motion (UI).
- [ ] Evidence recorded; docs updated.
