// Verified source: is the code running on the ledger exactly the code built from this repository?
//
// The chain of proof:
//   1. CI ("Rebuild matches testnet") builds the contracts from source with the pinned toolchain and the official
//      Stellar CLI, and checks each file's sha256 against deployments/wasm-hashes.txt.
//   2. This file reads a contract's code hash from the ledger, live, and compares it with that list.
// If both hold, the contract on-chain is the source in the repository, byte for byte.
import { Address, xdr } from "@stellar/stellar-sdk";
import facts from "../generated/facts.json";

export const BUILT: Record<string, string> = facts.wasmHashes;
export const CI_RUNS = "https://github.com/0xaje/CrossCheck/actions/workflows/ci.yml";

/** Which reproducible build a code hash is, if any. */
export const buildOf = (hash: string | null) => (hash ? Object.entries(BUILT).find(([, h]) => h === hash)?.[0] ?? null : null);

/** The code hash (hex) a contract runs, read from the ledger; null if it can't be read (or isn't WASM). */
export async function onchainWasmHash(rpcUrl: string, contract: string): Promise<string | null> {
  const key = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: new Address(contract).toScAddress(),
    key: xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: xdr.ContractDataDurability.persistent,
  }));
  try {
    const res = await fetch(rpcUrl, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLedgerEntries", params: { keys: [key.toXDR("base64")] } }),
    });
    const j = await res.json();
    const b64 = j.result?.entries?.[0]?.xdr;
    if (!b64) return null;
    // The ledger entry in its plain form: contract data (type 6) whose value is the contract instance.
    const wire = xdr.LedgerEntryData.fromXDR(b64, "base64").toXdrObject();
    if (wire.type !== 6) return null;
    const val = wire.contractData.val as { instance?: { executable: { type: number; wasmHash?: Uint8Array } } };
    const exec = val.instance?.executable;
    return exec?.type === 0 && exec.wasmHash ? [...exec.wasmHash].map((b) => b.toString(16).padStart(2, "0")).join("") : null;
  } catch { return null; }
}
