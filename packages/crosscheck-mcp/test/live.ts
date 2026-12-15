// Live test: starts the built server over stdio with the official MCP client and calls every tool
// against the current testnet ledger (and one mainnet pool, read only). Nothing is signed or sent.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The server's Crosscheck code hash must be the one CI reproduces from source.
const built = readFileSync(new URL("../../../deployments/wasm-hashes.txt", import.meta.url), "utf8").match(/^([0-9a-f]{64})\s+crosscheck\.wasm$/m)?.[1];
assert.ok(built && readFileSync(new URL("../src/index.ts", import.meta.url), "utf8").includes(`CROSSCHECK_WASM = "${built}"`), "CROSSCHECK_WASM matches deployments/wasm-hashes.txt");
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const client = new Client({ name: "crosscheck-mcp-test", version: "0.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [new URL("../dist/index.js", import.meta.url).pathname.replace(/^\/(\w:)/, "$1")] }));

const text = (r: any) => r.content.map((c: any) => c.text).join("\n");
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const r: any = await client.callTool({ name, arguments: args });
  console.log(`\n=== ${name} ${JSON.stringify(args)}${r.isError ? " (error)" : ""}\n${text(r).split("\n\n{")[0]}`);
  return r;
};

const { tools } = await client.listTools();
console.log("tools:", tools.map((t) => `${t.name}${t.annotations?.readOnlyHint ? " (read-only)" : ""}`).join(", "));
assert.deepEqual(tools.map((t) => t.name).sort(), ["check_pool", "explain_verdict", "get_price", "list_assets"]);
assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true), "every tool is marked read-only");

const list = await call("list_assets");
assert.ok(!list.isError && /BTC/.test(text(list)));

const price = await call("get_price", { asset: "BTC" });
assert.ok(!price.isError && /BTC: \$|No price for BTC/.test(text(price)));

const why = await call("explain_verdict", { asset: "eth" });
assert.ok(!why.isError && /Reflector/.test(text(why)));

const missing = await call("get_price", { asset: "DOGE" });
assert.ok(missing.isError && /not configured/.test(text(missing)));

const pool = await call("check_pool", { pool: "CCPFBER5JQDNGETS5YLVFPMHKP4VMNO2BOXJHHYIQXGGT3W324L734QG" });
assert.ok(!pool.isError && /is a Crosscheck/.test(text(pool)) && /Verified source/.test(text(pool)) && /"oracle_code_verified": true/.test(text(pool)));

const old = await call("check_pool", { pool: "CCEAGQIOLTGRHBQAV5QU3K6ZEKIEM4P7QUWMTX55O7QM47IZKVBVVAYQ" });
assert.ok(!old.isError && /"oracle_code_verified": false/.test(text(old)), "an earlier Crosscheck is not reported as the verified build");

const demo = await call("check_pool", { pool: "CBI6ZK7GACH3BUJNQOHYYDKDOY7K322LNVCAHSUYXABS3NBBRH7BS4O3" });
assert.ok(!demo.isError && /not a Crosscheck/.test(text(demo)));

const main = await call("check_pool", { pool: "CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS", network: "mainnet" });
assert.ok(!main.isError && /mainnet/.test(text(main)));

const bad = await call("get_price", { asset: "BTC", crosscheck: "not-an-address" });
assert.ok(bad.isError, "invalid input is refused");

await client.close();
console.log("\nall MCP tool checks passed");
