# crosscheck-mcp

A read-only [MCP](https://modelcontextprotocol.io) server for **Crosscheck** on Stellar testnet, built with the official MCP TypeScript SDK. It lets an AI agent read Crosscheck's prices, explain any verdict, and check any Blend v2 pool.

**It cannot sign or send anything.** It holds no keys, and every tool is a simulated read of the live ledger, so it costs nothing. Not audited, testnet only (mainnet pools can be checked, read only).

## Tools

| Tool | What it answers |
|---|---|
| `list_assets` | The assets a Crosscheck prices, with each asset's sources, maximum ages, band and minimum |
| `get_price` | The price a lending pool would get right now (SEP-40 `lastprice`), or none, and why |
| `explain_verdict` | Every source's price, age and status, and why the verdict came out as it did |
| `check_pool` | Any Blend v2 pool (testnet, or mainnet read only): status, oracle, whether it is a Crosscheck, each asset's price and collateral factor |

`list_assets`, `get_price` and `explain_verdict` take an optional `crosscheck` address, so they also work with your own Crosscheck, for example one you made with *Launch a protected pool* on the website.

## Run it

Requires Node 22.18 or later.

```bash
cd packages/crosscheck-mcp
npm install
npm run build
```

Then add it to your MCP client. For Claude Code:

```bash
claude mcp add crosscheck -- node /absolute/path/to/packages/crosscheck-mcp/dist/index.js
```

For clients configured with JSON (Claude Desktop and others):

```json
{
  "mcpServers": {
    "crosscheck": { "command": "node", "args": ["/absolute/path/to/packages/crosscheck-mcp/dist/index.js"] }
  }
}
```

Optional settings (environment variables): `CROSSCHECK_ID` changes the default Crosscheck contract; `CROSSCHECK_RPC_URL` changes the testnet RPC.

## Test

```bash
npm test
```

This builds the server, starts it with the official MCP client and calls every tool against the live ledger, including a mainnet pool (read only). CI runs it on every push. A real run on 15 Dec 2026:

```
=== explain_verdict {"asset":"eth"}
ETH: prices agree. 3 of 3 fresh source(s) agree within 2% (at least 2 needed, and a strict majority), so the price is their median, $1,391.5230817.
- Reflector: $1,391.5230817, 165s old (max 900s): fresh, used
- RedStone (adapter): $1,389.7436573, 55s old (max 86400s): fresh, used
- Chainlink (adapter): $1,393.0004682, 661s old (max 86400s): fresh, used
```
