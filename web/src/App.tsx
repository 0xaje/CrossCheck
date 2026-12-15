import type React from "react";
import { useEffect, useState } from "react";
import Home from "./pages/Home";
import Attack from "./pages/Attack";
import Evidence from "./pages/Evidence";
import Integrate from "./pages/Integrate";
import CheckPool from "./pages/CheckPool";
import { REPO } from "./lib/config";
import { connect, short, useWallet } from "./lib/wallet";

const ROUTES: Record<string, { title: string; el: () => React.JSX.Element }> = {
  "": { title: "Home", el: Home },
  attack: { title: "Try the attack", el: Attack },
  check: { title: "Check a pool", el: CheckPool },
  evidence: { title: "Evidence", el: Evidence },
  integrate: { title: "Integrate", el: Integrate },
};
const route = () => window.location.hash.replace(/^#\/?/, "").split(/[/?]/)[0];

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--panel-2)" stroke="var(--line-2)" />
      <path d="M6 9 L16 16 M6 16 L16 16 M6 23 L16 16" stroke="var(--agree)" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="16" r="3.2" fill="var(--agree)" />
      <path d="M19.5 16.5 l2.6 2.6 l5-6" fill="none" stroke="var(--text)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function App() {
  const [r, setR] = useState(route());
  const { address } = useWallet();
  useEffect(() => {
    const on = () => { setR(route()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const page = ROUTES[r] ?? ROUTES[""];
  useEffect(() => { document.title = r ? `${page.title} · Crosscheck` : "Crosscheck: lending pools only lend when prices agree"; }, [r, page]);
  const Page = page.el;

  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="brand" href="#/"><Logo /> Crosscheck</a>
          <nav className="nav">
            {Object.entries(ROUTES).filter(([k]) => k).map(([k, v]) => (
              <a key={k} href={`#/${k}`} className={r === k ? "on" : ""}>{v.title}</a>
            ))}
          </nav>
          <span className="net hide-s">Testnet</span>
          {address
            ? <a className="btn small ghost mono hide-s" href="#/attack">{short(address)}</a>
            : <button className="btn small hide-s" onClick={() => connect().catch(() => {})}>Connect</button>}
        </div>
      </header>
      <main><Page /></main>
      <footer>
        <div className="wrap row spread">
          <div className="row"><Logo size={20} /><span>Crosscheck · testnet, not audited</span></div>
          <div className="row">
            <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
            <a href={`${REPO}/blob/main/docs/EVIDENCE.md`} target="_blank" rel="noreferrer">Evidence record</a>
            <span>Built on Stellar</span>
          </div>
        </div>
      </footer>
    </>
  );
}
