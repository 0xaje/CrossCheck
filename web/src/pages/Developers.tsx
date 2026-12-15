// Developers: everything needed to read Crosscheck, price a pool with it, or hand it to an AI agent.
// Code samples are the real ones: the TypeScript example, llms.txt, skill.md and CHANGELOG.md are the repository's own files,
// copied in at build time (web/scripts/copy-agent-docs.mjs). The Rust example was compiled against soroban-sdk 30.0.0.
import { useEffect, useState } from "react";
import CodeWindow from "../components/CodeWindow";
import { VerifiedSourcePanel } from "../components/VerifiedSource";
import { C, CONTRACT_TESTS, REPO, explorerContract } from "../lib/config";
import llms from "../generated/llms.txt?raw";
import skill from "../generated/skill.md?raw";
import changelog from "../generated/CHANGELOG.md?raw";
import exampleTs from "../generated/verdict.example.txt?raw";

const SECTIONS = [
  ["quickstart", "Quickstart"],
  ["reference", "Interface reference"],
  ["blend", "Blend integration"],
  ["typescript", "TypeScript client"],
  ["agents", "AI agents"],
  ["security", "Security and limits"],
  ["verified", "Verified source"],
  ["changelog", "Changelog"],
] as const;

const cliRead = `# Free: simulated against the current ledger; nothing is signed or sent
stellar contract invoke --network testnet --send no \\
  --id ${C.crosscheck} \\
  --source-account <any G address> \\
  -- check --asset '{"Other":"BTC"}'

# Record the verdict on-chain (anyone may; costs a small fee)
stellar contract invoke --network testnet --source <your identity> \\
  --id ${C.crosscheck} \\
  -- refresh --asset '{"Other":"BTC"}'`;

const tsRead = `import { Client, networks } from "crosscheck-client"; // packages/crosscheck-client

const crosscheck = new Client({
  ...networks.testnet,
  rpcUrl: "https://soroban-testnet.stellar.org",
  publicKey: "<any G address>", // reads are simulated: nothing is signed
});

const { result } = await crosscheck.check({ asset: { tag: "Other", values: ["BTC"] } });
// result.verdict: 0 prices agree, 1 too few fresh, 2 no majority
// result.readings: every source's price, timestamp and status`;

const sdkRead = `import { rpc, Contract, TransactionBuilder, Account, Networks, scValToNative, xdr } from "@stellar/stellar-sdk";

const server = new rpc.Server("https://soroban-testnet.stellar.org");
const crosscheck = new Contract("${C.crosscheck}");
const btc = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), xdr.ScVal.scvSymbol("BTC")]);

const tx = new TransactionBuilder(new Account("<any G address>", "0"), { fee: "100", networkPassphrase: Networks.TESTNET })
  .addOperation(crosscheck.call("lastprice", btc))
  .setTimeout(30)
  .build();
const sim = await server.simulateTransaction(tx);
const price = scValToNative(sim.result.retval);
// { price, timestamp } with 7 decimals, or undefined when no majority of fresh sources agrees`;

const rustRead = `// Read Crosscheck from your own Soroban contract (soroban-sdk 30).
// The SEP-40 types and client are the ones Crosscheck itself uses to read its sources.
#![no_std]
use soroban_sdk::{contract, contractclient, contractimpl, contracttype, Address, Env, Symbol};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,   // 7 decimals, USD
    pub timestamp: u64, // oldest of the sources used
}

#[contractclient(name = "Sep40Client")]
pub trait Sep40 {
    fn decimals(env: Env) -> u32;
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
}

#[contract]
pub struct MyProtocol;

#[contractimpl]
impl MyProtocol {
    /// The agreed BTC price, or None when Crosscheck's sources don't agree.
    /// None means: don't act on a price right now.
    pub fn btc_price(env: Env, crosscheck: Address) -> Option<i128> {
        let oracle = Sep40Client::new(&env, &crosscheck);
        oracle
            .lastprice(&Asset::Other(Symbol::new(&env, "BTC")))
            .map(|p| p.price)
    }
}`;

const runExample = `git clone ${REPO}.git
cd CrossCheck/packages/crosscheck-client
npm install
npm run example          # live verdict for BTC (Node 22.18+)
npm run example -- ETH   # or any configured symbol`;

