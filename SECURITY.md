# Security

**Crosscheck is not audited and runs on Stellar testnet only.** Do not use it to price real funds. Mainnet is on the roadmap, after an audit.

## Reporting a problem

Please report a vulnerability privately with GitHub's **"Report a vulnerability"** button on this repository's *Security* tab (a private security advisory). Don't open a public issue for it.

## What Crosscheck defends against

| Threat | Defence | Evidence |
|---|---|---|
| One source manipulated (a thin market pushed 100×, as on 22 Feb 2026) | The sources that agree outvote it; the pool keeps the honest price | `test::three_sources_outvote_one_bad_source`, `test_blend::three_sources_keep_the_pool_running_and_still_stop_the_attack`, testnet tx `30520afd…` (EVIDENCE) |
| One source manipulated when there are only two, or no majority | No price: a Blend pool can't value the asset and won't lend | `test::rejects_when_one_source_is_manipulated_100x`, `test::one_against_one_is_refused`, testnet tx `e09db9df…` |
| A source stops updating | Per-source heartbeat: a stale price doesn't count | `test::heartbeat_is_per_source`, `test::too_few_fresh_sources_returns_none` |
| A source returns garbage (zero, negative, future timestamp, huge, wrong decimals) or fails | Marked `Invalid` or `Missing`; never a crash | `test::future_and_non_positive_prices_are_invalid`, `test::a_failing_source_counts_as_missing_not_a_crash`, `test_props::arbitrary_source_data_never_crashes`, fuzz target `verdict` |
| Arithmetic overflow or division by zero | Checked maths; prices that round to zero are invalid; release builds keep overflow checks on | `test::extreme_prices_do_not_overflow`, `test::normalize_handles_overflow`, `test::a_price_that_rounds_to_zero_is_invalid_not_a_division_by_zero` |
| A price too old for Blend | Every heartbeat is at most 24 h, Blend's own limit | `test_blend::blend_refuses_prices_older_than_24_hours` |
| Admin swaps in a bad source quietly | Every feed change waits in a public timelock (1 h on testnet); anyone sees it queued and anyone can apply it once unlocked | `test::feed_changes_wait_for_the_timelock`, testnet txs `39a17a8f…`, `c8b8d6d2…` (StillLocked), `d4d13a83…` |
| Admin key taken over by mistake | The admin role moves only when the new admin signs `accept_admin` | `test::admin_moves_in_two_steps`, `test::accept_needs_the_proposed_admins_signature` |
| Crosscheck reading itself | Refused at configuration | `test::invalid_configs_are_refused` |

## Admin powers, in full

The admin can only:
1. queue a new, replacement or removed feed (it takes effect after the timelock, and only when someone calls `apply`);
2. cancel a queued change;
3. propose a new admin (who must accept).

The admin **cannot** set a price, skip the timelock, change the timelock length, change the decimals or base, or upgrade the contract. There is no upgrade function: the code is fixed once deployed.

## Off-chain tools

- **Website:** holds no keys. Every transaction is built in the page and signed in the visitor's own wallet, which shows it first. Reads are simulations. Responses carry `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and a referrer policy.
- **MCP server** (`packages/crosscheck-mcp`): holds no keys and has no tool that signs or sends; every tool is a simulated read, marked read-only. Inputs are validated before any call.
- **Repository:** CI scans every commit for secrets (gitleaks, with a rule for Stellar secret seeds).

## Known limits (stated openly)

- **A majority that is wrong the same way wins.** If two of three sources report the same bad price, Crosscheck agrees with them. Independent sources make this much harder, not impossible.
- **No price means no lending, and no liquidations, for that asset.** This happens only when no majority agrees. The opt-in fallback (`hold_secs`, up to 1 hour) can keep serving the last agreed price; it is off on our testnet feeds.
- **The band is measured from the price (the median).** With two sources, 2% from their midpoint allows up to about 4% between them.
- **Sources must quote the same base.** Crosscheck doesn't convert currencies; the admin's configuration is trusted for that.
- **SEP-40 subset.** `resolution`, `price` (historical) and `prices` aren't implemented; lending pools don't use them.
- **Demo contracts** (`demo-oracle`, `faucet`, the demo Crosscheck and demo pools) are deliberately weak so anyone can replay the attack. They report `demo_only() = true` and are never used by the real pool.
