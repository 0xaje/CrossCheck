import { C, REPO, explorerContract } from "../lib/config";

const cli = `# Read the live verdict for BTC (free: simulated against the current ledger, nothing is sent)
stellar contract invoke --network testnet --send no \\
  --id ${C.crosscheck} \\
  --source-account <any G address> \\
  -- check --asset '{"Other":"BTC"}'

# Record the verdict on-chain (anyone may; costs a small fee)
stellar contract invoke --network testnet --source <your identity> \\
  --id ${C.crosscheck} -- refresh --asset '{"Other":"BTC"}'`;

const ts = `// Typed client generated from the deployed contract: packages/crosscheck-client in the repository
import { Client, networks } from "crosscheck-client";

const crosscheck = new Client({ ...networks.testnet, rpcUrl: "https://soroban-testnet.stellar.org", publicKey: "<any G address>" });
const { result } = await crosscheck.check({ asset: { tag: "Other", values: ["BTC"] } });
// result.verdict: 0 agree, 1 too few fresh, 2 no majority; result.readings: every source's price and status`;

const js = `import { rpc, Contract, TransactionBuilder, Account, Networks, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";

const server = new rpc.Server("https://soroban-testnet.stellar.org");
const crosscheck = new Contract("${C.crosscheck}");
const btc = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), xdr.ScVal.scvSymbol("BTC")]);

const tx = new TransactionBuilder(new Account("<any G address>", "0"), { fee: "100", networkPassphrase: Networks.TESTNET })
  .addOperation(crosscheck.call("lastprice", btc)).setTimeout(30).build();
const sim = await server.simulateTransaction(tx);
const price = scValToNative(sim.result.retval); // { price, timestamp }, or undefined when no majority of fresh sources agrees`;

const blend = `# A Blend v2 pool takes its oracle at creation. Point it at Crosscheck:
stellar contract invoke --network testnet --source <admin> --id <Blend pool factory> -- deploy \\
  --admin <admin> --name "My pool" --salt <32 bytes> \\
  --oracle ${C.crosscheck} \\
  --backstop_take_rate 1000000 --max_positions 4 --min_collateral 0`;

export default function Integrate() {
  return (
    <div className="wrap">
      <div className="page-hero">
        <div className="eyebrow">Use Crosscheck</div>
        <h1>A drop-in <em>price source.</em></h1>
        <p className="lead">
          Crosscheck answers the standard oracle interface (SEP-40), so anything that reads one oracle can read Crosscheck instead:
          the pool gets the median of the sources that agree, or no price at all.
        </p>
      </div>

      <section style={{ paddingTop: 10 }}>
        <div className="grid g2">
          <div className="panel pad">
            <h3>Interface</h3>
            <table className="addr" style={{ marginTop: 10 }}>
              <tbody>
                <tr><td><code>lastprice(asset)</code></td><td>Median of the fresh sources that agree (a majority, at least the minimum), else none (SEP-40)</td></tr>
                <tr><td><code>base()</code>, <code>decimals()</code>, <code>assets()</code></td><td>USD base, 7 decimals, the configured assets (SEP-40)</td></tr>
                <tr><td><code>check(asset)</code></td><td>Every source's price, age and status (fresh, stale, missing, invalid, outvoted), plus the verdict</td></tr>
                <tr><td><code>refresh(asset)</code></td><td>Records the verdict on-chain; anyone may call</td></tr>
                <tr><td><code>feed(asset)</code>, <code>pending(asset)</code></td><td>Current settings, and any change waiting in the timelock</td></tr>
                <tr><td><code>queue_set_feed</code> → <code>apply</code></td><td>Admin queues; anyone applies after 1 hour</td></tr>
              </tbody>
            </table>
          </div>
          <div className="panel pad">
            <h3>Testnet addresses</h3>
            <table className="addr" style={{ marginTop: 10 }}>
              <tbody>
                {[
                  ["Crosscheck", C.crosscheck],
                  ["Blend pool \"Crosschecked\"", C.pool],
                  ["Chainlink adapter", C.chainlinkAdapter],
                  ["RedStone adapter", C.redstoneAdapter],
                  ["Reflector (external)", C.reflector],
                ].map(([k, v]) => (
                  <tr key={k}><td>{k}</td><td><a href={explorerContract(v)} target="_blank" rel="noreferrer"><code>{v}</code></a></td></tr>
                ))}
                <tr><td>Stellar Registry name</td><td><code>unverified/crosscheck</code></td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section style={{ paddingTop: 0 }}>
        <div className="stack">
          <h3>Read it from the command line</h3>
          <pre className="code">{cli}</pre>
          <h3 style={{ paddingTop: 12 }}>Read it from TypeScript</h3>
          <pre className="code">{ts}</pre>
          <p className="faint small">Run the example in the repository: <code>cd packages/crosscheck-client &amp;&amp; npm install &amp;&amp; npm run example -- ETH</code>.</p>
          <h3 style={{ paddingTop: 12 }}>Or with the plain Stellar SDK</h3>
          <pre className="code">{js}</pre>
          <h3 style={{ paddingTop: 12 }}>Price a Blend pool with it</h3>
          <p className="small">The easiest way: <a href="#/launch">Launch a protected pool</a> deploys your own Crosscheck and a Blend pool priced by it, from your wallet. By hand:</p>
          <pre className="code">{blend}</pre>
          <p className="faint small">Blend's testnet pool factory: <code>{C.poolFactory}</code>. Argument names come from its own interface: <code>stellar contract info interface --network testnet --id {C.poolFactory}</code>.</p>
          <h3 style={{ paddingTop: 12 }}>For AI agents</h3>
          <p className="small">
            <a href="llms.txt" target="_blank" rel="noreferrer">llms.txt</a> summarises Crosscheck for language models, and{" "}
            <a href="skill.md" target="_blank" rel="noreferrer">skill.md</a> gives an agent step-by-step instructions to read prices or price a pool with it.
          </p>
        </div>
      </section>

      <section style={{ paddingTop: 0 }}>
        <div className="grid g3">
          <div className="card"><h3>Feed settings</h3><p>Per asset: up to 5 sources, each with its own maximum age; a minimum number that must agree; a maximum gap from the price (default 2%; with two sources that means up to about 4% between them); an optional hold of the last agreed price (up to 1 hour).</p></div>
          <div className="card"><h3>What it doesn't do</h3><p>It can't make a thin market deep. If every source is wrong in the same way, they agree. Crosscheck outvotes a minority of bad or stale feeds; it can't outvote a majority that is wrong the same way.</p></div>
          <div className="card"><h3>Status</h3><p>Testnet only, not audited. Contracts, tests, deploy scripts and the evidence record are open source: <a href={REPO} target="_blank" rel="noreferrer">github.com/0xaje/CrossCheck</a>.</p></div>
        </div>
      </section>
    </div>
  );
}
