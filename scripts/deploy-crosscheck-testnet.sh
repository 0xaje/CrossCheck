#!/usr/bin/env bash
# Step 2 of 2. Builds and deploys Crosscheck on Stellar testnet with three
# independent price sources per asset, then creates a Blend pool named
# "Crosschecked" that prices through it, supplies it and runs one borrow.
#
# Sources (all public testnet contracts, listed in Stellar's oracle docs):
#   Reflector CEX/DEX  CCYOZJ...RN63  SEP-40, 14 decimals, ~5 min updates
#   RedStone           per-asset feeds + multi-feed adapter, via our
#                      redstone-adapter (SEP-40 view, 8 decimals)
#   Chainlink          Data Feeds proxy CBUF6I...K6O4, via our
#                      chainlink-adapter (SEP-40 view, 8 decimals)
# Feed IDs: https://docs.chain.link/data-feeds/price-feeds/addresses?network=stellar
#
# Requires: step 1 (scripts/deploy-blend-testnet.sh) done, stellar CLI >= 30,
# Rust with the wasm32v1-none target. Testnet only; no real value.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib.sh
. "$OUT"
G=$(stellar keys address "$ADMIN")
REFLECTOR_CEX=CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63
CHAINLINK_PROXY=CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4
RS_BTC=CA4ANRUJLWRNEY6JT46LP2O7YM2R7HJWYWWIQUPW3WQEYXTV7GHIPC3L
RS_ETH=CBCT7A5D5SBYUNXYD223N7ODZGENYJPEK32XNVWM3DJ4YFIWQGZUHWIM
RS_MULTI=CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3
TIMELOCK=${TIMELOCK:-3600}

log "Build"
stellar contract build >/dev/null
W="${CARGO_TARGET_DIR:-target}/wasm32v1-none/release"

if [ -z "${REDSTONE_ADAPTER:-}" ]; then
  log "RedStone adapter"
  REDSTONE_ADAPTER=$(stellar contract deploy --wasm "$W/redstone_adapter.wasm" --source "$ADMIN" --network "$NET" --alias redstone-adapter -- \
    --feeds "{\"{\\\"Other\\\":\\\"BTC\\\"}\":{\"Single\":\"$RS_BTC\"},\"{\\\"Other\\\":\\\"ETH\\\"}\":{\"Single\":\"$RS_ETH\"},\"{\\\"Other\\\":\\\"USDC\\\"}\":{\"Multi\":[\"$RS_MULTI\",\"USDC\"]},\"{\\\"Other\\\":\\\"XLM\\\"}\":{\"Multi\":[\"$RS_MULTI\",\"XLM\"]}}" \
    --decimals 8)
  setenv REDSTONE_ADAPTER "$REDSTONE_ADAPTER"
fi

if [ -z "${CHAINLINK_ADAPTER:-}" ]; then
log "Chainlink adapter"
CHAINLINK_ADAPTER=$(stellar contract deploy --wasm "$W/chainlink_adapter.wasm" --source "$ADMIN" --network "$NET" --alias chainlink-adapter -- \
  --proxy "$CHAINLINK_PROXY" \
  --feeds '{"{\"Other\":\"BTC\"}":"01a0b4d920000332000000000000000000000000000000000000000000000000","{\"Other\":\"ETH\"}":"01d585327c000332000000000000000000000000000000000000000000000000","{\"Other\":\"USDC\"}":"01a80ff216000332000000000000000000000000000000000000000000000000"}' \
  --decimals 8)
setenv CHAINLINK_ADAPTER "$CHAINLINK_ADAPTER"; setenv CHAINLINK_PROXY "$CHAINLINK_PROXY"
fi

