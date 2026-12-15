#!/usr/bin/env bash
# Step 3 (optional). DEMO ONLY: deploys the "Try the attack" setup on
# Stellar testnet, separate from the real Crosscheck and pool:
#   tXLM              test token, priced at the real XLM price
#   demo-oracle       passes Reflector through; any visitor can sign a price
#                     move that lasts 5 minutes
#   demo Crosscheck   tXLM: demo-oracle, Reflector, RedStone; tUSDC:
#                     Reflector, RedStone, Chainlink. When the demo feed is
#                     moved, the two honest sources outvote it.
#   two Blend pools   "Single source (demo)" trusts demo-oracle alone;
#                     "Crosschecked (demo)" uses the demo Crosscheck
#   faucet            1,000 tXLM + 100 tUSDC per wallet per day; no admin
#
# Requires steps 1 and 2. Every tx hash is printed as "tx <label> <hash>".
# Pieces already listed in $OUT are kept; to redeploy one, clear its line.
# Testnet only; no real value.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib.sh
. "$OUT"
G=$(stellar keys address "$ADMIN")

# run <label> <command...>: run a command, print its tx hash, return its last line
run() { local label=$1; shift; local o; o=$("$@" 2>&1) || { echo "$o" >&2; exit 1; }
  local h; h=$(echo "$o" | grep -oE 'tx/[0-9a-f]{64}' | tail -1 | cut -c4-); [ -n "$h" ] && echo "tx $label $h" >&2
  echo "$o" | tail -1; }

log "Build"
stellar contract build >/dev/null
W="${CARGO_TARGET_DIR:-target}/wasm32v1-none/release"

log "tXLM test token"
stellar contract asset deploy --asset "tXLM:$G" --source "$ADMIN" --network "$NET" --alias tXLM 2>&1 | grep -oE "tx/[0-9a-f]{64}" | sed "s|tx/|tx asset-deploy-tXLM |" >&2 || true  # already deployed is fine
TXLM=$(stellar contract id asset --asset "tXLM:$G" --network "$NET")
setenv TXLM "$TXLM"

if [ -z "${DEMO_ORACLE:-}" ]; then
log "Demo price feed (5-minute moves over Reflector)"
DEMO_ORACLE=$(run "demo-oracle-deploy" stellar contract deploy --wasm "$W/demo_oracle.wasm" --source "$ADMIN" --network "$NET" --alias demo-oracle -- \
  --reference "$REFLECTOR_CEX" \
  --assets "{\"{\\\"Stellar\\\":\\\"$TXLM\\\"}\":{\"Other\":\"XLM\"},\"{\\\"Stellar\\\":\\\"$TUSDC\\\"}\":{\"Other\":\"USDC\"}}" \
  --window 300)
setenv DEMO_ORACLE "$DEMO_ORACLE"
fi

