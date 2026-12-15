# crosscheck-client

A typed TypeScript client for **Crosscheck** on Stellar testnet. Not audited, testnet only.

`src/` is generated from the deployed contract (`CCOL7Q…MUG2`) by the Stellar JS SDK's own binding generator, so every method, argument and return type matches the contract on the ledger. Don't edit `src/` by hand; regenerate it.

## Run the example

Requires Node 22.18 or later.

```bash
npm install
npm run example          # live verdict for BTC
npm run example -- ETH   # or ETH
```

The example only simulates calls: it signs nothing, sends nothing and costs nothing. Output looks like this (real run, 15 Dec 2026):

```
BTC: prices agree
price for a pool: $45,318.1608 (as of 2026-12-15T10:25:00.000Z)
gap among the sources used: 0.33%
  CCYOZJ…RN63  $45,167.8633  fresh
  CAT3YO…JY5L  $45,318.1608  fresh
  CCGTZ3…B5BR  $45,334.8167  fresh
```

## Use it in your code

```ts
import { Client, networks, type Asset } from "crosscheck-client";

const crosscheck = new Client({
  ...networks.testnet,                          // contract ID and network passphrase
  rpcUrl: "https://soroban-testnet.stellar.org",
  publicKey: "<any existing G… address>",        // the source of simulated reads
});

const asset: Asset = { tag: "Other", values: ["BTC"] };
const { result: price } = await crosscheck.lastprice({ asset }); // { price, timestamp } or null
const { result: check } = await crosscheck.check({ asset });     // verdict, median, spread_bps, every source's reading
```

To send a transaction (for example `refresh`, which records the verdict on-chain), pass `signTransaction` from your wallet (for example Stellar Wallets Kit) in the client options, then call `await (await crosscheck.refresh({ asset })).signAndSend()`.

| Method | Returns |
|---|---|
| `lastprice({ asset })` | The median of the fresh sources a majority agrees on, or `null` (SEP-40) |
| `check({ asset })` | `verdict` (0 agree, 1 too few fresh, 2 no majority), `median`, `spread_bps`, `timestamp`, and each source's `price`, `timestamp`, `status` (0 fresh, 1 missing, 2 stale, 3 invalid, 4 outvoted) |
| `refresh({ asset })` | Same as `check`, as a transaction anyone may send |
| `base()`, `decimals()`, `assets()` | USD, 7, the configured assets |
| `feed({ asset })`, `pending({ asset })`, `delay()` | Settings, a change waiting in the timelock, the timelock length |
| `admin()`, `proposed_admin()` | The admin, and any admin waiting to accept |
| `Client.deploy({ … })` | Deploys your own Crosscheck from the uploaded code (see the website's *Launch a pool*) |

## Regenerate

After a new deployment, with the Stellar JS SDK's CLI (installed with `npm install`):

```bash
npm run regenerate
```

MIT licensed. Part of [Crosscheck](../../README.md).
