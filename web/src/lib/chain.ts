// Talks to Stellar testnet with the official JS SDK.
// Reads: free contract calls evaluated against the live ledger by Stellar RPC (nothing is signed or sent).
// Writes: transactions the visitor signs in their own wallet; results are read back from the ledger.
import {
  Account, Address, Asset, BASE_FEE, Operation, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import { AssetKey, NETWORK, READ_SOURCE, TEST_ISSUER } from "./config";

export const server = new rpc.Server(NETWORK.rpcUrl);

// ---------- encoding helpers ----------
export const addr = (a: string) => new Address(a).toScVal();
export const sym = (s: string) => xdr.ScVal.scvSymbol(s);
export const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
export const u32 = (n: number) => xdr.ScVal.scvU32(n);
export const assetArg = (a: AssetKey) =>
  xdr.ScVal.scvVec([sym(a.tag), a.tag === "Other" ? sym(a.values[0]) : addr(a.values[0])]);

/** Blend `Request {address, amount, request_type}` as a map with sorted keys. */
export const blendRequest = (asset: string, amount: bigint, type: number) =>
  xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: sym("address"), val: addr(asset) }),
    new xdr.ScMapEntry({ key: sym("amount"), val: i128(amount) }),
    new xdr.ScMapEntry({ key: sym("request_type"), val: u32(type) }),
  ]);
export const REQ = { supplyCollateral: 2, withdrawCollateral: 3, borrow: 4, repay: 5 };

// ---------- reads ----------
const invokeTx = (source: Account, contract: string, fn: string, args: xdr.ScVal[], fee = BASE_FEE) =>
  new TransactionBuilder(source, { fee, networkPassphrase: NETWORK.passphrase })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args }))
    .setTimeout(300)
    .build();

/** Reads a contract function's result from the current ledger. Free; nothing is sent. */
export async function read<T = unknown>(contract: string, fn: string, args: xdr.ScVal[] = []): Promise<T> {
  const sim = await server.simulateTransaction(invokeTx(new Account(READ_SOURCE, "0"), contract, fn, args));
  if (rpc.Api.isSimulationError(sim)) throw new Error(cleanError(sim.error));
  const rv = (sim as rpc.Api.SimulateTransactionSuccessResponse).result?.retval;
  return (rv ? scValToNative(rv) : undefined) as T;
}

export async function latestLedger() {
  return server.getLatestLedger();
}

export type Reading = { oracle: string; price: bigint; timestamp: bigint; status: number };
export type Check = { verdict: number; median: bigint; spread_bps: bigint; timestamp: bigint; readings: Reading[] };

export const checkFeed = (contract: string, asset: AssetKey) => read<Check>(contract, "check", [assetArg(asset)]);
export const lastprice = (contract: string, asset: AssetKey) =>
  read<{ price: bigint; timestamp: bigint } | undefined>(contract, "lastprice", [assetArg(asset)]);

export async function tokenBalance(token: string, who: string): Promise<bigint> {
  try { return await read<bigint>(token, "balance", [addr(who)]); } catch { return 0n; }
}

export type Positions = { collateral: Map<number, bigint> | Record<string, bigint>; liabilities: Map<number, bigint> | Record<string, bigint>; supply: unknown };
export async function poolPositions(pool: string, who: string) {
  return read<Positions>(pool, "get_positions", [addr(who)]);
}
export function sumMap(m: Positions["collateral"] | undefined): bigint {
  if (!m) return 0n;
  const vals = m instanceof Map ? [...m.values()] : Object.values(m);
  return vals.reduce((a, b) => a + BigInt(b as bigint), 0n);
}

export type Moved = { price: bigint; by: string; at: bigint; until: bigint } | undefined;
export const demoMoved = (asset: AssetKey) => read<Moved>(
  // demo-oracle stores the override under the pool's asset key
  "CBPFASCBF4VS4XF7YP5SWUREPNFJXNR5W6XNFYZ2JIONHIGICIX4AKZG", "moved", [assetArg(asset)],
);

