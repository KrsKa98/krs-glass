// Before/after screenshots of real websites with Krs Glass injected.
// Usage: node scripts/shoot.mjs out-dir url [url...]
//   env W, H (viewport), SCROLL (px to scroll before shooting), DARK=1 (prefers dark)
// Google Chrome no longer loads unpacked extensions from the command line, so
// this injects glass.css and content.js into the page with a stub chrome.storage.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const [out, ...urls] = process.argv.slice(2);
const W = +process.env.W || 1280, H = +process.env.H || 800, SCROLL = +(process.env.SCROLL ?? 600);
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9400 + Math.floor(Math.random() * 400);
const sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(out, { recursive: true });

const work = mkdtempSync(join(tmpdir(), "kg-shot-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${work}`,
  "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", "--lang=en-US", `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });

let ws, id = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails));
  return r.result.value;
};
const shot = async file => {
  const { data } = await send("Page.captureScreenshot", { format: "jpeg", quality: 86 });
  writeFileSync(file, Buffer.from(data, "base64"));
};

const K = process.env.K || 1;
const glassCss = readFileSync(join(ROOT, "src/glass.css"), "utf8");
const content = readFileSync(join(ROOT, "src/content.js"), "utf8");
const inject = `(() => {
  window.chrome = window.chrome || {};
  const store = { enabled: true, font: true, lens: true, off: {} }, listeners = [];
  chrome.storage = { sync: {
    get: (d, cb) => { const v = { ...d, ...store }; if (cb) cb(v); return Promise.resolve(v); },
    set: (o) => { const ch = {}; for (const k in o) { ch[k] = { newValue: o[k] }; store[k] = o[k]; } listeners.forEach(l => l(ch, "sync")); return Promise.resolve(); } },
    onChanged: { addListener: l => listeners.push(l) } };
  window.__kgSet = o => chrome.storage.sync.set(o);
  const st = document.createElement("style"); st.id = "kg-css"; st.textContent = ${JSON.stringify(glassCss)};
  document.documentElement.append(st);
  window.__kgK = ${K};
  ${content}
})()`;

try {
  for (let i = 0; i < 50; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find(t => t.type === "page"); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch {}
    await sleep(200);
  }
  await new Promise(r => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } });
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: +process.env.DPR || 1, mobile: W < 600 });
  const ua = (await send("Browser.getVersion")).userAgent.replace("HeadlessChrome", "Chrome");
  await send("Emulation.setUserAgentOverride", { userAgent: ua, acceptLanguage: "en-US,en" });
  if (process.env.DARK) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });

  for (const url of urls) {
    const name = new URL(url).hostname.replace(/^www\./, "").replace(/\W+/g, "-");
    try {
      await send("Page.navigate", { url });
      await sleep(6000);
      await ev(`window.scrollTo(0, ${SCROLL}); document.querySelector("[data-krs-scroll], main")?.scrollTo?.(0, ${SCROLL})`);
      await sleep(1500);
      await shot(join(out, `${name}-before.jpg`));
      await ev(inject);
      await sleep(2500);
      await shot(join(out, `${name}-after.jpg`));
      const info = await ev(`({
        bars: [...document.querySelectorAll("[data-kg-bar]")].map(b => b.tagName.toLowerCase() + (b.id ? "#" + b.id : "") + " " + Math.round(b.getBoundingClientRect().height) + "px"),
        panels: document.querySelectorAll("[data-kg-panel]").length,
        pills: document.querySelectorAll("[data-kg-pill]").length,
        fields: document.querySelectorAll("[data-kg-field]").length,
        cleared: document.querySelectorAll("[data-kg-clear]").length,
        lens: !!document.querySelector("[data-kg-bar]")?.style.getPropertyValue("--kg-lens"),
        dark: document.documentElement.hasAttribute("data-kg-dark"),
        ring: (() => { const b = document.querySelector("[data-kg-bar]"); if (!b) return null; const a = getComputedStyle(b, "::after"); return [b.style.getPropertyValue("--kg-ring"), a.paddingTop, a.backdropFilter, a.maskComposite || a.webkitMaskComposite, a.maskImage.slice(0, 60)]; })(),
      })`);
      console.log(name, JSON.stringify(info));
    } catch (err) {
      console.log(name, "ERROR", err.message.slice(0, 200));
    }
  }
} finally {
  try { ws?.close(); } catch {}
  chrome.kill();
  await sleep(300);
  rmSync(work, { recursive: true, force: true });
}
