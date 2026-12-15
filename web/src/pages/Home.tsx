import SourceFlow from "../components/SourceFlow";
import { REPO } from "../lib/config";

export default function Home() {
  return (
    <>
      <div className="wrap hero">
        <div className="eyebrow">Multi-source price check for Stellar lending pools</div>
        <h1 style={{ marginTop: 14, maxWidth: 860 }}>Lending pools only lend when prices agree.</h1>
        <p className="lead">
          A lending pool trusts its price feed with every loan. If one feed can be pushed, a fake price becomes a real loan.
          Crosscheck asks Reflector, RedStone and Chainlink at once, and only gives the pool a price when enough of them are fresh and agree.
          Otherwise it gives no price, and the pool refuses to lend.
        </p>
        <div className="ctas">
          <a className="btn primary" href="#/attack">Try the attack yourself</a>
          <a className="btn" href="#/evidence">See the on-chain evidence</a>
        </div>
      </div>

      <div className="wrap">
        <SourceFlow />
        <p className="faint tiny" style={{ marginTop: 10 }}>
          Live from Stellar testnet. Each refresh is a free read of Crosscheck's <code>check</code> against the current ledger; nothing is signed.
          The tXLM tab is the demo feed that visitors can move in <a href="#/attack">Try the attack</a>.
        </p>
      </div>

      <section className="wrap">
        <div className="head">
          <div className="eyebrow">The problem</div>
          <h2 style={{ marginTop: 10 }}>One price source is one point of failure</h2>
          <p>Thin markets can be moved, feeds can stall, and a single bad number is enough. A pool that reads one feed lends against whatever that feed says.</p>
        </div>
        <div className="compare">
          <div className="side bad">
            <span className="pill no">Single source</span>
            <h3 style={{ marginTop: 14 }}>The price is moved 100×</h3>
            <p className="muted" style={{ marginTop: 8 }}>The pool believes it. 500 tXLM worth about $59 suddenly looks like $5,900 of collateral, and the pool lends 3,000 tUSDC that will never come back.</p>
          </div>
          <div className="side good">
            <span className="pill ok">Crosschecked</span>
            <h3 style={{ marginTop: 14 }}>The same move, checked</h3>
            <p className="muted" style={{ marginTop: 8 }}>RedStone still says $0.12. The sources are 98× apart, so Crosscheck returns no price. The pool can't value the collateral and refuses. No loan.</p>
          </div>
        </div>
        <p className="faint small" style={{ marginTop: 12 }}>Both happened on testnet, with Blend's own pool contracts. <a href="#/evidence">See the transactions.</a> Want to know how a real pool is priced today? <a href="#/check">Check a pool</a>: it reads mainnet Blend pools live, read-only.</p>
      </section>

      <section className="wrap">
        <div className="head">
          <div className="eyebrow">How it works</div>
          <h2 style={{ marginTop: 10 }}>Four checks on every price</h2>
          <p>Crosscheck speaks the same price interface as a single oracle (SEP-40), so a Blend pool uses it with no code changes.</p>
        </div>
        <div className="grid g4">
          {[
            ["1", "Ask every source", "Reflector, RedStone and Chainlink are read in the same call. A source that errors simply counts as missing."],
            ["2", "Drop stale prices", "Each source has its own maximum age, matched to how often it really updates."],
            ["3", "Require a quorum", "At least 2 of 3 must be fresh. One live source alone is never enough."],
            ["4", "Require agreement", "Every fresh price must sit within 2% of the median. Then the median is the price. Otherwise: no price."],
          ].map(([n, t, d]) => (
            <div className="card" key={n}><div className="icon">{n}</div><h3>{t}</h3><p>{d}</p></div>
          ))}
        </div>
      </section>

      <section className="wrap">
        <div className="head">
          <div className="eyebrow">Built to be trusted</div>
          <h2 style={{ marginTop: 10 }}>Rules nobody can bend quietly</h2>
        </div>
        <div className="grid g3">
          {[
            ["1-hour timelock", "Any change to a feed waits an hour in public before it can apply. Pools and users see it coming."],
            ["Two-step admin hand-over", "A new admin must accept before control moves, so a typo can't lose the contract."],
            ["Fails closed", "When sources disagree, there is no price. An optional, bounded hold keeps the last agreed price for up to an hour, never a disputed one."],
            ["Explains itself", "check shows every source's price, age and status, and the verdict. refresh records it on-chain; anyone may call it."],
            ["Open, reproducible build", "Pinned Rust and SDK versions. Rebuilding gives byte-for-byte the WASM that is deployed."],
            ["Tested against Blend", "48 tests, including attacks on Blend v2's own release contracts and 1,500 random property cases."],
          ].map(([t, d]) => (
            <div className="card" key={t}><h3>{t}</h3><p>{d}</p></div>
          ))}
        </div>
      </section>

      <section className="wrap">
        <div className="panel pad">
          <div className="grid g4">
            {[
              ["3", "independent price sources"],
              ["87", "linked testnet transactions"],
              ["48", "tests passing"],
              ["0", "code changes needed in a Blend pool"],
            ].map(([v, l]) => (
              <div className="stat" key={l}><div className="v">{v}</div><div className="l">{l}</div></div>
            ))}
          </div>
          <div className="row spread" style={{ marginTop: 22 }}>
            <p className="muted small">Testnet only. Not audited. Mainnet is on the roadmap.</p>
            <div className="row">
              <a className="btn small" href="#/integrate">Use it in a pool</a>
              <a className="btn small ghost" href={REPO} target="_blank" rel="noreferrer">Source code</a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
