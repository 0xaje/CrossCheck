# Evidence tools

Wallets and the Stellar CLI simulate a transaction first and refuse to send one that will fail. The network itself accepts it: the transaction is applied, fails, is charged its fee and is recorded on the ledger with the contract's error in its diagnostic events (see Stellar's [transaction lifecycle](https://developers.stellar.org/docs/learn/fundamentals/transactions/transaction-lifecycle)).

These two scripts use the official JS SDK to build such transactions so that every refusal Crosscheck claims is a public, failed transaction, not a local simulation:

- `build-raw.mjs <spec.json>`: builds a call with an explicit footprint and resource budget (no simulation).
- `build-swap.mjs <source> <contract> <fn> <harmlessArgs> <realArgs>`: simulates the call with harmless arguments (which succeed), then builds it with the real arguments, reusing that footprint and auth.

Both print an unsigned transaction. Sign and send it with the Stellar CLI:

```bash
npm install
SIGNED=$(stellar tx sign --sign-with-key <identity> --network testnet "$(node build-raw.mjs spec.json)")
stellar tx send --network testnet "$SIGNED"
```

Testnet only. Each failed transaction costs a small fee in test XLM.