const exampleOut = `BTC: prices agree
price for a pool: $45,318.1608 (as of 2026-12-15T10:25:00.000Z)
gap among the sources used: 0.33%
  CCYOZJ…RN63  $45,167.8633  fresh
  CAT3YO…JY5L  $45,318.1608  fresh
  CCGTZ3…B5BR  $45,334.8167  fresh`;

const types = `// From contracts/crosscheck/src/lib.rs
pub enum Asset { Stellar(Address), Other(Symbol) }          // SEP-40
pub struct PriceData { pub price: i128, pub timestamp: u64 } // SEP-40

pub struct Check {
    pub verdict: Verdict,     // 0 Ok, 1 TooFewFresh, 2 Disagreement
    pub median: i128,         // the price: median of the sources used
    pub spread_bps: i128,     // largest distance of a used source from it
    pub timestamp: u64,       // oldest timestamp among the sources used
    pub readings: Vec<Reading>,
}
pub struct Reading {
    pub oracle: Address,
    pub price: i128,          // normalized to 7 decimals; 0 when none
    pub timestamp: u64,
    pub status: SourceStatus, // 0 Ok, 1 Missing, 2 Stale, 3 Invalid, 4 Outlier
}
pub struct FeedConfig {
    pub sources: Vec<SourceConfig>, // 1 to 5: { oracle, asset, heartbeat }
    pub min_sources: u32,           // must agree, and be a strict majority of the fresh ones
    pub max_dev_bps: u32,           // the band, 1 to 5,000
    pub hold_secs: u64,             // optional fallback, 0 to 3,600 (0 = off)
}`;

const blendDeploy = `# A Blend v2 pool takes its oracle at creation and keeps it for life.
stellar contract invoke --network testnet --source <admin> \\
  --id ${C.poolFactory} -- deploy \\
  --admin <admin> --name "My pool" --salt <32 random bytes, hex> \\
  --oracle <your Crosscheck> \\
  --backstop_take_rate 1000000 --max_positions 4 --min_collateral 0

# Argument names come from the factory's own interface:
stellar contract info interface --network testnet --id ${C.poolFactory}`;

const mcpSetup = `cd CrossCheck/packages/crosscheck-mcp
npm install && npm run build

# Claude Code
claude mcp add crosscheck -- node /absolute/path/to/packages/crosscheck-mcp/dist/index.js

# Check it against the live ledger (official MCP client, reads only)
npm test`;

const mcpJson = `{
  "mcpServers": {
    "crosscheck": {
      "command": "node",
      "args": ["/absolute/path/to/packages/crosscheck-mcp/dist/index.js"]
    }
  }
}`;

const mcpOut = `> explain_verdict { "asset": "eth" }

ETH: prices agree. 3 of 3 fresh source(s) agree within 2% (at least 2 needed,
and a strict majority), so the price is their median, $1,391.5230817.
- Reflector: $1,391.5230817, 165s old (max 900s): fresh, used
- RedStone (adapter): $1,389.7436573, 55s old (max 86400s): fresh, used
- Chainlink (adapter): $1,393.0004682, 661s old (max 86400s): fresh, used`;

const tree = `packages/crosscheck-client/
├── src/                generated from the deployed contract; don't edit by hand
│   ├── client.ts       every method, argument and return type
│   ├── types.ts
│   └── index.ts
├── examples/
│   └── verdict.ts      live verdict for any configured symbol
├── package.json        npm run example
└── README.md`;

const FUNCS: [string, string, string][] = [
  ["lastprice(asset) → Option<PriceData>", "SEP-40. The median of the fresh sources that agree, or none.", "Anyone · read"],
  ["decimals() → u32 · base() → Asset · assets() → Vec<Asset>", "SEP-40. 7 decimals, USD base, the configured assets.", "Anyone · read"],
  ["check(asset) → Check", "The verdict and every source's reading and status.", "Anyone · read"],
  ["refresh(asset) → Check", "The same, recorded on-chain as a transaction.", "Anyone · tx"],
  ["feed(asset) · pending(asset) · delay() · admin()", "Current settings, a change waiting in the timelock, the timelock, the admin.", "Anyone · read"],
  ["queue_set_feed(asset, config) · queue_remove_feed(asset)", "Queue a feed change; it unlocks after the timelock.", "Admin · tx"],
  ["apply(asset)", "Apply an unlocked change.", "Anyone · tx"],
  ["cancel(asset)", "Drop a queued change.", "Admin · tx"],
  ["propose_admin(new) → accept_admin()", "Two-step hand-over; the new admin must sign.", "Admin, then new admin"],
];

