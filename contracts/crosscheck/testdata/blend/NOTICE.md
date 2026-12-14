# Blend v2 contracts (test fixtures)

These are Blend's own release builds. They are used only in tests, to run a real Blend v2 pool on top of Crosscheck.

- **Source:** the `wasm/` folder of [`blend-contract-sdk` 2.25.0](https://crates.io/crates/blend-contract-sdk/2.25.0) ([repo](https://github.com/blend-capital/blend-contract-sdk))
- **License:** MIT, © 2025 Blend. See [`LICENSE`](LICENSE).
- **Setup code:** the test setup in `src/blend_fixture.rs` is adapted from that crate's `testutils.rs` (MIT).

The pool, backstop, pool_factory and emitter hashes are identical to Blend's own testnet deployment.

| File | SHA-256 |
|---|---|
| `pool.wasm` | `a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e` |
| `backstop.wasm` | `c1f4502a757e25c611f5a159bc1ab0eef64085adac6c68123dca66e87faffbc2` |
| `pool_factory.wasm` | `31328050548831f63d2b72e37bcfd0bb7371b7907135755dbe09ed434d755ca9` |
| `emitter.wasm` | `438a5528cff17ede6fe515f095c43c5f15727af17d006971485e52462e7e7b89` |
| `comet.wasm` | `5d721fa580714291f6846fc01738e86d70acb47e449ea75312e272a0f7436dd8` |

We redistribute these files unmodified, under the MIT license.
