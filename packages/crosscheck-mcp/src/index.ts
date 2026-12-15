#!/usr/bin/env node
// Crosscheck MCP server: read-only tools over stdio for AI agents.
// Every tool is a free simulated read of the live ledger. The server holds no keys and cannot sign or send anything.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ContractError, addr, assetKey, assetName, isContract, latestLedger, read, tryRead, wasmHash, type Net } from "./stellar.js";

// Crosscheck v3 on testnet (deployments/testnet.env). Override with CROSSCHECK_ID, or pass `crosscheck` to a tool.
const DEFAULT_CROSSCHECK = process.env.CROSSCHECK_ID ?? "CCOL7QQWQCWI47JY36M7NIVE26BCTCZDAUH54HGRVGVMVKLPX2K3MUG2";
const DECIMALS = 7;
// Code hash of Crosscheck v3, reproduced from source in CI (deployments/wasm-hashes.txt, crosscheck.wasm).
const CROSSCHECK_WASM = "c12ed0809ad95ada80cf1c14202fd7af2eb0cf22391f91944d6a12828afecc47";

// Codes from contracts/crosscheck/src/lib.rs (enums Verdict and SourceStatus).
const VERDICT: Record<number, string> = { 0: "prices agree", 1: "too few fresh sources", 2: "no majority agrees" };
const STATUS: Record<number, string> = { 0: "fresh, used", 1: "missing (no price, or the call failed)", 2: "stale (older than its maximum age)", 3: "invalid (non-positive, future-dated or overflowing)", 4: "outvoted (fresh, but outside the band)" };
// Names for sources we know (deployments/testnet.env); others are shown by address.
const KNOWN: Record<string, string> = {
  CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63: "Reflector",
  CAT3YOTIGO3EO4GIOUZQNEGKCG6QPGFEG4BIGVFTFIZ3FEHOU5JNJY5L: "RedStone (adapter)",
  CCGTZ374FPK5LYZDVHWPSNR2TISHCS3LYZBDRX7CPCDWTLUVWPZNB5BR: "Chainlink (adapter)",
  CBPFASCBF4VS4XF7YP5SWUREPNFJXNR5W6XNFYZ2JIONHIGICIX4AKZG: "Demo feed (movable, testnet demo only)",
};
// Blend v2 pool status codes, the same mapping the website uses (web/src/lib/pools.ts).
const POOL_STATUS: Record<number, string> = {
  0: "active (set by admin)", 1: "active", 2: "on ice by admin: no new borrowing", 3: "on ice: no new borrowing",
  4: "frozen by admin", 5: "frozen", 6: "being set up",
};

type Reading = { oracle: string; price: bigint; timestamp: bigint; status: number };
type Check = { verdict: number; median: bigint; spread_bps: bigint; timestamp: bigint; readings: Reading[] };
type Feed = { sources: { oracle: string; asset: unknown; heartbeat: bigint }[]; min_sources: number; max_dev_bps: number; hold_secs: bigint };

const usd = (v: bigint, dec = DECIMALS) => Number(v) / 10 ** dec;
const iso = (t: bigint | number) => new Date(Number(t) * 1000).toISOString();
const name = (c: string) => KNOWN[c] ?? c;

/** Text for the model, plus the same facts as structured data. */
const reply = (text: string, data: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: `${text}\n\n${JSON.stringify(data, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2)}` }],
});
const fail = (text: string) => ({ content: [{ type: "text" as const, text }], isError: true });

const crosscheckArg = z.string().regex(/^C[A-Z2-7]{55}$/).optional()
  .describe("A Crosscheck contract on testnet. Default: Crosscheck v3, CCOL7Q…MUG2. Pass your own, e.g. one made with Launch a protected pool.");
const assetArg = z.string().min(1).max(56)
  .describe("An asset symbol such as BTC, ETH, USDC or XLM, or a token contract address (C…) for feeds keyed by address. Use list_assets to see what is configured.");

