# Evidence archive

Stellar testnet is reset a few times a year ([Stellar's networks page](https://developers.stellar.org/docs/networks): 2–4 times a year, announced at least two weeks ahead; none left in 2026). A reset deletes every transaction, including the ones [`docs/EVIDENCE.md`](../EVIDENCE.md) cites.

[`transactions.json`](transactions.json) keeps a copy of each of them, as the network returned it:

| Field | What it is |
|---|---|
| `hash`, `ledger`, `created_at`, `successful`, `source_account` | From Horizon |
| `envelope_xdr` | The signed transaction exactly as it was sent |
| `result_xdr` | The network's result: success, or the failure code |
| `result_meta_xdr` | The full effects, from Stellar RPC: for contract calls, the return value (for `refresh`, Crosscheck's verdict and every source's reading) and the events |

Archived on 15 Dec 2026: **145 transactions**, all with their full effects; later the same day the **21 transactions of the real-wallet run** were appended, then the **4 repay and withdraw transactions**, for **170** in all. The archive is append-only: a saved record is never rewritten (see `appended` in the file). Five other 64-character hashes in `EVIDENCE.md` are contract code (WASM) hashes, not transactions; they are listed under `not_transactions`.

## Check it yourself, with no network

```bash
cd scripts/evidence && npm ci && node verify.mjs
# 170 of 170 transactions verified: hash, signatures and result
```

For every transaction, `verify.mjs`:
1. recomputes the transaction hash from the signed envelope for Stellar testnet and compares it with the recorded hash;
2. checks each signature is a valid ed25519 signature by the account it claims;
3. checks the result code agrees with the recorded success or failure.

A changed byte in an envelope, a forged signature or a flipped result fails the check. This still works after a reset, because it needs only the file and the public keys inside it. CI runs it on every push.

To add newly cited transactions while they are still on testnet: `cd scripts/evidence && node archive.mjs` (it fetches only hashes not yet saved).
