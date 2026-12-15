#!/usr/bin/env bash
# Records the attack against the v3 demo on testnet, from a fresh wallet,
# step by step as on the website. Every tx hash is printed as "tx <label> <hash>".
# The refused borrow is sent anyway (build-swap.mjs) so the ledger records it.
set -euo pipefail
cd "$(dirname "$0")/../.."
. scripts/lib.sh
. "$OUT"
V=${VISITOR:-crosscheck-attacker-v3}
stellar keys address "$V" >/dev/null 2>&1 || stellar keys generate "$V" --network "$NET" --fund
A=$(stellar keys address "$V")
ISSUER=$ADMIN_ADDR
hash() { grep -oE 'tx/[0-9a-f]{64}' | tail -1 | cut -c4-; }
call() { local label=$1; shift; local o; o=$(stellar contract invoke --network "$NET" --source "$V" --send yes "$@" 2>&1) || { echo "$o" >&2; exit 1; }
  echo "tx $label $(echo "$o" | hash)"; echo "$o" | tail -1 >&2; }
U=10000000
col() { echo "[{\"request_type\":2,\"address\":\"$TXLM\",\"amount\":\"$((500*U))\"}]"; }
bor() { echo "[{\"request_type\":4,\"address\":\"$TUSDC\",\"amount\":\"$(($1*U))\"}]"; }

echo "visitor $A"
if [ -z "${FROM_MOVE:-}" ]; then
for c in tXLM tUSDC; do
  o=$(stellar tx new change-trust --source "$V" --line "$c:$ISSUER" --network "$NET" 2>&1); echo "tx trust-$c $(echo "$o" | hash)"
done
call claim --id "$FAUCET" -- claim --to "$A"
call collateral-single --id "$DEMO_POOL_SINGLE" -- submit --from "$A" --spender "$A" --to "$A" --requests "$(col)"
call collateral-crosschecked --id "$DEMO_POOL_CROSSCHECKED" -- submit --from "$A" --spender "$A" --to "$A" --requests "$(col)"
fi

P=$(stellar contract invoke --id "$DEMO_ORACLE" --network "$NET" --source "$V" --send no -- lastprice --asset "{\"Stellar\":\"$TXLM\"}" | python -c "import json,sys;print(json.load(sys.stdin)['price'])")
call move --id "$DEMO_ORACLE" -- move_price --by "$A" --asset "{\"Stellar\":\"$TXLM\"}" --price "$((P*100))"
call verdict --id "$DEMO_CROSSCHECK" -- refresh --asset "{\"Stellar\":\"$TXLM\"}"

# The 3,000 borrow from the Crosschecked pool: simulated with 1 tUSDC (passes),
# sent with 3,000 (fails on-chain: the honest price can't support it).
arg() { echo "[{\"addr\":\"$A\"},{\"addr\":\"$A\"},{\"addr\":\"$A\"},{\"vec\":[{\"map\":[[{\"sym\":\"address\"},{\"addr\":\"$TUSDC\"}],[{\"sym\":\"amount\"},{\"i128\":\"$(($1*U))\"}],[{\"sym\":\"request_type\"},{\"u32\":4}]]}]}]"; }
X=$(node scripts/evidence/build-swap.mjs "$A" "$DEMO_POOL_CROSSCHECKED" submit "$(arg 1)" "$(arg 3000)")
S=$(stellar tx sign --sign-with-key "$V" --network "$NET" "$X")
o=$(stellar tx send --network "$NET" "$S" 2>&1 || true); echo "tx refused-borrow $(echo "$o" | grep -oE '[0-9a-f]{64}' | head -1)"; echo "$o" | head -3 >&2

call honest-borrow-during-attack --id "$DEMO_POOL_CROSSCHECKED" -- submit --from "$A" --spender "$A" --to "$A" --requests "$(bor 20)"
call single-lends --id "$DEMO_POOL_SINGLE" -- submit --from "$A" --spender "$A" --to "$A" --requests "$(bor 3000)"
call reset --id "$DEMO_ORACLE" -- reset --asset "{\"Stellar\":\"$TXLM\"}"