log "Demo Crosscheck"
FEEDS=$(node -e '
const [demo,refl,rs,cl,txlm,tusdc]=process.argv.slice(1);
const cfg=s=>({sources:s,min_sources:2,max_dev_bps:200,hold_secs:0});
console.log(JSON.stringify([
 {asset:{Stellar:txlm},config:cfg([{oracle:demo,asset:{Stellar:txlm},heartbeat:900},{oracle:refl,asset:{Other:"XLM"},heartbeat:900},{oracle:rs,asset:{Other:"XLM"},heartbeat:86400}])},
 {asset:{Stellar:tusdc},config:cfg([{oracle:refl,asset:{Other:"USDC"},heartbeat:900},{oracle:rs,asset:{Other:"USDC"},heartbeat:86400},{oracle:cl,asset:{Other:"USDC"},heartbeat:86400}])}
]));' "$DEMO_ORACLE" "$REFLECTOR_CEX" "$REDSTONE_ADAPTER" "$CHAINLINK_ADAPTER" "$TXLM" "$TUSDC")
DEMO_CROSSCHECK=$(run "demo-crosscheck-deploy" stellar contract deploy --wasm "$W/crosscheck.wasm" --source "$ADMIN" --network "$NET" --alias demo-crosscheck -- \
  --admin "$G" --base '{"Other":"USD"}' --decimals 7 --delay 3600 --feeds "$FEEDS")
setenv DEMO_CROSSCHECK "$DEMO_CROSSCHECK"

log "More backstop LP tokens for two pools (test tokens, joined into the Comet pool)"
run "comet-join" stellar contract invoke --id "$COMET" --network "$NET" --source "$ADMIN" -- join_pool --pool_amount_out 500000000000 \
  --max_amounts_in '["10000000000000","250000000000"]' --user "$G" >/dev/null

RC='{"decimals":7,"c_factor":7500000,"l_factor":7500000,"util":7500000,"max_util":9500000,"r_base":100000,"r_one":500000,"r_two":5000000,"r_three":15000000,"reactivity":20,"index":0,"supply_cap":"1000000000000000","enabled":true}'
make_pool() { # <name> <oracle> <alias> <env key>
  local name=$1 oracle=$2 alias=$3 key=$4 p
  p=$(run "$alias-deploy" stellar contract invoke --id "$POOL_FACTORY" --network "$NET" --source "$ADMIN" -- deploy --admin "$G" --name "$name" --salt "$(salt)" \
    --oracle "$oracle" --backstop_take_rate 1000000 --max_positions 4 --min_collateral 0 | tr -d '"')
  stellar contract alias add "$alias" --id "$p" --network "$NET" --overwrite >/dev/null
  for a in "$TUSDC" "$TXLM"; do
    run "$alias-queue-reserve" stellar contract invoke --id "$p" --network "$NET" --source "$ADMIN" -- queue_set_reserve --asset "$a" --metadata "$RC" >/dev/null
    run "$alias-set-reserve" stellar contract invoke --id "$p" --network "$NET" --source "$ADMIN" -- set_reserve --asset "$a" >/dev/null
  done
  run "$alias-backstop" stellar contract invoke --id "$BACKSTOP" --network "$NET" --source "$ADMIN" -- deposit --from "$G" --pool_address "$p" --amount 500000000000 >/dev/null
  run "$alias-set-status" stellar contract invoke --id "$p" --network "$NET" --source "$ADMIN" -- set_status --pool_status 3 >/dev/null
  echo "$name status $(run "$alias-update-status" stellar contract invoke --id "$p" --network "$NET" --source "$ADMIN" -- update_status) (1 = active)" >&2
  run "$alias-supply" stellar contract invoke --id "$p" --network "$NET" --source "$ADMIN" -- submit --from "$G" --spender "$G" --to "$G" \
    --requests "[{\"request_type\":0,\"address\":\"$TUSDC\",\"amount\":\"10000000000000\"}]" >/dev/null
  setenv "$key" "$p"
}
if [ -z "${DEMO_POOL_SINGLE:-}" ]; then
log "Pool \"Single source (demo)\""
make_pool "Single source (demo)" "$DEMO_ORACLE" demo-pool-single DEMO_POOL_SINGLE
fi
log "Pool \"Crosschecked (demo)\""
make_pool "Crosschecked (demo)" "$DEMO_CROSSCHECK" demo-pool-crosschecked DEMO_POOL_CROSSCHECKED

if [ -z "${FAUCET:-}" ]; then
log "Faucet: 1,000 tXLM + 100 tUSDC per wallet per day"
FAUCET=$(run "faucet-deploy" stellar contract deploy --wasm "$W/faucet.wasm" --source "$ADMIN" --network "$NET" --alias faucet -- \
  --drips "[{\"token\":\"$TXLM\",\"amount\":\"10000000000\"},{\"token\":\"$TUSDC\",\"amount\":\"1000000000\"}]" --cooldown 86400)
run "faucet-fund-tXLM" stellar contract invoke --id "$TXLM" --network "$NET" --source "$ADMIN" -- mint --to "$FAUCET" --amount 10000000000000 >/dev/null
run "faucet-fund-tUSDC" stellar contract invoke --id "$TUSDC" --network "$NET" --source "$ADMIN" -- mint --to "$FAUCET" --amount 1000000000000 >/dev/null
setenv FAUCET "$FAUCET"
fi

log "Done. Addresses written to $OUT"
