# Shared helpers for the testnet scripts. Source, don't run.
NET=${NET:-testnet}
ADMIN=${ADMIN:-crosscheck-admin}          # signing identity name (stellar keys)
BORROWER=${BORROWER:-crosscheck-borrower} # signing identity name (stellar keys)
OUT=${OUT:-deployments/testnet.env}

inv() { local id=$1; shift; stellar contract invoke --id "$id" --network "$NET" --source "$ADMIN" -- "$@"; }
salt() { node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))'; }
log() { echo; echo "== $*"; }

# setenv KEY VALUE: replace KEY in $OUT, or append it.
setenv() {
  mkdir -p "$(dirname "$OUT")"; touch "$OUT"
  if grep -q "^$1=" "$OUT"; then sed -i "s|^$1=.*|$1=$2|" "$OUT"; else echo "$1=$2" >> "$OUT"; fi
}
