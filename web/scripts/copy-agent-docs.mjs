// Runs before dev and build.
// 1. Serves the repository's llms.txt and skill.md from the website root (/llms.txt, /skill.md),
//    copied so there is one source for each.
// 2. Writes src/generated/facts.json with numbers the site shows, taken from the repository
//    instead of typed by hand: how many testnet transactions are archived as evidence.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const root = (p) => new URL(`../../${p}`, import.meta.url);
for (const f of ["llms.txt", "skill.md"]) copyFileSync(root(f), new URL(`../public/${f}`, import.meta.url));
const archive = JSON.parse(readFileSync(root("docs/evidence-archive/transactions.json"), "utf8"));
mkdirSync(new URL("../src/generated/", import.meta.url), { recursive: true });
// 3. The Developers page shows these files in full (imported as text), so it always matches the repository.
for (const f of ["llms.txt", "skill.md", "CHANGELOG.md"]) copyFileSync(root(f), new URL(`../src/generated/${f}`, import.meta.url));
// The TypeScript client's example, as text (a .txt name keeps the site's type check from compiling it).
copyFileSync(root("packages/crosscheck-client/examples/verdict.ts"), new URL("../src/generated/verdict.example.txt", import.meta.url));
// 4. The code hashes CI reproduces from this repository's source (deployments/wasm-hashes.txt, checked by the
//    "Rebuild matches testnet" job). The verified-source badge compares them with the code on the ledger.
const wasmHashes = Object.fromEntries(readFileSync(root("deployments/wasm-hashes.txt"), "utf8").trim().split(/\r?\n/).map((l) => l.trim().split(/\s+/)).map(([h, f]) => [f.replace(/\.wasm$/, ""), h]));
writeFileSync(new URL("../src/generated/facts.json", import.meta.url), JSON.stringify({ evidenceTransactions: archive.transactions.length, wasmHashes }, null, 2) + "\n");
