// Check a pool: read-only inspection of any Blend v2 pool on mainnet or testnet.
// Every number comes from a free read of the live ledger (Stellar RPC) or the live DEX order books (Horizon).
// Nothing is signed or sent.
import { Account, Address, Networks, Operation, TransactionBuilder, scValToNative, xdr } from "@stellar/stellar-sdk";
import { C } from "./config";
import { buildOf, onchainWasmHash } from "./verifiedSource";

export type Net = "mainnet" | "testnet";
const NETS: Record<Net, { passphrase: string; rpc: string[]; horizon: string | null; readSource: string }> = {
  // RPC providers listed on Stellar's docs (developers.stellar.org/docs/data/apis/rpc/providers).
  mainnet: {
    passphrase: Networks.PUBLIC,
    rpc: ["https://rpc.lightsail.network", "https://mainnet.sorobanrpc.com", "https://soroban-rpc.mainnet.stellar.gateway.fm"],
    horizon: "https://horizon.stellar.org",
    // A read is only simulated, so the source account need not exist on this network.
    readSource: "GC5GYMBRBSFQD3E2JAAWZD4T4KHRTAY3RQDTAJEV2JDSXWLSHEHKQYUR",
  },
  testnet: { passphrase: Networks.TESTNET, rpc: ["https://soroban-testnet.stellar.org"], horizon: null, readSource: "GC5GYMBRBSFQD3E2JAAWZD4T4KHRTAY3RQDTAJEV2JDSXWLSHEHKQYUR" },
};

export async function readOn<T = any>(net: Net, contract: string, fn: string, args: xdr.ScVal[] = []): Promise<T> {
  const n = NETS[net];
  const tx = new TransactionBuilder(new Account(n.readSource, "0"), { fee: "100", networkPassphrase: n.passphrase })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args })).setTimeout(60).build();
  // Public RPCs throttle bursts: at most 4 reads in flight, spread across providers, retried with a pause.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 6; attempt++) {
    const u = n.rpc[(rr++ + attempt) % n.rpc.length];
    await slot();
    try {
      // Plain JSON-RPC without browser credentials: mainnet providers allow any origin only for such requests.
      const res = await fetch(u, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "simulateTransaction", params: { transaction: tx.toXDR() } }),
      });
      if (!res.ok) throw new Error(`RPC ${res.status}`);
      const j = await res.json();
      if (j.error) throw new Error(j.error.message ?? "RPC error");
      if (j.result?.error) throw new ContractErr(String(j.result.error).split("\n")[0]);
      const b64 = j.result?.results?.[0]?.xdr;
      return (b64 ? scValToNative(xdr.ScVal.fromXDR(b64, "base64")) : undefined) as T;
    } catch (e) { if (e instanceof ContractErr) throw e; lastErr = e; await new Promise((r) => setTimeout(r, 400 * (attempt + 1))); }
    finally { release(); }
  }
  throw lastErr;
}
let rr = 0, inFlight = 0;
const waiting: (() => void)[] = [];
const slot = () => (inFlight < 4 ? (inFlight++, Promise.resolve()) : new Promise<void>((r) => waiting.push(() => { inFlight++; r(); })));
const release = () => { inFlight--; waiting.shift()?.(); };
class ContractErr extends Error {}
const tryRead = async <T,>(net: Net, c: string, fn: string, args: xdr.ScVal[] = []) => { try { return await readOn<T>(net, c, fn, args); } catch { return undefined; } };

const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const ad = (a: string) => new Address(a).toScVal();
const stellarKey = (a: string) => xdr.ScVal.scvVec([sym("Stellar"), ad(a)]);
const otherKey = (s: string) => xdr.ScVal.scvVec([sym("Other"), sym(s)]);

