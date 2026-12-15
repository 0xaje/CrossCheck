// The one place to connect and disconnect a wallet: the top bar, on every page and every screen size.
import { useEffect, useRef, useState } from "react";
import { explorerAccount } from "../lib/config";
import { connect, disconnect, short, useWallet } from "../lib/wallet";

export function WalletButton() {
  const { address, wrongNetwork } = useWallet();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Close the menu on a click outside it or on Escape.
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", click); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", click); document.removeEventListener("keydown", key); };
  }, [open]);

  if (!address) {
    return (
      <div className="wallet" ref={box}>
        <button className="btn small primary" onClick={() => { setErr(null); connect().catch((e) => {
          const m = String(e?.message ?? e);
          if (!/closed|cancel|reject/i.test(m)) setErr(m); // closing the wallet list is not an error
        }); }}>Connect wallet</button>
        {err && <div className="wallet-menu" role="alert"><div className="note no small">{err}</div></div>}
      </div>
    );
  }
  return (
    <div className="wallet" ref={box}>
      <button className={`btn small ghost mono ${wrongNetwork ? "warn" : ""}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <i className={`dot ${wrongNetwork ? "no" : "ok"}`} aria-hidden="true" />{short(address)} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="wallet-menu" role="menu">
          <div className="small faint">{wrongNetwork ? "Connected, but not on Testnet" : "Connected on Testnet"}</div>
          <div className="mono small" style={{ wordBreak: "break-all" }}>{address}</div>
          <a role="menuitem" className="btn small ghost" href={explorerAccount(address)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>View on explorer ↗</a>
          <button role="menuitem" className="btn small" onClick={() => { setOpen(false); disconnect(); }}>Disconnect</button>
        </div>
      )}
    </div>
  );
}
