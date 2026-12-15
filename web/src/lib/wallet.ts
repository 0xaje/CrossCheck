// Wallet connection through Stellar Wallets Kit (Varial/Freighter, xBull, Lobstr, Albedo, Hana and more).
import { StellarWalletsKit, Networks, SwkAppDarkTheme } from "@creit.tech/stellar-wallets-kit";
import { defaultModules } from "@creit.tech/stellar-wallets-kit/modules/utils";
import { useSyncExternalStore } from "react";
import { NETWORK } from "./config";

let started = false;
function start() {
  if (started) return;
  StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET, theme: SwkAppDarkTheme });
  started = true;
}

type State = { address: string | null; wrongNetwork: boolean };
let state: State = { address: localStorage.getItem("cc.address"), wrongNetwork: false };
const subs = new Set<() => void>();
const set = (s: Partial<State>) => { state = { ...state, ...s }; subs.forEach((f) => f()); };

export function useWallet() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
}

export async function connect() {
  start();
  const { address } = await StellarWalletsKit.authModal();
  localStorage.setItem("cc.address", address);
  set({ address });
  try {
    const n = await StellarWalletsKit.getNetwork();
    set({ wrongNetwork: n.networkPassphrase !== NETWORK.passphrase });
  } catch { /* some wallets don't report their network */ }
  return address;
}

export async function disconnect() {
  try { start(); await StellarWalletsKit.disconnect(); } catch { /* already disconnected */ }
  localStorage.removeItem("cc.address");
  set({ address: null, wrongNetwork: false });
}

/** Asks the visitor's wallet to sign. The kit never sees a secret key. */
export async function sign(xdr: string): Promise<string> {
  start();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
    networkPassphrase: NETWORK.passphrase,
    address: state.address ?? undefined,
  });
  return signedTxXdr;
}

export const short = (g: string) => `${g.slice(0, 4)}…${g.slice(-4)}`;