const server = new McpServer(
  { name: "crosscheck", version: "0.1.0" },
  {
    instructions:
      "Crosscheck is a SEP-40 price oracle on Stellar testnet. It reads several independent oracles and returns the median only when a majority of fresh sources agree within a band; otherwise it returns no price, and a Blend lending pool priced by it stops lending. These tools only read: they never sign or send. Testnet only, not audited.",
  },
);

server.registerTool("list_assets", {
  title: "List Crosscheck's assets",
  description: "Lists the assets a Crosscheck contract prices, with each asset's sources, maximum ages, band and minimum.",
  inputSchema: { crosscheck: crosscheckArg },
  annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
}, async ({ crosscheck }) => {
  const id = crosscheck ?? DEFAULT_CROSSCHECK;
  try {
    const assets = await read<unknown[]>("testnet", id, "assets");
    const feeds = await Promise.all(assets.map(async (a) => {
      const key = assetKey(assetName(a));
      const f = await read<Feed>("testnet", id, "feed", [key]);
      const n = assetName(a);
      const token = isContract(n) ? await tryRead<string>("testnet", n, "symbol") : undefined;
      return {
        asset: n, ...(token ? { token_symbol: token === "native" ? "XLM" : token } : {}),
        sources: f.sources.map((s) => ({ oracle: s.oracle, name: name(s.oracle), asks_for: assetName(s.asset), max_age_secs: Number(s.heartbeat) })),
        min_sources: f.min_sources, band_pct: f.max_dev_bps / 100, hold_secs: Number(f.hold_secs),
      };
    }));
    return reply(`Crosscheck ${id} on testnet prices ${feeds.length} asset(s): ${feeds.map((f) => ("token_symbol" in f ? `${f.token_symbol} (${f.asset})` : f.asset)).join(", ")}.`, { crosscheck: id, network: "testnet", decimals: DECIMALS, base: "USD", feeds });
  } catch (e) { return fail(`Could not read ${id} on testnet: ${(e as Error).message}. Is it a Crosscheck contract?`); }
});

