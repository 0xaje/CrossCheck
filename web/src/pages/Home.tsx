// Home. Every number here is either read live from testnet or links to the transaction that proves it.
import Ticket, { Receipt, Stamp } from "../components/Ticket";
import { C, CONTRACT_TESTS, REPO, explorerTx } from "../lib/config";
import facts from "../generated/facts.json";
import { SourceBadge } from "../components/VerifiedSource";
import { EVIDENCE } from "../lib/evidence";
import { useLedger } from "../lib/live";

// The attack against the v3 demo, 15 Dec 2026 (docs/EVIDENCE.md)
const ATTACK = {
  move: "6a1d11230b0deb043058b3bfd733b3962f1a1eff6130c89036167415fefe64d1",
  lent: "47f2317f5c594a26e2ab8939fd90e03ee447d1986991b5f2f92f4f07c21dc542",
  verdict: "6649527bee42f7473fc9d523f1307b4d9780ab01d4a69551e3b5fbbd0002905e",
  refused: "30520afdbdcce4e53188ab6e64a1ac82737dbedafc4411bf49de3d9b21f64502",
  honest: "a14bc82ec5fab1e0fdf9aec85f2b004cab5b76cddbae49f720a6452551c02e87",
};
const SAFETY = {
  queued: "39a17a8f0067b3f34b4597550c992bfa3fcdc3ef91051be409f82f88a0e1f48f",
  early: "c8b8d6d28fcbbd127c88136644951fea6593d27b5fed06ff6fe10e07e9fc4cbe",
  applied: "d4d13a83c4eb01c9156bb9fffc4ad4dce8ba3efc0e8f0ec550da88e42d54ec71",
};
const tx = (h: string) => <a href={explorerTx(h)} target="_blank" rel="noreferrer">{h.slice(0, 8)}…</a>;
const Arrow = () => <span className="arr" aria-hidden="true">→</span>;

