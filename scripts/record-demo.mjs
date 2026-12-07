// Records docs/demo.mp4 and docs/demo.webp: real websites, Krs Glass toggled with Alt+G.
// Usage: node scripts/record-demo.mjs
// Google Chrome no longer loads unpacked extensions from the command line, so the
// extension's glass.css and content.js are injected with a stub chrome.storage,
// exactly as scripts/shoot.mjs does. The ⌥G badge is drawn by this script.
import { spawn, execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const W = 1280, H = 720, PORT = 9600;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SCENES = [
  { url: "https://www.youtube.com/results?search_query=liquid+glass+ios+26", scroll: [500, 1500] },
  { url: "https://www.reddit.com/r/pics/", scroll: [400, 1600] },
  { url: "https://developer.mozilla.org/en-US/docs/Web/CSS/backdrop-filter", scroll: [300, 1100], dark: true },
];

const work = mkdtempSync(join(tmpdir(), "kg-rec-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${join(work, "p")}`,
  "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", "--lang=en-US", `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });

let ws, id = 0, frames = [], frameDir;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id;
  const t = setTimeout(() => { pending.delete(i); rej(new Error(method + " timed out")); }, 30000);
  pending.set(i, { res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const log = (...a) => console.error(new Date().toISOString().slice(11, 19), ...a);
const ev = async expr => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "eval failed");
  return r.result.value;
};

const glassCss = readFileSync(join(ROOT, "src/glass.css"), "utf8");
const content = readFileSync(join(ROOT, "src/content.js"), "utf8");
const inject = `(() => {
  window.chrome = window.chrome || {};
  const store = { enabled: false, font: true, lens: true, off: {} }, ls = [];
  chrome.storage = { sync: {
    get: (d, cb) => { const v = { ...d, ...store }; cb && cb(v); return Promise.resolve(v); },
    set: o => { const ch = {}; for (const k in o) { ch[k] = { newValue: o[k] }; store[k] = o[k]; } ls.forEach(l => l(ch, "sync")); return Promise.resolve(); } },
    onChanged: { addListener: l => ls.push(l) } };
  const st = document.createElement("style"); st.textContent = ${JSON.stringify(glassCss)}; document.documentElement.append(st);
  ${content}
  // the ⌥G badge, in the extension's own glass
  const b = document.createElement("div");
  b.style.cssText = "position:fixed;left:50%;bottom:44px;translate:-50% 20px;z-index:2147483647;padding:14px 26px;border-radius:999px;" +
    "font:600 24px/1 -apple-system,BlinkMacSystemFont,sans-serif;letter-spacing:-.01em;color:#fff;background:rgba(20,20,22,.55);" +
    "backdrop-filter:blur(20px) saturate(180%);box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 10px 30px rgba(0,0,0,.35);" +
    "opacity:0;transition:opacity .2s,translate .45s cubic-bezier(.3,1.3,.4,1);pointer-events:none;white-space:nowrap";
  document.documentElement.append(b);
  window.__kgToggle = on => {
    b.innerText = on ? "⌥ G   Liquid Glass on" : "⌥ G   off";
    b.style.opacity = 1; b.style.translate = "-50% 0";
    setTimeout(() => chrome.storage.sync.set({ enabled: on }), 180);
    clearTimeout(b._t); b._t = setTimeout(() => { b.style.opacity = 0; b.style.translate = "-50% 20px"; }, 1300);
  };
})()`;
const scrollTo = (y, ms) => ev(`new Promise(res => {
  const from = scrollY, t0 = performance.now(), e = t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2;
  (function f(now) { const p = Math.min(1, (now - t0) / ${ms}); scrollTo(0, from + (${y} - from) * e(p)); p < 1 ? requestAnimationFrame(f) : res(); })(t0);
})`);

try {
  for (let i = 0; i < 50 && !ws; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find(t => t.type === "page"); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {}
    await sleep(200);
  }
  if (!ws) throw new Error("Chrome did not start");
  if (ws.readyState !== WebSocket.OPEN) await new Promise(r => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else if (m.method === "Page.screencastFrame") {
      const { data, metadata, sessionId } = m.params;
      const file = join(frameDir, `f${String(frames.length).padStart(5, "0")}.jpg`);
      writeFileSync(file, Buffer.from(data, "base64"));
      frames.push({ file, t: metadata.timestamp });
      send("Page.screencastFrameAck", { sessionId });
    }
  });
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const ua = (await send("Browser.getVersion")).userAgent.replace("HeadlessChrome", "Chrome");
  await send("Emulation.setUserAgentOverride", { userAgent: ua, acceptLanguage: "en-US,en" });

  const clips = [];
  for (const [i, s] of SCENES.entries()) {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: s.dark ? "dark" : "light" }] });
    log("scene", i, s.url);
    await send("Page.navigate", { url: s.url });
    await sleep(6500);
    await ev(`scrollTo(0, ${s.scroll[0]})`);
    await sleep(800);
    await ev(inject);
    await sleep(500);
    frameDir = join(work, `s${i}`); mkdirSync(frameDir); frames = [];
    await send("Page.startScreencast", { format: "jpeg", quality: 90, everyNthFrame: 1 });
    await sleep(900);
    log("recording");
    await ev(`__kgToggle(true)`);           // on
    await sleep(1600);
    await scrollTo(s.scroll[1], 2200);      // content scrolls under the glass
    await sleep(500);
    await ev(`__kgToggle(false)`);          // off: the page is back exactly
    await sleep(1100);
    await ev(`__kgToggle(true)`);           // and on again
    await sleep(1500);
    log("stop", frames.length);
    await send("Page.stopScreencast");
    await sleep(300);
    const list = frames.map((f, k) => `file '${f.file}'\nduration ${Math.max(.001, (frames[k + 1]?.t ?? f.t + .1) - f.t).toFixed(4)}`).join("\n") + `\nfile '${frames.at(-1).file}'\n`;
    writeFileSync(join(work, `l${i}.txt`), list);
    const clip = join(work, `c${i}.mp4`);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(work, `l${i}.txt`),
      "-vf", `fps=30,scale=${W}:${H}`, "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", clip]);
    clips.push(clip);
    console.log("scene", i, frames.length, "frames");
  }

  log("encoding");
  mkdirSync(join(ROOT, "docs"), { recursive: true });
  const mp4 = join(ROOT, "docs/demo.mp4"), webp = join(ROOT, "docs/demo.webp");
  // short crossfades between scenes, no hard cuts
  const durs = clips.map(c => +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", c]).toString());
  let chain = "", last = "[0]", off = 0;
  for (let k = 1; k < clips.length; k++) {
    off += durs[k - 1] - .4;
    chain += `${last}[${k}]xfade=transition=fade:duration=0.4:offset=${off.toFixed(2)}[x${k}];`;
    last = `[x${k}]`;
    off -= 0;
  }
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...clips.flatMap(c => ["-i", c]), "-filter_complex", chain.slice(0, -1).replace(/\[x\d+\]$/, "") + "[v]",
    "-map", "[v]", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
  const still = join(work, "still"); mkdirSync(still);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp4, "-vf", "fps=20,scale=800:-2:flags=lanczos", join(still, "s%04d.png")]);
  const pngs = readdirSync(still).sort().map(f => join(still, f));
  execFileSync("img2webp", ["-loop", "0", "-d", "50", "-lossy", "-q", "80", "-m", "6", ...pngs, "-o", webp]);
  console.log(JSON.stringify({ mp4, webp, seconds: durs.reduce((a, b) => a + b, 0) - .4 * (clips.length - 1) }));
} finally {
  try { ws?.close(); } catch {}
  chrome.kill();
  await sleep(300);
  rmSync(work, { recursive: true, force: true });
}
