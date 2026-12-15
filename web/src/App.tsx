import type React from "react";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import Home from "./pages/Home";
// Other pages load on first visit, so the home page doesn't wait for the wallet kit and pool-checking code.
const Attack = lazy(() => import("./pages/Attack"));
const CheckPool = lazy(() => import("./pages/CheckPool"));
const Launch = lazy(() => import("./pages/Launch"));
const Evidence = lazy(() => import("./pages/Evidence"));
const Developers = lazy(() => import("./pages/Developers"));
import { C, REPO, explorerContract } from "./lib/config";
import { useLedger } from "./lib/live";
import { connect, short, useWallet } from "./lib/wallet";

const ROUTES: Record<string, { title: string; el: React.ComponentType }> = {
  "": { title: "Home", el: Home },
  attack: { title: "Try the attack", el: Attack },
  check: { title: "Check a pool", el: CheckPool },
  launch: { title: "Launch a pool", el: Launch },
  evidence: { title: "Evidence", el: Evidence },
  developers: { title: "Developers", el: Developers },
  integrate: { title: "Developers", el: Developers }, // old links keep working
};
const route = () => window.location.hash.replace(/^#\/?/, "").split(/[/?]/)[0];

/** Our mark, "Overlap": three price sources, and the point where all three agree. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <g fill="none" stroke="var(--ink)" strokeWidth="1.7">
        <circle cx="12.5" cy="13" r="6.5" /><circle cx="19.5" cy="13" r="6.5" /><circle cx="16" cy="19" r="6.5" />
      </g>
      <circle cx="16" cy="15" r="2.3" fill="var(--agree)" />
    </svg>
  );
}

type Theme = "dark" | "light";
function useTheme(): [Theme, () => void] {
  const [t, setT] = useState<Theme>(() => (localStorage.getItem("cc.theme") as Theme) || "dark");
  useEffect(() => { document.documentElement.dataset.theme = t; localStorage.setItem("cc.theme", t); }, [t]);
  return [t, () => setT((x) => (x === "dark" ? "light" : "dark"))];
}

/** Fades sections in as they scroll into view. Re-scans after every page change. */
function useReveal(key: string) {
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>(".reveal:not(.in)");
    if (!("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [key]);
}

export default function App() {
  const [r, setR] = useState(route());
  const [scrolled, setScrolled] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const { address } = useWallet();
  const ledger = useLedger(8000);
  useEffect(() => {
    const on = () => { moved.current = true; setR(route()); window.scrollTo(0, 0); };
    const sc = () => setScrolled(window.scrollY > 8);
    window.addEventListener("hashchange", on);
    window.addEventListener("scroll", sc, { passive: true });
    return () => { window.removeEventListener("hashchange", on); window.removeEventListener("scroll", sc); };
  }, []);
  const page = ROUTES[r] ?? ROUTES[""];
  // After a page change, move keyboard and screen-reader focus to the new page's heading (once it has loaded).
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    let tries = 0, timer = 0;
    const find = () => {
      // While a page loads, React keeps the previous one mounted but hidden: wait for a visible heading.
      const h = [...document.querySelectorAll<HTMLElement>("main h1")].find((x) => x.getClientRects().length > 0);
      if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } else if (tries++ < 100) timer = window.setTimeout(find, 50);
    };
    timer = window.setTimeout(find, 0);
    return () => clearTimeout(timer);
  }, [r]);
  const skip = () => { const m = document.getElementById("main"); m?.focus(); m?.scrollIntoView(); };
  useEffect(() => { document.title = r ? `${page.title} · Crosscheck` : "Crosscheck: lending pools only lend when prices agree"; }, [r, page]);
  useReveal(r);
  const Page = page.el;

  return (
    <>
      <button className="skip" onClick={skip}>Skip to content</button>
      <header className={`top ${scrolled ? "scrolled" : ""}`}>
        <div className="wrap">
          <a className="brand" href="#/"><Logo /> crosscheck</a>
          <div className="nav-wrap">
            <nav className="nav" aria-label="Main">
              {Object.entries(ROUTES).filter(([k]) => k && k !== "integrate").map(([k, v]) => (
                <a key={k} href={`#/${k}`} className={r === k || (k === "developers" && r === "integrate") ? "on" : ""} aria-current={r === k ? "page" : undefined}>{v.title}</a>
              ))}
              <span className="nav-ledger" title="Every number on this site is read live from Stellar testnet">
                <i className="ping" />{ledger ? `testnet · ${ledger.toLocaleString()}` : "testnet"}
              </span>
            </nav>
          </div>
          <div className="top-right">
            <button className="iconbtn" onClick={toggleTheme} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>
              {theme === "dark"
                ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
                : <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>}
            </button>
            {address
              ? <a className="btn small ghost mono hide-s" href="#/attack">{short(address)}</a>
              : <button className="btn small primary hide-s" onClick={() => connect().catch(() => {})}>Connect</button>}
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1}><Suspense fallback={<div className="wrap" style={{ padding: "120px 0", textAlign: "center" }}><span className="spin" /></div>}><Page /></Suspense></main>

      <footer className="foot">
        <div className="wrap">
          <div className="foot-grid">
            <div>
              <a className="brand" href="#/"><Logo size={34} /> crosscheck</a>
              <p style={{ marginTop: 16, maxWidth: 300 }}>Lending pools only lend when prices agree. A multi-source price check for Stellar lending pools.</p>
            </div>
            <div>
              <h4>Product</h4>
              <ul>
                <li><a href="#/attack">Try the attack</a></li>
                <li><a href="#/check">Check a pool</a></li>
                <li><a href="#/launch">Launch a protected pool</a></li>
                <li><a href="#/evidence">Evidence</a></li>
              </ul>
            </div>
            <div>
              <h4>Developers</h4>
              <ul>
                <li><a href="#/developers">Developers</a></li>
                <li><a href={REPO} target="_blank" rel="noreferrer">Source on GitHub</a></li>
                <li><a href={explorerContract(C.crosscheck)} target="_blank" rel="noreferrer">Contract on explorer</a></li>
              </ul>
            </div>
            <div>
              <h4>Records</h4>
              <ul>
                <li><a href={`${REPO}/blob/main/docs/EVIDENCE.md`} target="_blank" rel="noreferrer">Evidence record</a></li>
                <li><a href={`${REPO}/blob/main/README.md`} target="_blank" rel="noreferrer">README</a></li>
                <li><span className="mono small">unverified/crosscheck</span></li>
              </ul>
            </div>
          </div>
          <div className="legal">
            <p>Testnet only. Not audited. Test tokens have no value; nothing here is financial advice.
              “Stellar” is a trademark of the Stellar Development Foundation. This is independent software, not affiliated with, sponsored or endorsed by the Stellar Development Foundation.</p>
            <div className="row"><span>Crosscheck · open source</span><span>Built on Stellar</span></div>
          </div>
        </div>
        <div className="wrap">
          <div className="tail" aria-label="Live ledger">
            <span>*** end of record ***</span>
            <b>{ledger ? `ledger ${ledger.toLocaleString()}` : "ledger …"}</b>
            <span>read live from Stellar testnet · {new Date().toUTCString().slice(5, 22)} UTC</span>
          </div>
        </div>
      </footer>
    </>
  );
}