log "Crosscheck: 3 sources per asset, 2 must be fresh, 2% band, ${TIMELOCK}s timelock"
# Heartbeats match each source's observed update rhythm on testnet:
# Reflector ~5 min (limit 15 min); RedStone up to several hours and Chainlink
# (USDC every 24 h) both limited to 24 h, because a Blend pool refuses any
# price older than 24 h and Crosscheck reports the oldest timestamp it used
# (test_blend::blend_refuses_prices_older_than_24_hours). When Chainlink's
# USDC price passes 24 h just before its update, the other two still agree.
FEEDS=$(node -e '
const [refl,rs,cl,tbtc,tusdc]=process.argv.slice(1);
const srcs=s=>[{oracle:refl,asset:{Other:s},heartbeat:900},{oracle:rs,asset:{Other:s},heartbeat:86400},{oracle:cl,asset:{Other:s},heartbeat:86400}];
const f=(asset,s)=>({asset,config:{sources:srcs(s),min_sources:2,max_dev_bps:200,hold_secs:0}});
console.log(JSON.stringify([f({Other:"BTC"},"BTC"),f({Other:"ETH"},"ETH"),f({Stellar:tbtc},"BTC"),f({Stellar:tusdc},"USDC")]));
' "$REFLECTOR_CEX" "$REDSTONE_ADAPTER" "$CHAINLINK_ADAPTER" "$TBTC" "$TUSDC")
CROSSCHECK=$(stellar contract deploy --wasm "$W/crosscheck.wasm" --source "$ADMIN" --network "$NET" --alias crosscheck -- \
  --admin "$G" --base '{"Other":"USD"}' --decimals 7 --delay "$TIMELOCK" --feeds "$FEEDS")
setenv CROSSCHECK "$CROSSCHECK"; setenv REFLECTOR_CEX "$REFLECTOR_CEX"

log "Pool \"Crosschecked\" with Crosscheck as its oracle"
POOL=$(inv "$POOL_FACTORY" deploy --admin "$G" --name Crosschecked --salt "$(salt)" --oracle "$CROSSCHECK" \
  --backstop_take_rate 1000000 --max_positions 4 --min_collateral 0 | tr -d '"')
stellar contract alias add crosschecked-pool --id "$POOL" --network "$NET" --overwrite >/dev/null
RC='{"decimals":7,"c_factor":7500000,"l_factor":7500000,"util":7500000,"max_util":9500000,"r_base":100000,"r_one":500000,"r_two":5000000,"r_three":15000000,"reactivity":20,"index":0,"supply_cap":"1000000000000000","enabled":true}'
for a in "$TUSDC" "$TBTC"; do
  inv "$POOL" queue_set_reserve --asset "$a" --metadata "$RC" >/dev/null
  inv "$POOL" set_reserve --asset "$a" >/dev/null
done
log "Backstop LP tokens (test tokens joined into the Comet BLND:USDC pool)"
inv "$COMET" join_pool --pool_amount_out 500000000000 \
  --max_amounts_in '["10000000000000","250000000000"]' --user "$G" >/dev/null
inv "$BACKSTOP" deposit --from "$G" --pool_address "$POOL" --amount 500000000000 >/dev/null
inv "$POOL" set_status --pool_status 3 >/dev/null
echo "pool=$POOL status=$(inv "$POOL" update_status) (1 = active)"
setenv POOL "$POOL"

log "Lender supplies 100,000 tUSDC"
inv "$POOL" submit --from "$G" --spender "$G" --to "$G" \
  --requests "[{\"request_type\":0,\"address\":\"$TUSDC\",\"amount\":\"1000000000000\"}]" >/dev/null

log "Borrower: 1 tBTC collateral, borrow 10,000 tUSDC, priced through Crosscheck"
stellar keys address "$BORROWER" >/dev/null 2>&1 || stellar keys generate "$BORROWER" --network "$NET" --fund
B=$(stellar keys address "$BORROWER")
for code in tBTC tUSDC; do
  stellar tx new change-trust --source "$BORROWER" --line "$code:$G" --network "$NET" >/dev/null 2>&1 || true
done
inv "$TBTC" mint --to "$B" --amount 10000000 >/dev/null
stellar contract invoke --id "$POOL" --network "$NET" --source "$BORROWER" -- submit --from "$B" --spender "$B" --to "$B" \
  --requests "[{\"request_type\":2,\"address\":\"$TBTC\",\"amount\":\"10000000\"},{\"request_type\":4,\"address\":\"$TUSDC\",\"amount\":\"100000000000\"}]"
setenv BORROWER_ADDR "$B"

log "Done. Addresses written to $OUT"
