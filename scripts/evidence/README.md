# Evidence tools

Wallets and the Stellar CLI simulate a transaction first and refuse to send one that will fail. The network itself accepts it: the transaction is applied, fails, is charged its fee and is recorded on the ledger with the contract's error in its diagnostic events (see Stellar's [transaction lifecycle](https://developers.stellar.org/docs/learn/fundamentals/transactions/transaction-lifecycle)).

These scripts use the official JS SDK to build such transactions so that every refusal Crosscheck claims is a public, failed transaction, not a local simulation:

- `build-raw.mjs <spec.json>`: builds a call with an explicit footprint and resource budget (no simulation).
- `build-swap.mjs <source> <contract> <fn> <harmlessArgs> <realArgs>`: simulates the call with harmless arguments (which succeed), then builds it with the real arguments, reusing that footprint and auth.

- `archive.mjs`: saves every transaction cited in `docs/EVIDENCE.md` (signed envelope, result, full effects) to `docs/evidence-archive/`, so the evidence outlives a testnet reset. Append-only: records already saved are kept byte for byte.
- `verify.mjs`: checks that archive with no network: each hash recomputed from its envelope, each signature, each result. Run in CI.

`build-raw.mjs` and `build-swap.mjs` print an unsigned transaction. Sign and send it with the Stellar CLI:

```bash
npm install
SIGNED=$(stellar tx sign --sign-with-key <identity> --network testnet "$(node build-raw.mjs spec.json)")
stellar tx send --network testnet "$SIGNED"
```

Testnet only. Each failed transaction costs a small fee in test XLM.
