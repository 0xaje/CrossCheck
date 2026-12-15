// The one place to connect and disconnect a wallet: the top bar, on every page and every screen size.
// One click connects; when connected, one click disconnects (the button says so on hover).
import { useState } from "react";
import { connect, disconnect, short, useWallet } from "../lib/wallet";

export function WalletButton() {
  const { address, wrongNetwork } = useWallet();
  const [err, setErr] = useState<string | null>(null);

  if (!address) {
    return (
      <div className="wallet">
        <button className="btn small primary" onClick={() => { setErr(null); connect().catch((e) => {
          const m = String(e?.message ?? e);
          if (!/closed|cancel|reject/i.test(m)) setErr(m); // closing the wallet list is not an error
        }); }}>Connect wallet</button>
        {err && <div className="wallet-menu" role="alert"><div className="note no small">{err}</div></div>}
      </div>
    );
  }
  return (
    <div className="wallet">
      <button className="btn small ghost mono wallet-on" onClick={() => disconnect()}
        title={`Connected${wrongNetwork ? " (not on Testnet)" : ""}: ${address}. Click to disconnect.`}
        aria-label={`Disconnect wallet ${short(address)}`}>
        <i className={`dot ${wrongNetwork ? "no" : "ok"}`} aria-hidden="true" />
        <span className="addr">{short(address)}</span><span className="off">Disconnect</span>
      </button>
    </div>
  );
}
