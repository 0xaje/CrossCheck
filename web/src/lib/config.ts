// Every address here is deployed on Stellar testnet. Source: deployments/testnet.env.
import { Networks } from "@stellar/stellar-sdk";

export const NETWORK = {
  name: "Testnet",
  passphrase: Networks.TESTNET,
  rpcUrl: "https://soroban-testnet.stellar.org",
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbot: "https://friendbot.stellar.org",
};

export const C = {
  crosscheck: "CCOL7QQWQCWI47JY36M7NIVE26BCTCZDAUH54HGRVGVMVKLPX2K3MUG2",
  pool: "CCPFBER5JQDNGETS5YLVFPMHKP4VMNO2BOXJHHYIQXGGT3W324L734QG",
  reflector: "CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63",
  redstoneAdapter: "CAT3YOTIGO3EO4GIOUZQNEGKCG6QPGFEG4BIGVFTFIZ3FEHOU5JNJY5L",
  chainlinkAdapter: "CCGTZ374FPK5LYZDVHWPSNR2TISHCS3LYZBDRX7CPCDWTLUVWPZNB5BR",
  chainlinkProxy: "CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4",
  tUSDC: "CCG67KL77OZ35CZJ6EG6MZL4PMS4NMRNNCGV24CA2GW6JFT23UQUQB4E",
  tBTC: "CDFB4JK7QV7BL3V2V3EVIX2ZX7UYNTPALTSHALQDYQZ22Q4FFWUQJMJL",
  registry: "CDBL7MNO7UI5OAAIC67UIWKQ4P3S6RVQSFCQXUHUW6TOFCXSYRPNHY4S",
  // Demo only (Try the attack)
  tXLM: "CA5PYG7PODG2XPBA6FM2MJ6TVCFI2WO47VT6FCXRDFWMJJ656AL6F3HB",
  demoOracle: "CBPFASCBF4VS4XF7YP5SWUREPNFJXNR5W6XNFYZ2JIONHIGICIX4AKZG",
  demoCrosscheck: "CBG4CNRRZ3FC3RJ4EUEPQG3PTNE7DEI5V6CYMJEQTYF5BZUEFJ34KX22",
  demoPoolSingle: "CBI6ZK7GACH3BUJNQOHYYDKDOY7K322LNVCAHSUYXABS3NBBRH7BS4O3",
  demoPoolCrosschecked: "CCZ2RZYQMA6RWLHIUGZXHOAZOPQV4WZQPQ6Z72BUCJDDMY4LHOW45ECI",
  faucet: "CBHVLFMHSIDMZOPULUSBIBN4D6VZJDPXDPZKK4TTQZGSDY7HWCVEW5IE",
  // Launch a protected pool: Blend v2 on testnet (same release code as Blend's own deployment) and a faucet for backstop tokens
  poolFactory: "CABD46GGJFX2ZOAO5XCAL6PTGUGLX42IX5QQIUDCFZHZDJALL3IL4P66",
  backstop: "CBZVZOMPK5632BSNTWJDQGZ7TS2HHP3N4DDR5UZ22N4N6LFTOOH4PXNO",
  comet: "CDK4Z5JOK4YNZ2ZMJPX62JO7I3ML5FKTMITCLB3PHP3ID345ZYTDBIKC",
  launchFaucet: "CAS2YPW66E2KJTPKEVPLYLMLVON73DOACTGK5NKDRNNJKSWDJGOE6MEH",
  // Earlier versions, kept live as a record (see docs/EVIDENCE.md)
  crosscheckV2: "CDS5XO4H5AW2TUS3ODDWWZKTI6SS3KJ7PIIW2QI5J4RJIYJM6PABOSPM",
  demoCrosscheckV2: "CC37XTG6FCT5TNPKZSEQVHCWMWDN46Q4XVS52EJAQ5SLKBOHAI556A4X",
} as const;

// Issuer of the test tokens (classic assets wrapped as Stellar Asset Contracts).
export const TEST_ISSUER = "GC5GYMBRBSFQD3E2JAAWZD4T4KHRTAY3RQDTAJEV2JDSXWLSHEHKQYUR";
// Any existing account works as the source of a read; reads cost nothing and sign nothing.
export const READ_SOURCE = TEST_ISSUER;

export const SOURCE_NAMES: Record<string, string> = {
  [C.reflector]: "Reflector",
  [C.redstoneAdapter]: "RedStone",
  [C.chainlinkAdapter]: "Chainlink",
  [C.demoOracle]: "Demo feed",
};

export type AssetKey = { tag: "Other"; values: [string] } | { tag: "Stellar"; values: [string] };
export const FEEDS: { id: string; label: string; sub: string; asset: AssetKey; contract: string; decimals: number }[] = [
  { id: "btc", label: "BTC", sub: "Bitcoin", asset: { tag: "Other", values: ["BTC"] }, contract: C.crosscheck, decimals: 2 },
  { id: "eth", label: "ETH", sub: "Ether", asset: { tag: "Other", values: ["ETH"] }, contract: C.crosscheck, decimals: 2 },
  { id: "usdc", label: "tUSDC", sub: "Pool token, priced as USDC", asset: { tag: "Stellar", values: [C.tUSDC] }, contract: C.crosscheck, decimals: 4 },
  { id: "txlm", label: "tXLM (demo)", sub: "Demo feed, Reflector, RedStone", asset: { tag: "Stellar", values: [C.tXLM] }, contract: C.demoCrosscheck, decimals: 4 },
];

// Crosscheck v3's code, installed on testnet; anyone can deploy their own instance from it.
export const CROSSCHECK_WASM_HASH = "c12ed0809ad95ada80cf1c14202fd7af2eb0cf22391f91944d6a12828afecc47";

export const PRICE_DECIMALS = 7; // Crosscheck reports prices with 7 decimals
export const MAX_DEV_BPS = 200;

export const explorerTx = (h: string) => `https://stellar.expert/explorer/testnet/tx/${h}`;
export const explorerContract = (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`;
export const explorerAccount = (id: string) => `https://stellar.expert/explorer/testnet/account/${id}`;
export const REPO = "https://github.com/0xaje/CrossCheck";

/** Contract tests in the workspace. CI fails if `cargo test --workspace` passes a different number. */
export const CONTRACT_TESTS = 55;