// Known price sources. Mainnet IDs from Stellar's oracle-providers page; testnet IDs are ours (deployments/testnet.env).
export const KNOWN: Record<string, { name: string; maxAge: number; key: "address" | "symbol" }> = {
  CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M: { name: "Reflector · Stellar DEX", maxAge: 900, key: "address" },
  CAFJZQWSED6YAWZU3GWRTOCNPPCGBN32L7QV43XX5LZLFTK6JLN34DLN: { name: "Reflector · CEXs & DEXs", maxAge: 900, key: "symbol" },
  CBMGLKUQZVSAIL5CPDDAWSUY7MAKXISHMOZEVLMBUWBMFGHRJSR4WYRF: { name: "RedStone", maxAge: 86400, key: "address" },
  [C.reflector]: { name: "Reflector · CEXs & DEXs", maxAge: 900, key: "symbol" },
  [C.redstoneAdapter]: { name: "RedStone (adapter)", maxAge: 86400, key: "symbol" },
  [C.chainlinkAdapter]: { name: "Chainlink (adapter)", maxAge: 86400, key: "symbol" },
  [C.demoOracle]: { name: "Demo feed (movable)", maxAge: 900, key: "address" },
  [C.crosscheck]: { name: "Crosscheck", maxAge: 900, key: "address" },
  [C.demoCrosscheck]: { name: "Crosscheck (demo)", maxAge: 900, key: "address" },
};
// Independent sources we ask for a second opinion on mainnet.
const MAINNET_OPINIONS = [
  "CAFJZQWSED6YAWZU3GWRTOCNPPCGBN32L7QV43XX5LZLFTK6JLN34DLN",
  "CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M",
  "CBMGLKUQZVSAIL5CPDDAWSUY7MAKXISHMOZEVLMBUWBMFGHRJSR4WYRF",
];

export const PRESETS: { net: Net; id: string; name: string; note: string }[] = [
  { net: "mainnet", id: "CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS", name: "YieldBlox (Blend v2)", note: "Blend's official mainnet list" },
  { net: "mainnet", id: "CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD", name: "Fixed (Blend v2)", note: "Blend's official mainnet list" },
  { net: "testnet", id: C.pool, name: "Crosschecked (ours)", note: "priced by Crosscheck" },
  { net: "testnet", id: C.demoPoolSingle, name: "Single source (demo)", note: "Try the attack" },
  { net: "testnet", id: C.demoPoolCrosschecked, name: "Crosschecked (demo)", note: "Try the attack" },
];

export const STATUS: Record<number, [string, "ok" | "warn" | "no"]> = {
  0: ["Active (admin)", "ok"], 1: ["Active", "ok"], 2: ["On ice (admin): no new borrowing", "warn"], 3: ["On ice: no new borrowing", "warn"],
  4: ["Frozen (admin)", "no"], 5: ["Frozen", "no"], 6: ["Being set up", "warn"],
};

export type Quote = { source: string; name: string; usd: number | null; ts: number; fresh: boolean; mine: boolean };
export type AssetRow = {
  address: string; symbol: string; classic: string | null; decimals: number;
  cFactor: number; supplied: number; borrowed: number; bRate: number;
  poolPrice: number | null; poolPriceTs: number; sources: string[]; crosschecked: boolean;
  quotes: Quote[]; verdict: "agree" | "disagree" | "too-few"; spreadPct: number | null;
  depth: { sold: number; got: number; slipPct: number } | null | "none";
};
export type PoolReport = {
  net: Net; id: string; name: string; status: number; oracle: string; oracleKind: "crosscheck" | "aggregator" | "single";
  /** The price contract's code hash on the ledger, and which of this repository's reproducible builds it is (if any). */
  oracleCode: { hash: string | null; build: string | null };
  oracleDecimals: number; base: string; maxAge: number | null; assets: AssetRow[]; readAt: Date;
};

const now = () => Date.now() / 1000;

/** How a source should be asked for an asset, and what it answers in USD. */
async function quote(net: Net, source: string, asset: string, symbol: string, mine: boolean): Promise<Quote> {
  const k = KNOWN[source];
  const name = k?.name ?? `${source.slice(0, 6)}…`;
  const key = k?.key === "symbol" ? otherKey(symbol) : stellarKey(asset);
  const [p, dec] = await Promise.all([tryRead<{ price: bigint; timestamp: bigint }>(net, source, "lastprice", [key]), tryRead<number>(net, source, "decimals")]);
  if (!p || dec === undefined) return { source, name, usd: null, ts: 0, fresh: false, mine };
  const ts = Number(p.timestamp);
  return { source, name, usd: Number(p.price) / 10 ** dec, ts, fresh: now() - ts <= (k?.maxAge ?? 900), mine };
}

const med = (v: number[]) => { const x = [...v].sort((a, b) => a - b); const n = x.length; return n % 2 ? x[(n - 1) / 2] : (x[n / 2 - 1] + x[n / 2]) / 2; };
const dev = (v: number, m: number) => (Math.abs(v - m) / m) * 100;