export default function Home() {
  const ledger = useLedger();
  const all = EVIDENCE.flatMap((g) => g.items);

  return (
    <>
      {/* ---------- hero ---------- */}
      <div className="ruled">
        <div className="wrap hero">
          <div className="hero-grid">
            <div>
              <span className="badge"><b>Live</b>Multi-source prices for Stellar lending pools</span>
              <h1>Lend only when<br />prices <em>agree.</em></h1>
              <p className="lead">
                A lending pool trusts one price feed with every loan. Push that feed, and a fake price becomes a real loan.
                Crosscheck asks Reflector, RedStone and Chainlink together, and gives the pool a price only when they are fresh and agree.
              </p>
              <div className="ctas">
                <a className="btn primary" href="#/attack">Try the attack <Arrow /></a>
                <a className="btn" href="#/check">Check a pool</a>
              </div>
              <div className="facts"><span>3 sources</span><span>2% agreement band</span><span>0 code changes in a Blend pool</span></div>
            </div>

            <div className="stage">
              <Ticket initial="btc" />
              <Receipt
                hash={ATTACK.refused} expect="failed" title="15 Dec 2026"
                lines={[["Asked to borrow", "3,000 tUSDC"], ["Collateral", "500 tXLM ≈ $59"], ["Demo feed", "moved 100×, outvoted"], ["Price used", "$0.118, honest"]]}
              />
            </div>
          </div>
        </div>
      </div>

      {/* ---------- every claim, scrolling ---------- */}
      <div className="marquee" aria-label="Transactions behind the claims on this site">
        <div className="track">
          {[...all, ...all].map((e, i) => (
            <a key={i} className="mq" href={explorerTx(e.hash)} target="_blank" rel="noreferrer" tabIndex={i < all.length ? 0 : -1} aria-hidden={i >= all.length}>
              <span className={`m ${e.expect === "failed" ? "no" : "ok"}`}>{e.expect === "failed" ? "✕" : "✓"}</span>
              {e.what.length > 64 ? `${e.what.slice(0, 62)}…` : e.what}
              <span className="h">{e.hash.slice(0, 6)}</span>
            </a>
          ))}
        </div>
      </div>
      <p className="caption">{all.length} testnet transactions behind the claims on this site. Each is checked against the ledger on the <a href="#/evidence">Evidence</a> page.</p>

      {/* ---------- numbers ---------- */}
      <div className="wrap reveal" style={{ paddingTop: 72 }}>
        <div className="stats">
          <div><div className="l"><i className="ping" />Testnet ledger, now</div><div className="v">{ledger ? ledger.toLocaleString() : "·······"}</div></div>
          <div><div className="l">independent price sources</div><div className="v">3</div></div>
          <div><div className="l">testnet transactions archived as evidence</div><div className="v">{facts.evidenceTransactions}</div></div>
          <div><div className="l">contract tests passing</div><div className="v">{CONTRACT_TESTS}</div></div>
        </div>
        <p className="stats-note">Ledger read live from Stellar RPC. Transactions listed in <a href={`${REPO}/blob/main/docs/EVIDENCE.md`} target="_blank" rel="noreferrer">docs/EVIDENCE.md</a> and archived with their signatures; tests run with <code>cargo test</code>, including attacks on Blend v2's own release contracts.</p>
        <div style={{ marginTop: 14 }}><SourceBadge /></div>
      </div>

      {/* ---------- why ---------- */}
      <section className="wrap">
        <div className="sec-head reveal">
          <div>
            <span className="eyebrow">Why this exists</span>
            <h2>One price feed is<br />one point of <em className="no">failure.</em></h2>
          </div>
          <p>A pool can only be as honest as the number it is given. Most pools are given one.</p>
        </div>
        <div className="lrows">
          {[
            ["Thin markets move.", "A source that reads one market can be pushed by trading in that market. Feeds also stall, and a stale price can look like a fresh one."],
            ["The pool believes it.", "Collateral is valued at whatever the feed says. Inflate the price 100× and the pool lends against value that isn't there."],
            ["A second opinion is already on-chain.", "Reflector, RedStone and Chainlink all publish prices on Stellar. Crosscheck reads all of them in the same call."],
          ].map(([t, d], i) => (
            <div className="lrow reveal" key={t}><span className="ln">line {String(i + 1).padStart(3, "0")}</span><h3>{t}</h3><p>{d}</p></div>
          ))}
        </div>
      </section>

      {/* ---------- how ---------- */}
      <section className="band">
        <div className="wrap">
          <div className="sec-head reveal">
            <div>
              <span className="eyebrow">How it works</span>
              <h2>Ask. Compare. <em>Lend.</em></h2>
            </div>
            <p>Crosscheck speaks SEP-40, the same interface as a single oracle. A Blend pool just uses its address.</p>
          </div>
          <div className="how">
            <div className="how-card reveal">
              <div className="vis ruled">
                <div className="mini">
                  {["Reflector", "RedStone", "Chainlink"].map((n) => <div className="r s0" key={n}><span className="sdot" />{n}<span className="q">asked</span></div>)}
                </div>
              </div>
              <div className="txt"><div className="n">1</div><h3>Ask every source</h3><p>All three are read in the same call. A source that errors or has no price simply counts as missing.</p></div>
            </div>
            <div className="how-card reveal">
              <div className="vis ruled">
                <div className="rule-list"><div>Each price younger than its max age</div><div>A majority of fresh prices within 2%</div><div>At least 2 of them</div></div>
              </div>
              <div className="txt"><div className="n">2</div><h3>Compare them</h3><p>Stale prices are dropped. A majority of what is left must agree within 2%. A source outside that band is outvoted and named.</p></div>
            </div>
            <div className="how-card reveal">
              <div className="vis ruled">
                <div className="code-chip">
                  <div><span className="k">lastprice(</span>BTC<span className="k">)</span></div>
                  <div className="g">→ median of 3 sources</div>
                  <div style={{ marginTop: 8 }}><span className="k">lastprice(</span>tXLM, 1 of 3 moved<span className="k">)</span></div>
                  <div className="g">→ honest price · moved feed outvoted</div>
                  <div style={{ marginTop: 8 }}><span className="k">lastprice(</span>1 against 1<span className="k">)</span></div>
                  <div className="r">→ none · the pool refuses</div>
                </div>
              </div>
              <div className="txt"><div className="n">3</div><h3>Then lend</h3><p>The pool gets the median of the sources that agree. With no majority, it gets no price, and a Blend pool won't lend without one.</p></div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- the replay ---------- */}
      <section className="wrap">
        <div className="sec-head reveal">
          <div>
            <span className="eyebrow">The attack, on the ledger</span>
            <h2>Move the price 100×.<br /><em>Watch who lends.</em></h2>
          </div>
          <p>Two demo pools built from Blend v2's own contracts. Same collateral, same 3,000 tUSDC borrow. Recorded on testnet on 15 Dec 2026.</p>
        </div>
        <div className="duel">
          <div className="side-card bad reveal">
            <Stamp tone="refuse" label="ONE SOURCE · ONE SOURCE · ONE SOURCE · " size={84} />
            <span className="kicker">Pool priced by one feed</span>
            <div className="big">Lent 3,000.</div>
            <p>It believed the moved price, valued about $59 of tXLM as $5,900, and lent 3,000 tUSDC that won't come back.</p>
            <div className="gap" />
            <Receipt inline hash={ATTACK.lent} expect="success" title="Borrow · single-source pool" lines={[["Borrowed", "3,000 tUSDC"], ["Collateral really worth", "≈ $59"]]} />
          </div>
          <div className="side-card good reveal">
            <Stamp tone="agree" label="CROSSCHECKED · CROSSCHECKED · " size={84} />
            <span className="kicker">Pool priced by Crosscheck</span>
            <div className="big">Refused.</div>
            <p>Reflector and RedStone still said $0.118, so Crosscheck outvoted the moved feed. The pool saw $59 of collateral and refused. It never paused: an honest borrow went through during the attack.</p>
            <div className="gap" />
            <Receipt inline hash={ATTACK.refused} expect="failed" title="15 Dec 2026" lines={[["Borrowed", "nothing"], ["Price used", "$0.118, honest"]]} />
          </div>
        </div>
        <div className="timeline reveal">
          {[
            ["1 · Move", "Demo price $0.1182 → $11.82", ATTACK.move],
            ["2 · Verdict", "Moved feed outvoted, 2 of 3 agree", ATTACK.verdict],
            ["3 · Refusal", "Crosschecked 3,000 borrow fails", ATTACK.refused],
            ["4 · No pause", "Honest 20 tUSDC borrow is lent", ATTACK.honest],
          ].map(([k, t, h]) => (
            <a key={h} href={explorerTx(h)} target="_blank" rel="noreferrer"><div className="k">{k}</div><div className="t">{t}</div><div className="h">{h.slice(0, 10)}… ↗</div></a>
          ))}
        </div>
        <div className="row reveal" style={{ marginTop: 28 }}>
          <a className="btn mint" href="#/attack">Run it with your own wallet <Arrow /></a>
          <span className="dim">Test tokens from our faucet. Ten steps, each a transaction you sign.</span>
        </div>
      </section>

      {/* ---------- safety: the one-hour lock, as it happened on testnet ---------- */}
      <section className="band ruled">
        <div className="wrap">
          <div className="sec-head reveal">
            <div>
              <span className="eyebrow">Built to be trusted</span>
              <h2>Rules nobody<br />can bend <em>quietly.</em></h2>
            </div>
            <p>The admin can change which sources a price uses, but only in public, and only after an hour that anyone can watch. Here is one change, step by step, on testnet.</p>
          </div>
          <div className="lock reveal">
            <div className="pt ok"><div className="node">1</div><div className="k">Queued</div><h3>Admin proposes a new source for BTC</h3><p>Visible on-chain at once, with the time it unlocks.</p>{tx(SAFETY.queued)}</div>
            <div className="pt"><div className="node">2</div><div className="k">3,600 seconds</div><h3>Everyone can see it coming</h3><p>Pools and their users have an hour to react before anything changes.</p></div>
            <div className="pt no"><div className="node">✕</div><div className="k">Too early</div><h3>Applying it early is refused</h3><p>The ledger records error #6, StillLocked.</p>{tx(SAFETY.early)}</div>
            <div className="pt ok"><div className="node">✓</div><div className="k">Unlocked</div><h3>Anyone can apply it</h3><p>After the hour, a non-admin account finished the change.</p>{tx(SAFETY.applied)}</div>
          </div>
          <div className="lock-notes reveal">
            <span>Admin hand-over waits for the new admin to accept</span>
            <span>No price without a majority that agrees</span>
            <span>A held price is always an agreed one, for at most an hour</span>
          </div>
        </div>
      </section>

      {/* ---------- developers ---------- */}
      <section className="wrap">
        <div className="split">
          <div className="reveal">
            <div className="term">
              <div className="term-bar"><i /><i /><i /><span>terminal · testnet</span></div>
              <pre>
                <span className="c"># Live verdict for BTC. Free: nothing is sent.</span>{"\n"}
                stellar contract invoke --network testnet --send no \{"\n"}
                {"  "}--id {C.crosscheck.slice(0, 12)}… \{"\n"}
                {"  "}-- check --asset <span className="s">{`'{"Other":"BTC"}'`}</span>{"\n\n"}
                <span className="c"># Price a Blend pool with it:</span>{"\n"}
                … -- deploy --oracle <span className="s">{C.crosscheck.slice(0, 12)}…</span>
              </pre>
            </div>
            <div className="mini-stats">
              <div><b>SEP-40</b><span>the standard oracle interface</span></div>
              <div><b>1</b><span>address to set in a pool</span></div>
              <div><b>0</b><span>code changes to Blend</span></div>
            </div>
          </div>
          <div className="reveal">
            <span className="eyebrow">For pool builders</span>
            <h2 style={{ marginTop: 22 }}>Your pool already<br /><em>speaks it.</em></h2>
            <p className="lead">Anything that reads one SEP-40 oracle can read Crosscheck instead. Our testnet Blend pool is priced this way, on Blend's release contracts, unmodified. Or launch your own, with your own Crosscheck, from your wallet.</p>
            <div className="ctas">
              <a className="btn primary" href="#/launch">Launch a protected pool <Arrow /></a>
              <a className="btn" href="#/developers">Developer docs</a>
              <a className="btn" href={REPO} target="_blank" rel="noreferrer">Source on GitHub ↗</a>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- check a pool ---------- */}
      <section className="band">
        <div className="wrap split">
          <div className="reveal">
            <span className="eyebrow">Check a pool · mainnet, read-only</span>
            <h2 style={{ marginTop: 22 }}>Is your pool<br /><em>crosschecked?</em></h2>
          </div>
          <div className="reveal">
            <p className="lead" style={{ marginTop: 0 }}>
              Paste any Blend v2 pool. We read where each asset's price comes from, ask independent oracles for a second opinion,
              and measure how much of the collateral the Stellar DEX could absorb. Live from mainnet. Nothing is signed.
            </p>
            <div className="ctas"><a className="btn primary" href="#/check">Check a pool <Arrow /></a></div>
          </div>
        </div>
      </section>

      {/* ---------- faq ---------- */}
      <section className="wrap">
        <div className="faq">
          <div className="reveal">
            <span className="eyebrow">Questions</span>
            <h2 style={{ marginTop: 22 }}>The fine print,<br /><em>plainly.</em></h2>
          </div>
          <div className="reveal">
            {[
              ["Does a pool need code changes?", "No. Crosscheck answers SEP-40, the interface Blend pools already read. You give the pool Crosscheck's address as its oracle when you create it."],
              ["What happens when one source is manipulated?", "The other two outvote it. The pool keeps the honest price and keeps working, liquidations included, so a single thin market can neither inflate collateral nor freeze the pool. On testnet the moved feed was outvoted, the 3,000 borrow failed on the ledger, and an honest borrow went through during the attack."],
              ["And when there is no majority?", "With one source against one (say, the third is stale), Crosscheck returns no price. A Blend pool can't value the collateral, so it refuses to lend until the sources agree again."],
              ["What if one source goes down?", "It counts as missing. With 2 of 3 still fresh and in agreement, the pool keeps working. With fewer, there is no price."],
              ["Can the admin switch sources?", "Only through a public timelock: a change waits one hour on-chain before anyone can apply it, so pools and their users see it coming."],
              ["What doesn't it protect against?", "If every source is wrong in the same way, they agree. Crosscheck stops a minority of bad or stale feeds, not a majority failing the same way, and it can't make a thin market deep."],
              ["Is it on mainnet?", "Not yet. Crosscheck runs on Stellar testnet and is not audited. Mainnet is on the roadmap. Check a pool reads mainnet, read-only."],
            ].map(([q, a], i) => (
              <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- closing ---------- */}
      <div className="closing ruled band">
        <div className="wrap">
          <span className="eyebrow reveal">Lending pools on Stellar</span>
          <h2 className="reveal" style={{ marginTop: 24 }}>No agreement,<br /><em>no loan.</em></h2>
          <div className="row-end reveal">
            <p className="lead" style={{ marginTop: 0 }}>Watch it refuse a manipulated price, with your own wallet, on testnet.</p>
            <div className="ctas" style={{ marginTop: 0 }}>
              <a className="btn mint" href="#/attack">Try the attack <Arrow /></a>
              <a className="btn" href="#/evidence">See the evidence</a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
