#!/usr/bin/env bash
# Step 1 of 2. Deploys a self-contained Blend v2 instance on Stellar testnet:
# test tokens, the Comet backstop token, emitter, backstop and pool factory.
# Run once; every Crosscheck pool shares it. Step 2 is
# scripts/deploy-crosscheck-testnet.sh.
#
# Uses Blend's release WASMs, unmodified, from
# contracts/crosscheck/testdata/blend (see NOTICE.md there for source,
# license and hashes). Testnet only; no real value.
#
# Requires: stellar CLI >= 30 and a funded testnet identity (default
# crosscheck-admin).
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib.sh
WASM=contracts/crosscheck/testdata/blend
G=$(stellar keys address "$ADMIN")

log "Test tokens issued by $G"
for code in tBLND tUSDC tBTC; do
  stellar contract asset deploy --asset "$code:$G" --source "$ADMIN" --network "$NET" --alias "$code" >/dev/null 2>&1 || true
done
BLND=$(stellar contract id asset --asset "tBLND:$G" --network "$NET")
USDC=$(stellar contract id asset --asset "tUSDC:$G" --network "$NET")
BTC=$(stellar contract id asset --asset "tBTC:$G" --network "$NET")
setenv TBLND "$BLND"; setenv TUSDC "$USDC"; setenv TBTC "$BTC"

log "Upload the Blend pool WASM"
POOL_HASH=$(stellar contract upload --wasm "$WASM/pool.wasm" --source "$ADMIN" --network "$NET")
setenv POOL_HASH "$POOL_HASH"

log "Comet BLND:USDC 80:20 backstop token"
COMET=$(stellar contract deploy --wasm "$WASM/comet.wasm" --source "$ADMIN" --network "$NET" --alias crosscheck-comet)
inv "$COMET" init --controller "$G" --tokens "[\"$BLND\",\"$USDC\"]" \
  --weights '["8000000","2000000"]' --balances '["10000000000","250000000"]' --swap_fee 30000 >/dev/null
inv "$COMET" join_pool --pool_amount_out 1999000000000 \
  --max_amounts_in '["20000000000000","500000000000"]' --user "$G" >/dev/null
setenv COMET "$COMET"

log "Emitter, backstop, pool factory"
S_BACKSTOP=$(salt); S_FACTORY=$(salt)
BACKSTOP=$(stellar contract id wasm --salt "$S_BACKSTOP" --source-account "$ADMIN" --network "$NET")
FACTORY=$(stellar contract id wasm --salt "$S_FACTORY" --source-account "$ADMIN" --network "$NET")
EMITTER=$(stellar contract deploy --wasm "$WASM/emitter.wasm" --source "$ADMIN" --network "$NET" --alias crosscheck-emitter)
inv "$EMITTER" initialize --blnd_token "$BLND" --backstop "$BACKSTOP" --backstop_token "$COMET" >/dev/null
stellar contract deploy --wasm "$WASM/backstop.wasm" --salt "$S_BACKSTOP" --source "$ADMIN" --network "$NET" --alias crosscheck-backstop -- \
  --backstop_token "$COMET" --emitter "$EMITTER" --blnd_token "$BLND" --usdc_token "$USDC" \
  --pool_factory "$FACTORY" --drop_list '[]' >/dev/null
stellar contract deploy --wasm "$WASM/pool_factory.wasm" --salt "$S_FACTORY" --source "$ADMIN" --network "$NET" --alias crosscheck-pool-factory -- \
  --pool_init_meta "{\"backstop\":\"$BACKSTOP\",\"blnd_id\":\"$BLND\",\"pool_hash\":\"$POOL_HASH\"}" >/dev/null
setenv EMITTER "$EMITTER"; setenv BACKSTOP "$BACKSTOP"; setenv POOL_FACTORY "$FACTORY"; setenv ADMIN_ADDR "$G"

log "Done. Addresses written to $OUT. Next: scripts/deploy-crosscheck-testnet.sh"
