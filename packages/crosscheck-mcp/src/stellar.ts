// Free reads of the live ledger. Every call is a simulation: nothing is signed or sent, and this package holds no keys.
import { Account, Address, Networks, Operation, TransactionBuilder, scValToNative, xdr } from "@stellar/stellar-sdk";

export type Net = "testnet" | "mainnet";

// RPC providers listed in Stellar's docs (developers.stellar.org/docs/data/apis/rpc/providers).
const NETS: Record<Net, { passphrase: string; rpc: string[] }> = {
  testnet: { passphrase: Networks.TESTNET, rpc: [process.env.CROSSCHECK_RPC_URL ?? "https://soroban-testnet.stellar.org"] },
  mainnet: { passphrase: Networks.PUBLIC, rpc: ["https://rpc.lightsail.network", "https://mainnet.sorobanrpc.com", "https://soroban-rpc.mainnet.stellar.gateway.fm"] },
};
// A simulated read needs a source address, not a funded account or a signature.
const READ_SOURCE = "GC5GYMBRBSFQD3E2JAAWZD4T4KHRTAY3RQDTAJEV2JDSXWLSHEHKQYUR";

export class ContractError extends Error {}

export async function read<T = unknown>(net: Net, contract: string, fn: string, args: xdr.ScVal[] = []): Promise<T> {
  const n = NETS[net];
  const tx = new TransactionBuilder(new Account(READ_SOURCE, "0"), { fee: "100", networkPassphrase: n.passphrase })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args }))
    .setTimeout(60)
    .build();
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    const url = n.rpc[attempt % n.rpc.length];
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "simulateTransaction", params: { transaction: tx.toXDR() } }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`RPC ${res.status}`);
      const j = (await res.json()) as any;
      if (j.error) throw new Error(j.error.message ?? "RPC error");
      if (j.result?.error) throw new ContractError(String(j.result.error).split("\n")[0]);
      const b64 = j.result?.results?.[0]?.xdr;
      return (b64 ? scValToNative(xdr.ScVal.fromXDR(b64, "base64")) : undefined) as T;
    } catch (e) {
      if (e instanceof ContractError) throw e;
      last = e;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  throw last;
}

export const tryRead = async <T,>(net: Net, c: string, fn: string, args: xdr.ScVal[] = []) => {
  try { return await read<T>(net, c, fn, args); } catch { return undefined; }
};

export async function latestLedger(net: Net): Promise<{ sequence: number }> {
  const res = await fetch(NETS[net].rpc[0], {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestLedger" }), signal: AbortSignal.timeout(20_000),
  });
  return ((await res.json()) as any).result;
}

const sym = (s: string) => xdr.ScVal.scvSymbol(s);
export const addr = (a: string) => new Address(a).toScVal();

/** A SEP-40 asset key: a contract address (C…) becomes Stellar(address); anything else is a symbol, Other(symbol). */
export function assetKey(asset: string): xdr.ScVal {
  return isContract(asset) ? xdr.ScVal.scvVec([sym("Stellar"), addr(asset)]) : xdr.ScVal.scvVec([sym("Other"), sym(asset.toUpperCase())]);
}
export const isContract = (s: string) => /^C[A-Z2-7]{55}$/.test(s);

/** scValToNative gives a SEP-40 Asset as ["Stellar", "C…"] or ["Other", "BTC"]. */
export const assetName = (a: unknown) => (Array.isArray(a) ? String(a[1]) : String(a));

/** The code hash (hex) a contract runs, read from the ledger; null if it can't be read. */
export async function wasmHash(net: Net, contract: string): Promise<string | null> {
  const key = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: new Address(contract).toScAddress(),
    key: xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: xdr.ContractDataDurability.persistent,
  }));
  try {
    const res = await fetch(NETS[net].rpc[0], {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLedgerEntries", params: { keys: [key.toXDR("base64")] } }),
      signal: AbortSignal.timeout(20_000),
    });
    const b64 = ((await res.json()) as any).result?.entries?.[0]?.xdr;
    if (!b64) return null;
    const wire = xdr.LedgerEntryData.fromXDR(b64, "base64").toXdrObject();
    if (wire.type !== 6) return null;
    const exec = (wire.contractData.val as { instance?: { executable: { type: number; wasmHash?: Uint8Array } } }).instance?.executable;
    return exec?.type === 0 && exec.wasmHash ? Buffer.from(exec.wasmHash).toString("hex") : null;
  } catch { return null; }
}