const ERRORS: [number, string, string][] = [
  [1, "AssetNotFound", "No feed for that asset"],
  [2, "InvalidConfig", "A setting is outside its limits"],
  [3, "InvalidSource", "A source isn't a SEP-40 oracle, or is Crosscheck itself"],
  [4, "TooManyAssets", "More than 50 assets"],
  [5, "NothingPending", "No queued change to apply or cancel"],
  [6, "StillLocked", "The timelock hasn't passed"],
  [7, "NoProposedAdmin", "No admin hand-over to accept"],
];

function useActiveSection() {
  const [active, setActive] = useState<string>(SECTIONS[0][0]);
  useEffect(() => {
    const els = SECTIONS.map(([id]) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActive(vis.target.id);
    }, { rootMargin: "-90px 0px -60% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return active;
}

export default function Developers() {
  const active = useActiveSection();
  // #/developers/<section> opens at that section (used by the verified-source badges).
  useEffect(() => {
    const sub = window.location.hash.split("/")[2];
    if (!sub || !SECTIONS.some(([id]) => id === sub)) return;
    const t = window.setTimeout(() => document.getElementById(sub)?.scrollIntoView({ block: "start" }), 50);
    return () => clearTimeout(t);
  }, []);
  const go = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    el?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  };

  return (
    <div className="wrap">
      <div className="page-hero">
        <div className="eyebrow">Developers</div>
        <h1>Build with <em>Crosscheck.</em></h1>
        <p className="lead">
          A SEP-40 price source: anything that reads one oracle can read Crosscheck instead, and gets the median of the sources that agree, or no
          price at all. Read it from the command line, TypeScript or your own contract, price a Blend pool with it, or hand it to an AI agent.
        </p>
        <div className="row small" style={{ marginTop: 18, gap: 10 }}>
          <span className="pill neutral">Stellar testnet</span><span className="pill neutral">soroban-sdk 30</span><span className="pill neutral">SEP-40</span>
          <span className="pill warn">Not audited</span>
        </div>
      </div>

      <div className="dev">
        <nav className="dev-nav" aria-label="Developer docs">
          <ol>
            {SECTIONS.map(([id, label]) => (
              <li key={id}><button className={active === id ? "on" : ""} aria-current={active === id ? "true" : undefined} onClick={() => go(id)}>{label}</button></li>
            ))}
          </ol>
          <a className="dev-repo small" href={REPO} target="_blank" rel="noreferrer">Source on GitHub ↗</a>
        </nav>

        <div className="dev-main">
          <Section id="quickstart" title="Quickstart" kicker="1">
            <p>Read the live verdict for BTC. Every call below is free: it is simulated against the current testnet ledger, and nothing is signed.</p>
            <CodeWindow label="Read a live verdict" files={[
              { name: "terminal", lang: "bash", code: cliRead },
              { name: "verdict.ts", lang: "ts", code: tsRead },
              { name: "sdk.ts", lang: "ts", code: sdkRead },
              { name: "my_protocol.rs", lang: "rust", code: rustRead, note: "Compiled against soroban-sdk 30.0.0, the version the contracts use." },
            ]} />
            <h3>Run the example</h3>
            <CodeWindow label="Run the TypeScript example" files={[
              { name: "terminal", lang: "bash", code: runExample },
              { name: "output", lang: "text", code: exampleOut, note: "A real run, 15 Dec 2026. Prices change; the shape doesn't." },
            ]} />
            <h3>Testnet addresses</h3>
            <table className="addr">
              <tbody>
                {([
                  ["Crosscheck v3", C.crosscheck],
                  ["Blend pool \"Crosschecked\"", C.pool],
                  ["Chainlink adapter", C.chainlinkAdapter],
                  ["RedStone adapter", C.redstoneAdapter],
                  ["Reflector (external)", C.reflector],
                  ["Blend pool factory", C.poolFactory],
                ] as const).map(([k, v]) => (
                  <tr key={k}><td>{k}</td><td><a href={explorerContract(v)} target="_blank" rel="noreferrer"><code>{v}</code></a></td></tr>
                ))}
                <tr><td>Stellar Registry name</td><td><code>unverified/crosscheck</code></td></tr>
              </tbody>
            </table>
          </Section>

          <Section id="reference" title="Interface reference" kicker="2">
            <p>Crosscheck answers the SEP-40 calls a lending pool makes, plus <code>check</code> and <code>refresh</code>, which explain every verdict.</p>
            <div className="dev-table-wrap">
              <table className="dev-table">
                <thead><tr><th scope="col">Function</th><th scope="col">What it does</th><th scope="col">Who · how</th></tr></thead>
                <tbody>{FUNCS.map(([f, w, who]) => <tr key={f}><td><code>{f}</code></td><td>{w}</td><td className="faint">{who}</td></tr>)}</tbody>
              </table>
            </div>
            <h3>Types</h3>
            <CodeWindow label="Contract types" files={[{ name: "types.rs", lang: "rust", code: types }]} />
            <h3>The verdict, step by step</h3>
            <ol className="dev-steps">
              <li>Every source is read. A source that fails or has no price is <b>missing</b>; one older than its own maximum age is <b>stale</b>; a non-positive or future-dated price is <b>invalid</b>.</li>
              <li>Fewer fresh sources than the minimum: <b>too few fresh</b> (verdict 1), no price.</li>
              <li>All fresh sources within the band of their median: <b>prices agree</b> (verdict 0).</li>
              <li>Otherwise the sources near the median propose a price. If those that agree with it are at least the minimum <i>and</i> a strict majority of the fresh sources, that price stands and the rest are <b>outvoted</b> (status 4). If not: <b>no majority</b> (verdict 2), no price.</li>
            </ol>
            <h3>Errors</h3>
            <div className="dev-table-wrap">
              <table className="dev-table">
                <thead><tr><th scope="col">#</th><th scope="col">Error</th><th scope="col">When</th></tr></thead>
                <tbody>{ERRORS.map(([n, e, w]) => <tr key={n}><td className="mono">{n}</td><td><code>{e}</code></td><td>{w}</td></tr>)}</tbody>
              </table>
            </div>
          </Section>

          <Section id="blend" title="Blend integration" kicker="3">
            <p>
              A Blend v2 pool asks its oracle for a price on every borrow, withdrawal and liquidation, and refuses to act without one. Point a pool at
              Crosscheck and nothing in Blend changes: with a majority the pool works as normal, and without one it makes no loan.
            </p>
            <div className="note ok small">
              The easiest way is <a href="#/launch">Launch a protected pool</a>: choose assets and settings, see the verdict they would get, then deploy your own
              Crosscheck and a Blend pool priced by it from your wallet.
            </div>
            <CodeWindow label="Create a Blend pool priced by Crosscheck" files={[{ name: "deploy-pool.sh", lang: "bash", code: blendDeploy }]} />
            <p className="faint small">The pool's oracle can't be changed after creation. Feeds inside your Crosscheck can, through its timelock.</p>
            <p className="faint small">
              Blend v2.1 works the same way: its pool, pool factory and backstop run the same code as v2 (hashes read from mainnet on 15 Dec 2026),
              which is the code Crosscheck's tests run.
            </p>
          </Section>

          <Section id="typescript" title="TypeScript client" kicker="4">
            <p>
              <code>packages/crosscheck-client</code> is generated from the deployed contract by the Stellar JS SDK's own binding generator, so every
              method, argument and return type matches the contract on the ledger.
            </p>
            <CodeWindow label="TypeScript client" files={[
              { name: "examples/verdict.ts", lang: "ts", code: exampleTs, download: true },
              { name: "layout", lang: "text", code: tree },
            ]} />
          </Section>

          <Section id="agents" title="AI agents" kicker="5">
            <p>
              An agent can call Crosscheck through a read-only MCP server, and two plain-text files teach it what Crosscheck is and how to use it. The files are
              shown here in full, and served as plain text at <code>/llms.txt</code> and <code>/skill.md</code> on this site for agents that fetch them.
            </p>
            <ul className="dev-list small">
              <li><b>llms.txt</b>: what Crosscheck is, its addresses, codes and limits, for a language model's context.</li>
              <li><b>skill.md</b>: step-by-step instructions for an agent to read prices, explain a verdict, or price a pool with Crosscheck.</li>
            </ul>
            <h3>MCP server</h3>
            <p>
              <code>packages/crosscheck-mcp</code> gives an agent four tools over MCP: <code>list_assets</code>, <code>get_price</code>,{" "}
              <code>explain_verdict</code> and <code>check_pool</code>. It holds no keys: every tool is a free simulated read, so it can't sign or send anything.
            </p>
            <CodeWindow label="Connect the MCP server" files={[
              { name: "terminal", lang: "bash", code: mcpSetup },
              { name: "mcp.json", lang: "json", code: mcpJson },
              { name: "explain_verdict", lang: "text", code: mcpOut, note: "A real call through the official MCP client, 15 Dec 2026." },
            ]} />
            <h3>llms.txt and skill.md</h3>
            <CodeWindow label="Files for AI agents" maxHeight={540} files={[
              { name: "llms.txt", lang: "md", code: llms, download: true },
              { name: "skill.md", lang: "md", code: skill, download: true },
            ]} />
          </Section>

          <Section id="security" title="Security and limits" kicker="6">
            <div className="grid g2">
              <div className="card">
                <h3>Admin powers</h3>
                <ul className="dev-list small">
                  <li>Queue a feed change or removal. It waits for the timelock (1 h on our testnet feeds; yours is your choice, up to 30 days), anyone can see it queued, and anyone can apply it once it unlocks.</li>
                  <li>Cancel a queued change.</li>
                  <li>Hand over the admin role, which only moves when the new admin signs.</li>
                  <li>Nothing else. No upgrade function, no pause, no way to set a price.</li>
                </ul>
              </div>
              <div className="card">
                <h3>Limits in the contract</h3>
                <ul className="dev-list small">
                  <li>1 to 5 sources per asset, up to 50 assets.</li>
                  <li>Maximum age per source: 1 s to 48 h (keep it at 24 h or less for Blend).</li>
                  <li>Band: up to 50%. Fallback hold: up to 1 h, off by default.</li>
                  <li>Timelock: up to 30 days. Future-dated prices beyond 60 s are invalid.</li>
                </ul>
              </div>
            </div>
            <h3>What it doesn't do</h3>
            <ul className="dev-list">
              <li><b>It can't outvote a majority.</b> If most sources fail the same way, Crosscheck follows them. Independent sources are the defence.</li>
              <li><b>It can't make a thin market deep.</b> <a href="#/check">Check a pool</a> shows how much of each collateral the DEX could absorb.</li>
              <li><b>Sources must quote the same base.</b> The admin's configuration is trusted for that; Crosscheck doesn't convert between bases.</li>
              <li><b>SEP-40 subset.</b> <code>resolution</code>, <code>price</code> (historical) and <code>prices</code> aren't implemented; lending pools don't use them.</li>
              <li><b>Two sources can't outvote each other.</b> One against one means no price until they agree again; three sources survive one bad one.</li>
            </ul>
            <div className="note warn">
              <b>Testnet only. Not audited.</b> The threat model and how to report a problem are in{" "}
              <a href={`${REPO}/blob/main/SECURITY.md`} target="_blank" rel="noreferrer">SECURITY.md</a>. Tests: {CONTRACT_TESTS} in the workspace (unit, property and
              attacks on Blend v2's own release contracts), a coverage-guided fuzz target, and a byte-for-byte rebuild check, all in CI.
            </div>
          </Section>

          <Section id="verified" title="Verified source" kicker="7">
            <p>
              Is the code running on the ledger really the code in this repository? Each contract's code hash is read from the ledger below and
              compared with the hash of a reproducible build of the repository.
            </p>
            <VerifiedSourcePanel />
          </Section>

          <Section id="changelog" title="Changelog" kicker="8">
            <CodeWindow label="Changelog" maxHeight={520} files={[{ name: "CHANGELOG.md", lang: "md", code: changelog, download: true }]} />
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ id, title, kicker, children }: { id: string; title: string; kicker: string; children: React.ReactNode }) {
  return (
    <div id={id} className="dev-sec" role="region" aria-labelledby={`${id}-h`}>
      <div className="dev-kicker mono">{kicker.padStart(2, "0")}</div>
      <h2 id={`${id}-h`} tabIndex={-1}>{title}</h2>
      <div className="stack">{children}</div>
    </div>
  );
}