// ---------- accounts ----------
export async function accountInfo(g: string) {
  const r = await fetch(`${NETWORK.horizonUrl}/accounts/${g}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Horizon ${r.status}`);
  return r.json() as Promise<{ sequence: string; balances: { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string }[] }>;
}
export const hasTrustline = (acc: Awaited<ReturnType<typeof accountInfo>>, code: string) =>
  !!acc?.balances.some((b) => b.asset_code === code && b.asset_issuer === TEST_ISSUER);

export async function friendbot(g: string) {
  const r = await fetch(`${NETWORK.friendbot}?addr=${encodeURIComponent(g)}`);
  if (!r.ok && r.status !== 400) throw new Error(`Friendbot answered ${r.status}`);
}

// ---------- writes ----------
export type Signer = (xdrStr: string) => Promise<string>;
export type Sent = { hash: string; status: "SUCCESS" | "FAILED"; ledger?: number; returnValue?: unknown };

async function submit(signedXdr: string): Promise<Sent> {
  const tx = TransactionBuilder.fromXDR(signedXdr, NETWORK.passphrase);
  const res = await server.sendTransaction(tx);
  if (res.status === "ERROR") {
    let code = "";
    try {
      const er: any = res.errorResult;
      const r = typeof er?.result === "function" ? er.result() : er?.result;
      code = String(r?.switch?.().name ?? r?.switch?.name ?? r?._switch?.name ?? JSON.stringify(r)).slice(0, 80);
    } catch { /* keep the generic message */ }
    throw new Error(`The network rejected the transaction before applying it${code ? ` (${code})` : ""}.`);
  }
  if (res.status === "TRY_AGAIN_LATER") throw new Error("The network is busy. Try again in a few seconds.");
  const hash = res.hash;
  for (let i = 0; i < 40; i++) {
    const got = await server.getTransaction(hash);
    if (got.status === "SUCCESS")
      return { hash, status: "SUCCESS", ledger: got.ledger, returnValue: got.returnValue ? scValToNative(got.returnValue) : undefined };
    if (got.status === "FAILED") return { hash, status: "FAILED", ledger: got.ledger };
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Sent ${hash.slice(0, 8)}…, but it was not confirmed in time. Check the explorer.`);
}

/** Normal contract call: Stellar RPC prepares it, the visitor's wallet signs, the network applies it. */
export async function invoke(user: string, sign: Signer, contract: string, fn: string, args: xdr.ScVal[]): Promise<Sent> {
  const acct = await server.getAccount(user);
  let tx;
  try { tx = await server.prepareTransaction(invokeTx(acct, contract, fn, args)); }
  catch (e) { throw new Error(cleanError(String((e as Error).message ?? e))); }
  return submit(await sign(tx.toXDR()));
}

/** Any single operation (for example deploying a contract): Stellar RPC prepares it, the visitor's wallet signs it. */
export async function sendOp(user: string, sign: Signer, op: xdr.Operation): Promise<Sent> {
  const acct = await server.getAccount(user);
  const raw = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: NETWORK.passphrase }).addOperation(op).setTimeout(300).build();
  let tx;
  try { tx = await server.prepareTransaction(raw); }
  catch (e) { throw new Error(cleanError(String((e as Error).message ?? e))); }
  return submit(await sign(tx.toXDR()));
}

export async function addTrustlines(user: string, sign: Signer, codes: string[]): Promise<Sent> {
  const acct = await server.getAccount(user);
  const b = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: NETWORK.passphrase });
  for (const c of codes) b.addOperation(Operation.changeTrust({ asset: new Asset(c, TEST_ISSUER) }));
  return submit(await sign(b.setTimeout(300).build().toXDR()));
}

/**
 * A call the network will refuse, prepared so it can still be sent and recorded.
 * Wallets simulate first and won't send a transaction that will fail, so we simulate the same call with
 * harmless arguments now (it succeeds), then build it with the real arguments, reusing that footprint.
 * `seqOffset` leaves room for transactions the visitor will send before this one.
 */
export async function prepareRefusable(user: string, contract: string, fn: string, harmless: xdr.ScVal[], real: xdr.ScVal[], seqOffset: number) {
  const acct = await server.getAccount(user);
  const current = BigInt(acct.sequenceNumber()); // read before building: build() advances the Account object
  const sim = await server.simulateTransaction(invokeTx(acct, contract, fn, harmless));
  if (!rpc.Api.isSimulationSuccess(sim)) throw new Error("Could not prepare: " + cleanError(String((sim as { error?: string }).error)));
  // XDR objects expose fields as accessor methods in some SDK builds and as properties in others.
  const g = (o: any, k: string) => (typeof o[k] === "function" ? o[k]() : o[k]);
  const auth = (sim.result?.auth ?? []).map((a: any) => {
    const fnObj = g(g(a, "rootInvocation"), "function");
    const cf = g(fnObj, "contractFn");
    if (typeof cf.args === "function") cf.args(real); else cf.args = real;
    return a;
  });
  const res = g(sim.transactionData.build(), "resources");
  const n = (k: string) => Number(g(res, k));
  const data = sim.transactionData
    .setResources(n("instructions") * 2, n("diskReadBytes") * 2 + 4000, n("writeBytes") * 2 + 4000)
    .setResourceFee(BigInt(sim.minResourceFee) * 3n + 1_000_000n)
    .build();
  const seq = current + BigInt(seqOffset);
  const tx = new TransactionBuilder(new Account(user, seq.toString()), {
    fee: String(Number(sim.minResourceFee) * 3 + 1_100_000),
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args: real, auth }))
    .setSorobanData(data)
    .setTimeout(900)
    .build();
  return { xdr: tx.toXDR(), sequence: (seq + 1n).toString() };
}

export async function sendPrepared(sign: Signer, unsignedXdr: string) {
  return submit(await sign(unsignedXdr));
}

/** Reads the recorded reason for a failed transaction from the ledger's diagnostic events. */
export async function failureReason(hash: string): Promise<string[]> {
  const r = await fetch(NETWORK.rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: { hash, xdrFormat: "json" } }),
  });
  const j = await r.json();
  const out: string[] = [];
  for (const e of (j.result?.diagnosticEventsJson ?? []) as any[]) {
    const ev = e.event ?? e;
    const topics = JSON.stringify(ev.body?.v0?.topics ?? "");
    const data = JSON.stringify(ev.body?.v0?.data ?? "");
    if (/"error"/.test(topics) && !/host_fn_failed/.test(topics)) {
      const m = data.match(/"string":"([^"]+)"/);
      const code = topics.match(/"contract":(\d+)/);
      if (m && /UnreachableCodeReached/.test(m[1])) out.push("the pool stopped the borrow (it could not value the collateral)");
      else if (code) out.push(`contract error #${code[1]} from ${String(ev.contract_id ?? "").slice(0, 6)}…`);
      else if (m && !/escalating error/.test(m[1])) out.push(m[1].slice(0, 160));
    }
    if (/fn_return.*lastprice/.test(topics) && ev.contract_id === "CC37XTG6FCT5TNPKZSEQVHCWMWDN46Q4XVS52EJAQ5SLKBOHAI556A4X" && data === '"void"')
      out.push("Crosscheck returned no price for tXLM");
  }
  return [...new Set(out)];
}

export function cleanError(msg: string): string {
  const m = msg.match(/Error\((Contract|WasmVm|Value|Auth|Budget|Storage), ?#?([A-Za-z0-9]+)\)/);
  if (msg.includes("UnreachableCodeReached")) return "The contract stopped the call (it could not complete safely).";
  if (m) return `Refused by the contract: Error(${m[1]}, #${m[2]})`;
  return msg.split("\n")[0].slice(0, 220);
}

export const fmtPrice = (p: bigint, dp = 2) => {
  const n = Number(p) / 1e7;
  return n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
};
export const fmtAmount = (p: bigint, dp = 2) => (Number(p) / 1e7).toLocaleString("en-US", { maximumFractionDigits: dp });
