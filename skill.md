---
name: crosscheck-integration
description: Read prices from Crosscheck, or price a Stellar lending pool with it, on Stellar testnet. Use when a task needs a manipulation-resistant SEP-40 price on Stellar, or a Blend pool priced from several oracles.
---

# Integrating Crosscheck

Crosscheck is a SEP-40 oracle on **Stellar testnet** that returns a price only when a strict majority of its fresh sources (Reflector, RedStone, Chainlink) agree within 2%. It is **not audited**. Never use it with real funds, and never deploy or sign on mainnet for this project.

## Facts to rely on

| Item | Value |
|---|---|
| Network | Stellar testnet, passphrase `Test SDF Network ; September 2015`, RPC `https://soroban-testnet.stellar.org` |
| Contract | `CCOL7QQWQCWI47JY36M7NIVE26BCTCZDAUH54HGRVGVMVKLPX2K3MUG2` (Registry: `unverified/crosscheck`) |
| Base, decimals | `{"Other":"USD"}`, 7 |
| Assets | `{"Other":"BTC"}`, `{"Other":"ETH"}`, and two test tokens: tBTC `{"Stellar":"CDFB4JK7QV7BL3V2V3EVIX2ZX7UYNTPALTSHALQDYQZ22Q4FFWUQJMJL"}`, tUSDC `{"Stellar":"CCG67KL77OZ35CZJ6EG6MZL4PMS4NMRNNCGV24CA2GW6JFT23UQUQB4E"}` |
| `lastprice(asset)` | `{ price: i128, timestamp: u64 }`, or none when no majority agrees |
| `check(asset)` | `{ verdict, median, spread_bps, timestamp, readings[] }`; verdict 0 agree, 1 too few fresh, 2 no majority; reading status 0 fresh, 1 missing, 2 stale, 3 invalid, 4 outvoted |

Confirm the asset list before you rely on it: call `assets()`.

## Task: read a price

1. Prefer a read-only simulation. It's free and needs no key.
   - Stellar CLI: `stellar contract invoke --network testnet --send no --id CCOL7QQWQCWI47JY36M7NIVE26BCTCZDAUH54HGRVGVMVKLPX2K3MUG2 --source-account <any funded G address> -- lastprice --asset '{"Other":"BTC"}'`
   - TypeScript: use `packages/crosscheck-client` (`new Client({ ...networks.testnet, rpcUrl, publicKey })`, then `await client.lastprice({ asset })`).
   - MCP: if the `crosscheck` MCP server (`packages/crosscheck-mcp`) is connected, call `get_price`, `explain_verdict`, `list_assets` or `check_pool`. They only read.
2. Treat "no price" as a normal answer, not an error. It means the sources don't agree right now. Show it to the user; don't fall back to a single source.
3. To show why, call `check(asset)` and report each reading's status.

## Task: price a Blend v2 pool with Crosscheck

1. Pass Crosscheck's address as `oracle` when the pool is created by Blend's pool factory (`deploy(admin, name, salt, oracle, backstop_take_rate, max_positions, min_collateral)`). A pool's oracle can't be changed later.
2. Every reserve asset must be one Crosscheck prices (check `assets()`); otherwise the pool fails when it needs that price.
3. Or use the website's *Launch a protected pool* page, which does all of this from a wallet on testnet.

## Task: run your own Crosscheck

1. Deploy from the uploaded code (WASM hash `c12ed0809ad95ada80cf1c14202fd7af2eb0cf22391f91944d6a12828afecc47` on testnet), with constructor `(admin, base, decimals, delay, feeds)`.
2. Each feed: 1–5 sources `{ oracle, asset, heartbeat }`, `min_sources`, `max_dev_bps` (1–5000), `hold_secs` (0–3600).
3. For a Blend pool keep every `heartbeat` at or below 86,400 s: Blend refuses prices older than 24 h.
4. Later feed changes go through `queue_set_feed`, then wait `delay` seconds, then anyone calls `apply`.

## Don't

- Don't present Crosscheck as audited or production-ready.
- Don't describe a refusal as a bug: refusing without a majority is the point.
- Don't claim protection against a majority of sources failing the same way. Crosscheck outvotes a minority; it can't outvote a majority.