/**
 * Crosscheck v3's rule (contracts/crosscheck/src/lib.rs, `evaluate` and `majority`) applied to a set of quotes:
 * at least 2 fresh; all within 2% of their median, or else a strict majority of the fresh ones (at least 2)
 * within 2% of the median of the ones near the overall median. `spreadPct` is the gap among the sources used.
 */
function judge(qs: Quote[]): { verdict: AssetRow["verdict"]; spreadPct: number | null } {
  const fresh = qs.filter((q) => q.fresh && q.usd && q.usd > 0).map((q) => q.usd!);
  if (fresh.length < 2) return { verdict: "too-few", spreadPct: null };
  const m = med(fresh);
  const spread = Math.max(...fresh.map((v) => dev(v, m)));
  if (spread <= 2) return { verdict: "agree", spreadPct: spread };
  const near = fresh.filter((v) => dev(v, m) <= 2);
  if (near.length) {
    const p = med(near);
    const agreeing = fresh.filter((v) => dev(v, p) <= 2);
    if (agreeing.length >= 2 && agreeing.length * 2 > fresh.length) return { verdict: "agree", spreadPct: Math.max(...agreeing.map((v) => dev(v, p))) };
  }
  return { verdict: "disagree", spreadPct: spread };
}

/** Sells `amount` of a classic asset into USDC on the Stellar DEX (best path), as Horizon quotes it right now. */
async function dexDepth(classic: string, amount: number, usdPrice: number) {
  const usdc = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  if (classic === usdc) return "none" as const;
  const q = new URLSearchParams({ source_amount: amount.toFixed(7), destination_assets: usdc });
  if (classic === "native") q.set("source_asset_type", "native");
  else {
    const [code, issuer] = classic.split(":");
    q.set("source_asset_type", code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12");
    q.set("source_asset_code", code); q.set("source_asset_issuer", issuer);
  }
  const r = await fetch(`${NETS.mainnet.horizon}/paths/strict-send?${q}`);
  if (!r.ok) return null;
  const recs = (await r.json())._embedded?.records ?? [];
  const got = recs.length ? Math.max(...recs.map((x: { destination_amount: string }) => Number(x.destination_amount))) : 0;
  return { sold: amount, got, slipPct: usdPrice > 0 ? (1 - got / (amount * usdPrice)) * 100 : 0 };
}

export async function checkPool(net: Net, pool: string, onProgress?: (msg: string) => void): Promise<PoolReport> {
  onProgress?.("Reading the pool's settings");
  const cfg = await readOn<{ oracle: string; status: number }>(net, pool, "get_config");
  const list = await readOn<string[]>(net, pool, "get_reserve_list");
  const name = (await tryRead<string>(net, pool, "name")) ?? "Blend pool";
  const oracle = cfg.oracle;
  const [oDec, base, maxAge, oracles, assetCfgs] = await Promise.all([
    tryRead<number>(net, oracle, "decimals"), tryRead<[string, string]>(net, oracle, "base"), tryRead<bigint>(net, oracle, "max_age"),
    tryRead<{ address: string; index: number }[]>(net, oracle, "oracles"), tryRead<Map<unknown, { oracle_index: number }> | Record<string, { oracle_index: number }>>(net, oracle, "asset_configs"),
  ]);
  const oracleHash = await onchainWasmHash(NETS[net].rpc[0], oracle);
  const isCrosscheck = buildOf(oracleHash) === "crosscheck" || oracle === C.crosscheck || oracle === C.demoCrosscheck || !!(await tryRead(net, oracle, "delay"));
  const kind: PoolReport["oracleKind"] = isCrosscheck ? "crosscheck" : oracles ? "aggregator" : "single";
  const cfgFor = (a: string) => {
    if (!assetCfgs) return undefined;
    const entries = assetCfgs instanceof Map ? [...assetCfgs.entries()] : Object.entries(assetCfgs);
    return entries.find(([k]) => String(k).includes(a))?.[1];
  };

  onProgress?.(`Checking ${list.length} assets`);
  const assets: AssetRow[] = await Promise.all(list.map(async (a): Promise<AssetRow> => {
    const [reserve, symbol, sacName] = await Promise.all([
      readOn<any>(net, pool, "get_reserve", [ad(a)]), tryRead<string>(net, a, "symbol"), tryRead<string>(net, a, "name"),
    ]);
    const sy = symbol === "native" ? "XLM" : symbol ?? a.slice(0, 5);
    const dec = reserve.config.decimals as number;
    const bRate = Number(reserve.data.b_rate) / 1e12;
    const supplied = (Number(reserve.data.b_supply) * bRate) / 10 ** dec;
    const borrowed = (Number(reserve.data.d_supply) * Number(reserve.data.d_rate)) / 1e12 / 10 ** dec;
    const pp = await tryRead<{ price: bigint; timestamp: bigint }>(net, oracle, "lastprice", [stellarKey(a)]);
    const poolPrice = pp && oDec !== undefined ? Number(pp.price) / 10 ** oDec : null;

    // Where the pool's price for this asset really comes from.
    let sources: string[] = [];
    let quotes: Quote[] = [];
    let own: { verdict: number; spread_bps: bigint } | undefined;
    if (kind === "crosscheck") {
      const chk = await tryRead<{ verdict: number; spread_bps: bigint; readings: { oracle: string; price: bigint; timestamp: bigint; status: number }[] }>(net, oracle, "check", [stellarKey(a)]);
      own = chk;
      sources = chk?.readings.map((r) => r.oracle) ?? [];
      quotes = (chk?.readings ?? []).map((r) => ({
        source: r.oracle, name: KNOWN[r.oracle]?.name ?? r.oracle.slice(0, 6), usd: r.price > 0n ? Number(r.price) / 1e7 : null,
        ts: Number(r.timestamp), fresh: r.status === 0 || r.status === 4, mine: true,
      }));
    } else {
      const src = kind === "aggregator" ? oracles!.find((o) => o.index === (cfgFor(a)?.oracle_index ?? 0))?.address ?? oracle : oracle;
      sources = [src];
      const extra = net === "mainnet" ? MAINNET_OPINIONS.filter((s) => s !== src) : [];
      quotes = await Promise.all([quote(net, src, a, sy, true), ...extra.map((s) => quote(net, s, a, sy, false))]);
      // On testnet, our own Crosscheck gives the second opinion where it prices the same token.
      if (net === "testnet") {
        for (const cc of [C.crosscheck, C.demoCrosscheck]) {
          const chk = await tryRead<{ readings: { oracle: string; price: bigint; timestamp: bigint; status: number }[] }>(net, cc, "check", [stellarKey(a)]);
          for (const r of chk?.readings ?? []) if (r.oracle !== src && !quotes.some((q) => q.source === r.oracle))
            quotes.push({ source: r.oracle, name: KNOWN[r.oracle]?.name ?? r.oracle.slice(0, 6), usd: r.price > 0n ? Number(r.price) / 1e7 : null, ts: Number(r.timestamp), fresh: r.status === 0 || r.status === 4, mine: false });
        }
      }
    }
    // A Crosscheck pool is judged by its own on-chain verdict (its own band and minimum); others by our default rule.
    const { verdict, spreadPct } = own
      ? { verdict: (["agree", "too-few", "disagree"] as const)[Number(own.verdict)], spreadPct: Number(own.spread_bps) / 100 }
      : judge(quotes);

    let depth: AssetRow["depth"] = null;
    if (net === "mainnet" && sacName && poolPrice) {
      const classic = sacName === "native" ? "native" : sacName;
      const probe = Math.max(supplied * 0.1, 1000 / poolPrice); // 10% of what lenders supplied, at least $1,000
      depth = await dexDepth(classic, probe, poolPrice).catch(() => null);
    }
    return {
      address: a, symbol: sy, classic: sacName ?? null, decimals: dec, cFactor: reserve.config.c_factor / 1e7, supplied, borrowed, bRate,
      poolPrice, poolPriceTs: pp ? Number(pp.timestamp) : 0, sources, crosschecked: sources.length >= 2, quotes, verdict, spreadPct, depth,
    };
  }));
  return {
    net, id: pool, name, status: cfg.status, oracle, oracleKind: kind, oracleCode: { hash: oracleHash, build: buildOf(oracleHash) }, oracleDecimals: oDec ?? 0,
    base: base ? (base[0] === "Other" ? String(base[1]) : base[1] === "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75" ? "USDC" : String(base[1]).slice(0, 6)) : "?",
    maxAge: maxAge !== undefined ? Number(maxAge) : null, assets, readAt: new Date(),
  };
}
