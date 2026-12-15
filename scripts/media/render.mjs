// Renders the README images with a local Chrome or Edge, through the DevTools protocol. No packages needed (Node 22+).
//
//   node scripts/media/render.mjs                 # banner and diagrams from docs/media/src/*.html
//   node scripts/media/render.mjs screenshots     # screenshots of the live website
//
// Set CHROME to the browser's path if it isn't found. Output goes to docs/media/.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const out = join(root, "docs/media");
const SITE = "https://crosscheck-five-flame.vercel.app";

// Each image: what to load, viewport (CSS px), scale, format, and how long to let the page settle.
const DIAGRAMS = [
  { name: "banner.png", url: "src/banner.html", w: 1280, h: 320, scale: 2 },
  { name: "story.png", url: "src/story.html", w: 1200, h: 540, scale: 2 },
  { name: "architecture.png", url: "src/architecture.html", w: 1200, h: 610, scale: 2 },
].map((d) => ({ ...d, url: pathToFileURL(join(out, d.url)).href, format: "png", wait: 800 }));

// Live pages, read from the ledger as they load: give them time, and wait for the text that means they are done.
const SCREENS = [
  { name: "home.webp", path: "/#/", until: "prices agree", not: "Reading…|Reading\\.\\.\\.|checking the ledger" },
  { name: "attack.webp", path: "/#/attack", until: "\\$0\\.|Demo feed" },
  { name: "check-pool.webp", path: "/#/check?net=mainnet&pool=CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS", until: "8 of 8\\s+assets priced by a single source", not: "Checking \\d+ assets|of 8 read", scrollTo: "PRICE SOURCES" },
  { name: "launch.webp", path: "/#/launch", until: "Choose your assets" },
  { name: "evidence.webp", path: "/#/evidence", until: "\\d+ of \\d+ match the ledger" },
  { name: "verified.webp", path: "/#/developers/verified", until: "of 7 contracts" },
].map((s) => ({ ...s, url: SITE + s.path, w: 1280, h: 800, scale: 1, format: "webp", quality: 72, wait: 1500 }));

const chrome = process.env.CHROME ?? [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find(existsSync);
if (!chrome) throw new Error("No Chrome or Edge found; set CHROME to its path.");

const profile = mkdtempSync(join(tmpdir(), "cc-media-"));
const port = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(chrome, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--hide-scrollbars", "--force-dark-mode=false", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
for (let i = 0; i < 50 && !ws; i++) {
  try { ws = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl; } catch { await sleep(200); }
}
const sock = new WebSocket(ws);
await new Promise((r) => sock.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
sock.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const n = ++id; pending.set(n, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)));
  sock.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
});

async function shoot(job) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId: s } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Emulation.setDeviceMetricsOverride", { width: job.w, height: job.h, deviceScaleFactor: job.scale, mobile: false }, s);
  await send("Page.enable", {}, s);
  await send("Page.navigate", { url: job.url }, s);
  const text = async () => (await send("Runtime.evaluate", { expression: "document.body ? document.body.innerText : ''", returnByValue: true }, s)).result.value ?? "";
  if (job.until) {
    const re = new RegExp(job.until, "i");
    let ok = false;
    const no = job.not ? new RegExp(job.not, "i") : null;
    for (let i = 0; i < 60 && !ok; i++) { await sleep(500); const t = await text(); ok = re.test(t) && !(no && no.test(t)); }
    if (!ok) throw new Error(`${job.name}: the page never showed /${job.until}/; it shows: ${(await text()).replace(/\s+/g, " ").slice(0, 600)}`);
  }
  if (job.scrollTo) {
    await send("Runtime.evaluate", { expression: `(() => { const el = [...document.querySelectorAll('main *')].find((x) => x.children.length === 0 && x.textContent.toLowerCase().includes(${JSON.stringify(job.scrollTo.toLowerCase())})); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 170, behavior: "instant" }); })()` }, s);
  }
  await send("Runtime.evaluate", { expression: "document.fonts.ready", awaitPromise: true }, s);
  await sleep(job.wait);
  const shot = await send("Page.captureScreenshot", { format: job.format, ...(job.quality ? { quality: job.quality } : {}) }, s);
  const buf = Buffer.from(shot.data, "base64");
  writeFileSync(join(out, job.name), buf);
  console.log(`${job.name}  ${(buf.length / 1024).toFixed(0)} KB`);
  await send("Target.closeTarget", { targetId });
}

mkdirSync(out, { recursive: true });
try {
  for (const job of process.argv[2] === "screenshots" ? SCREENS : DIAGRAMS) await shoot(job);
} finally {
  sock.close(); proc.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold a file for a moment */ }
}
