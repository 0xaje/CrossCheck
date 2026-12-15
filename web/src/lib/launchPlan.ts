// What a visitor can choose in "Launch a protected pool", the suggested settings, the limits,
// and a live preview of the verdict each asset would get, before anything is signed.
// Which sources price which asset was read from testnet on 15 Dec 2026: Reflector and RedStone
// price BTC, USDC and XLM; Chainlink prices BTC and USDC (no XLM feed on testnet).
import { C } from "./config";
import { read } from "./chain";
import { evaluate, type Feed, type Preview, type Raw } from "./verdict";
import { xdr } from "@stellar/stellar-sdk";

export type SourceId = "reflector" | "redstone" | "chainlink";
export type AssetId = "tUSDC" | "tBTC" | "tXLM";

export const SOURCES: Record<SourceId, { name: string; contract: string; why: string }> = {
  reflector: { name: "Reflector", contract: C.reflector, why: "Publishes every 5 minutes, so 15 minutes allows two missed updates." },
  redstone: { name: "RedStone", contract: C.redstoneAdapter, why: "Testnet updates are infrequent; a day keeps it usable." },
  chainlink: { name: "Chainlink", contract: C.chainlinkAdapter, why: "Updates on its own heartbeat (up to a day for USDC)." },
};

export const CATALOG: { id: AssetId; token: string; symbol: string; what: string; sources: SourceId[] }[] = [
  { id: "tUSDC", token: C.tUSDC, symbol: "USDC", what: "Test dollar, priced as USDC", sources: ["reflector", "redstone", "chainlink"] },
  { id: "tBTC", token: C.tBTC, symbol: "BTC", what: "Test bitcoin, priced as BTC", sources: ["reflector", "redstone", "chainlink"] },
  { id: "tXLM", token: C.tXLM, symbol: "XLM", what: "Test lumens, priced as XLM (two sources on testnet)", sources: ["reflector", "redstone"] },
];

/** Limits. The contract allows more (heartbeat up to 48 h, band up to 50%); these keep a pool sensible. */
export const HEARTBEATS = [300, 900, 3_600, 21_600, 86_400]; // Blend refuses prices older than 24 h, so never more
export const BANDS = [50, 100, 200, 300, 500];
export const C_FACTORS = [50, 60, 70, 75, 80, 90];
export const DELAYS = [3_600, 21_600, 86_400, 259_200, 604_800];
export const SUGGESTED_HEARTBEAT: Record<SourceId, number> = { reflector: 900, redstone: 86_400, chainlink: 86_400 };

export type AssetPlan = { id: AssetId; on: boolean; sources: Record<string, { on: boolean; heartbeat: number }>; min: number; bps: number; cFactor: number };
export type Plan = { assets: AssetPlan[]; delay: number };

export function suggestedPlan(): Plan {
  return {
    delay: 86_400,
    assets: CATALOG.map((a) => ({
      id: a.id,
      on: a.id !== "tXLM",
      sources: Object.fromEntries(a.sources.map((s) => [s, { on: true, heartbeat: SUGGESTED_HEARTBEAT[s] }])),
      min: 2,
      bps: 200,
      cFactor: 75,
    })),
  };
}

/** The plan the first version of the wizard deployed (tUSDC and tBTC, our settings), for progress saved before choices existed. */
export const legacyPlan = (): Plan => suggestedPlan();

export const catalog = (id: AssetId) => CATALOG.find((c) => c.id === id)!;
export const chosenSources = (a: AssetPlan) => catalog(a.id).sources.filter((s) => a.sources[s]?.on);
export const chosenAssets = (p: Plan) => p.assets.filter((a) => a.on);

/** Why a plan can't be deployed as it stands; empty when it can. */
export function problems(p: Plan): string[] {
  const out: string[] = [];
  const on = chosenAssets(p);
  if (on.length === 0) out.push("Choose at least one asset.");
  for (const a of on) {
    const n = chosenSources(a).length;
    if (n < 2) out.push(`${a.id}: choose at least two sources. With one, there is nothing to cross-check.`);
    else if (a.min < 2 || a.min > n) out.push(`${a.id}: the minimum must be between 2 and ${n}.`);
  }
  return out;
}

export const feedOf = (a: AssetPlan): Feed => ({
  sources: chosenSources(a).map((s) => ({ heartbeat: BigInt(a.sources[s].heartbeat) })),
  min_sources: a.min,
  max_dev_bps: a.bps,
});

const other = (s: string) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), xdr.ScVal.scvSymbol(s)]);
const decimalsCache = new Map<string, number>();
async function sourceDecimals(contract: string) {
  if (!decimalsCache.has(contract)) decimalsCache.set(contract, Number(await read<number>(contract, "decimals")));
  return decimalsCache.get(contract)!;
}

/** Each chosen source's answer for this asset right now, read from the ledger (free, nothing is signed). */
export async function readSources(a: AssetPlan): Promise<{ id: SourceId; raw: Raw }[]> {
  const sym = catalog(a.id).symbol;
  return Promise.all(chosenSources(a).map(async (s) => {
    const contract = SOURCES[s].contract;
    try {
      const [d, p] = await Promise.all([sourceDecimals(contract), read<{ price: bigint; timestamp: bigint } | undefined>(contract, "lastprice", [other(sym)])]);
      return { id: s, raw: p ? { price: BigInt(p.price), timestamp: BigInt(p.timestamp), decimals: d } : undefined };
    } catch { return { id: s, raw: undefined }; }
  }));
}

export type AssetPreview = { at: number; sources: { id: SourceId; raw: Raw }[]; result: Preview };

/** The verdict this asset would get now under these settings, by the contract's rule (see verdict.ts). */
export async function previewAsset(a: AssetPlan): Promise<AssetPreview> {
  const sources = await readSources(a);
  const at = Math.floor(Date.now() / 1000);
  return { at, sources, result: evaluate(feedOf(a), sources.map((s) => s.raw), BigInt(at)) };
}

export const fmtSecs = (s: number) => (s % 86_400 === 0 ? `${s / 86_400} day${s === 86_400 ? "" : "s"}` : s % 3_600 === 0 ? `${s / 3_600} h` : `${s / 60} min`);