server.registerTool("get_price", {
  title: "Get an agreed price",
  description: "The price a lending pool would get from Crosscheck right now (SEP-40 lastprice): the median of the fresh sources that agree, or none when no majority agrees. Says why when there is none.",
  inputSchema: { asset: assetArg, crosscheck: crosscheckArg },
  annotations: { readOnlyHint: true, openWorldHint: true },
}, async ({ asset: input, crosscheck }) => {
  const id = crosscheck ?? DEFAULT_CROSSCHECK;
  const asset = isContract(input) ? input : input.toUpperCase();
  const key = assetKey(asset);
  try {
    const [p, chk] = await Promise.all([read<{ price: bigint; timestamp: bigint } | undefined>("testnet", id, "lastprice", [key]), read<Check>("testnet", id, "check", [key])]);
    if (!p) {
      return reply(`No price for ${asset}: ${VERDICT[chk.verdict]}. A Blend pool priced by this Crosscheck would refuse to lend against ${asset} until the sources agree again. Use explain_verdict for each source's reading.`,
        { asset, price: null, verdict: VERDICT[chk.verdict], verdict_code: chk.verdict });
    }
    return reply(`${asset}: $${usd(p.price).toLocaleString("en-US", { maximumFractionDigits: 7 })} (as of ${iso(p.timestamp)}, the oldest of the sources used). Verdict: ${VERDICT[chk.verdict]}; largest gap of a used source from the price ${(Number(chk.spread_bps) / 100).toFixed(2)}%.`,
      { asset, price_usd: usd(p.price), price_raw: p.price, decimals: DECIMALS, timestamp: Number(p.timestamp), verdict: VERDICT[chk.verdict], verdict_code: chk.verdict, spread_bps: chk.spread_bps, crosscheck: id });
  } catch (e) {
    if (e instanceof ContractError && /#1\b|Error\(Contract, #1\)/.test(e.message)) return fail(`${asset} is not configured on ${id}. Use list_assets.`);
    return fail(`Could not read ${asset} from ${id}: ${(e as Error).message}`);
  }
});

server.registerTool("explain_verdict", {
  title: "Explain a verdict",
  description: "Every source's reading for an asset (price, age, status) and why Crosscheck reached its verdict: which sources were used, outvoted, stale or missing.",
  inputSchema: { asset: assetArg, crosscheck: crosscheckArg },
  annotations: { readOnlyHint: true, openWorldHint: true },
}, async ({ asset: input, crosscheck }) => {
  const id = crosscheck ?? DEFAULT_CROSSCHECK;
  const asset = isContract(input) ? input : input.toUpperCase();
  const key = assetKey(asset);
  try {
    const [chk, feed, ledger] = await Promise.all([read<Check>("testnet", id, "check", [key]), read<Feed>("testnet", id, "feed", [key]), latestLedger("testnet")]);
    const now = Math.floor(Date.now() / 1000);
    const readings = chk.readings.map((r, i) => ({
      source: name(r.oracle), oracle: r.oracle,
      price_usd: r.price > 0n ? usd(r.price) : null,
      age_secs: r.timestamp > 0n ? now - Number(r.timestamp) : null,
      max_age_secs: Number(feed.sources[i]?.heartbeat ?? 0),
      status: STATUS[r.status], status_code: r.status,
    }));
    const used = readings.filter((r) => r.status_code === 0).length;
    const fresh = readings.filter((r) => r.status_code === 0 || r.status_code === 4).length;
    const band = feed.max_dev_bps / 100;
    let why: string;
    if (chk.verdict === 0) {
      const out = readings.filter((r) => r.status_code === 4).map((r) => r.source);
      why = `${used} of ${fresh} fresh source(s) agree within ${band}% (at least ${feed.min_sources} needed, and a strict majority), so the price is their median, $${usd(chk.median).toLocaleString("en-US", { maximumFractionDigits: 7 })}.` + (out.length ? ` Outvoted: ${out.join(", ")}.` : "");
    } else if (chk.verdict === 1) {
      why = `Only ${fresh} source(s) are fresh; at least ${feed.min_sources} must be. No price is given.`;
    } else {
      why = `${fresh} fresh sources, but no group of at least ${feed.min_sources} that is also a strict majority agrees within ${band}%. No price is given. The largest gap from the median of the fresh sources is ${(Number(chk.spread_bps) / 100).toFixed(2)}%.`;
    }
    const lines = readings.map((r) => `- ${r.source}: ${r.price_usd === null ? "no price" : `$${r.price_usd.toLocaleString("en-US", { maximumFractionDigits: 7 })}`}${r.age_secs === null ? "" : `, ${r.age_secs}s old (max ${r.max_age_secs}s)`}: ${r.status}`);
    return reply(`${asset}: ${VERDICT[chk.verdict]}. ${why}\n${lines.join("\n")}`,
      { asset, verdict: VERDICT[chk.verdict], verdict_code: chk.verdict, median_usd: usd(chk.median), spread_bps: chk.spread_bps, band_pct: band, min_sources: feed.min_sources, readings, ledger: ledger?.sequence, crosscheck: id });
  } catch (e) {
    if (e instanceof ContractError && /#1\b/.test(e.message)) return fail(`${asset} is not configured on ${id}. Use list_assets.`);
    return fail(`Could not read ${asset} from ${id}: ${(e as Error).message}`);
  }
});

server.registerTool("check_pool", {
  title: "Check a Blend pool",
  description: "Reads any Blend v2 lending pool (mainnet read-only, or testnet): its status, its oracle, and for each asset the collateral factor and the price its oracle gives right now. Says whether the oracle is a Crosscheck, whether its on-chain code is the published, reproducible Crosscheck build (verified source), and each asset's verdict.",
  inputSchema: {
    pool: z.string().regex(/^C[A-Z2-7]{55}$/).describe("The pool's contract address (C…)."),
    network: z.enum(["testnet", "mainnet"]).default("testnet").describe("testnet (default) or mainnet. Mainnet is read only."),
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
}, async ({ pool, network }) => {
  const net = network as Net;
  try {
    const cfg = await read<{ oracle: string; status: number }>(net, pool, "get_config");
    const list = await read<string[]>(net, pool, "get_reserve_list");
    const poolName = (await tryRead<string>(net, pool, "name")) ?? "Blend pool";
    const oracle = cfg.oracle;
    const oDec = (await tryRead<number>(net, oracle, "decimals")) ?? DECIMALS;
    // Crosscheck answers `check` and `delay`; a single SEP-40 oracle doesn't.
    const code = await wasmHash(net, oracle);
    const verified = code === CROSSCHECK_WASM;
    const isCrosscheck = verified || (await tryRead(net, oracle, "delay")) !== undefined;
    const assets = await Promise.all(list.map(async (a) => {
      const [reserve, symbol] = await Promise.all([read<any>(net, pool, "get_reserve", [addr(a)]), tryRead<string>(net, a, "symbol")]);
      const p = await tryRead<{ price: bigint; timestamp: bigint } | undefined>(net, oracle, "lastprice", [assetKey(a)]);
      const chk = isCrosscheck ? await tryRead<Check>(net, oracle, "check", [assetKey(a)]) : undefined;
      return {
        asset: a, symbol: symbol === "native" ? "XLM" : symbol ?? null,
        collateral_factor_pct: Number(reserve.config.c_factor) / 1e5,
        oracle_price_usd: p ? usd(p.price, oDec) : null,
        oracle_price_age_secs: p ? Math.floor(Date.now() / 1000) - Number(p.timestamp) : null,
        verdict: chk ? VERDICT[chk.verdict] : null,
        sources: chk ? chk.readings.map((r) => `${name(r.oracle)}: ${STATUS[r.status]}`) : null,
      };
    }));
    const noPrice = assets.filter((x) => x.oracle_price_usd === null).map((x) => x.symbol ?? x.asset);
    const text = [
      `${poolName} (${net}): ${POOL_STATUS[cfg.status] ?? `status ${cfg.status}`}.`,
      isCrosscheck
        ? `Its oracle ${oracle} is a Crosscheck: each price needs a majority of fresh sources that agree. ${verified ? "Verified source: its code on the ledger is the published Crosscheck build, byte for byte." : "Its code is not the current published Crosscheck build (for example an earlier version)."}`
        : `Its oracle ${oracle} is not a Crosscheck: the pool trusts whatever that one contract reports.`,
      ...assets.map((x) => `- ${x.symbol ?? x.asset}: ${x.oracle_price_usd === null ? "no price right now" : `$${x.oracle_price_usd.toLocaleString("en-US", { maximumFractionDigits: 7 })}`}, collateral factor ${x.collateral_factor_pct}%${x.verdict ? `, verdict: ${x.verdict}` : ""}`),
      noPrice.length ? `Borrowing against ${noPrice.join(", ")} is blocked while there is no price.` : "",
    ].filter(Boolean).join("\n");
    return reply(text, { pool, network: net, name: poolName, status: cfg.status, oracle, oracle_is_crosscheck: isCrosscheck, oracle_code_hash: code, oracle_code_verified: verified, assets });
  } catch (e) {
    return fail(`Could not read pool ${pool} on ${net}: ${(e as Error).message}. Is it a Blend v2 pool on that network?`);
  }
});

if (!isContract(DEFAULT_CROSSCHECK)) throw new Error("CROSSCHECK_ID must be a contract address (C…)");
await server.connect(new StdioServerTransport());
