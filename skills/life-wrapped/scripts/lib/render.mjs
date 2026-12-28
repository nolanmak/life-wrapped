import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { BAR, makeTrack } from "./music.mjs";

const exec = promisify(execFile);
const TEMPLATE = fileURLToPath(new URL("../../template/", import.meta.url));
export const SIZES = { story: [1080, 1920], wide: [1920, 1080], square: [1080, 1080], test: [270, 480] };
const BARS = { intro: 1, numbers: 2, outro: 3 };
// A photo lands every two beats. Words alone, or one clip, need longer to take in.
export const PHOTO = BAR / 2;
const barsFor = ({ type, media = [] }) => BARS[type] ?? (!media.length || (media.length === 1 && media[0].type === "video") ? 2 : Math.ceil(media.length / 2));

/** Up to n items, evenly spaced, always keeping the first and last. */
export const spread = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]));

export function timeline(slides) {
  let start = 0;
  const out = slides.map((s) => { const length = barsFor(s) * BAR; const r = { ...s, start, length }; start += length; return r; });
  return { slides: out, duration: start };
}

/** Archive media is relative to the archive; a full path is one the person picked. */
export function inside(root, file) {
  if (path.isAbsolute(file)) return file;
  const full = path.resolve(root, file);
  if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error(`${file} is outside the archive`);
  return full;
}

export async function findChrome() {
  const list = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].filter(Boolean);
  for (const p of list) if (await fs.access(p).then(() => true, () => false)) return p;
  throw new Error("Google Chrome was not found. Set CHROME_PATH to its program file.");
}

const run = (cmd, args) => exec(cmd, args, { maxBuffer: 1 << 26 }).catch((e) => { throw new Error(`${cmd}: ${(e.stderr || e.message).trim().split("\n").slice(-3).join(" ")}`); });

/**
 * Instagram pads odd-shaped photos with black. Crop only when the black is the
 * same on both sides and leaves most of the picture, so night shots survive.
 */
export function blackBars([w, h], found) {
  if (!found) return null;
  const [cw, ch, x, y] = found, near = (a, b, of) => Math.abs(a - b) <= of * 0.03;
  const tall = h - ch > h * 0.04, wide = w - cw > w * 0.04;
  if (tall === wide || cw < w * 0.4 || ch < h * 0.4) return null;
  if (!near(y, h - ch - y, h) || !near(x, w - cw - x, w)) return null;
  return `crop=${cw}:${ch}:${x}:${y}`;
}
async function cropFor(src) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", src]);
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-loop", "1", "-i", src, "-frames:v", "4", "-vf", "cropdetect=limit=10:round=2:skip=0", "-f", "null", "-"]);
  const m = [...stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)].at(-1);
  return blackBars(stdout.trim().split("x").map(Number), m && m.slice(1).map(Number));
}

/** The first picture of every moment, cropped the way its verdict asked. */
export const wallOf = (slides) => slides.filter((s) => s.show?.length).map((s) => ({ src: s.show[0].first, position: s.position ?? null }));

/** Copy each photo, or cut each clip into frames, at a size the page can use. */
async function prepareMedia(t, out, build, fps, [w, h]) {
  const box = Math.max(w, h);
  const fit = `scale='min(${box},iw)':'min(${box},ih)':force_original_aspect_ratio=decrease`;
  for (const [i, s] of t.slides.entries()) {
    if (s.type !== "moment" || !s.media?.length) continue;
    s.show = [];
    for (const [j, m] of s.media.entries()) {
      const src = inside(out, m.file), base = `m${i}-${j}`;
      if (m.type === "video") {
        const from = String(j === 0 ? s.clipStart ?? 0 : 0);
        await fs.mkdir(path.join(build, base));
        await run("ffmpeg", ["-v", "error", "-ss", from, "-t", String(s.length - j * PHOTO + 0.6), "-i", src, "-vf", `fps=${fps},${fit}`, "-q:v", "3", path.join(build, base, "%04d.jpg")]);
        const count = (await fs.readdir(path.join(build, base))).length;
        if (!count) throw new Error(`${m.file} has no picture at ${from}s`);
        s.show.push({ frames: base, count, first: `${base}/0001.jpg` });
      } else {
        await run("ffmpeg", ["-v", "error", "-i", src, "-vf", [await cropFor(src), fit].filter(Boolean).join(","), "-frames:v", "1", "-q:v", "2", path.join(build, `${base}.jpg`)]);
        s.show.push({ first: `${base}.jpg` });
      }
    }
  }
  for (const s of t.slides) if (s.type === "outro") s.thumbs = spread(wallOf(t.slides), 12);
}

/** The page is both the preview (open it) and what gets filmed. */
export async function buildPage({ story, out, size = "story", fps = 30, music }) {
  const build = path.join(out, "build");
  await fs.rm(build, { recursive: true, force: true });
  await fs.cp(TEMPLATE, build, { recursive: true });
  const t = timeline(story.slides);
  await prepareMedia(t, out, build, fps, SIZES[size]);
  if (music !== "none") {
    if (music) await run("ffmpeg", ["-v", "error", "-stream_loop", "-1", "-i", music, "-t", String(t.duration), "-af", `afade=t=out:st=${Math.max(0, t.duration - 2.5)}:d=2.5`, "-ar", "44100", path.join(build, "music.wav")]);
    else await fs.writeFile(path.join(build, "music.wav"), makeTrack(t.duration));
  }
  const data = { ...t, photo: PHOTO, year: story.year, name: story.name, width: SIZES[size][0], height: SIZES[size][1], fps, music: music !== "none" };
  await fs.writeFile(path.join(build, "story.js"), `window.STORY = ${JSON.stringify(data)};\n`);
  return { build, page: path.join(build, "index.html"), ...t };
}

/** The few DevTools calls we need, over Node's own WebSocket. */
class Chrome {
  static async start() {
    const c = new Chrome();
    c.dir = await fs.mkdtemp(path.join(os.tmpdir(), "life-wrapped-chrome-"));
    c.proc = spawn(await findChrome(), ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${c.dir}`, "--no-first-run", "--hide-scrollbars", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-background-timer-throttling", "--force-color-profile=srgb", "--allow-file-access-from-files", ...(process.env.CI ? ["--no-sandbox"] : []), "about:blank"], { stdio: "ignore" });
    let port;
    for (let i = 0; i < 100 && !port; i++) { port = await fs.readFile(path.join(c.dir, "DevToolsActivePort"), "utf8").catch(() => ""); if (!port) await new Promise((r) => setTimeout(r, 100)); }
    if (!port) { await c.stop(); throw new Error("Chrome did not start."); }
    const [num, route] = port.trim().split("\n");
    c.ws = new WebSocket(`ws://127.0.0.1:${num}${route}`);
    c.waiting = new Map(); c.id = 0;
    c.ws.onmessage = (m) => { const d = JSON.parse(m.data), w = c.waiting.get(d.id); if (w) { c.waiting.delete(d.id); d.error ? w[1](new Error(d.error.message)) : w[0](d.result); } };
    await new Promise((ok, no) => { c.ws.onopen = ok; c.ws.onerror = () => no(new Error("Could not talk to Chrome.")); });
    // If the browser dies, nothing will ever answer: fail every call, now and later.
    c.ws.onclose = () => c.fail("Chrome closed unexpectedly. Run the same command again.");
    return c;
  }
  fail(reason) { this.gone ??= reason; for (const [, no] of this.waiting.values()) no(new Error(reason)); this.waiting.clear(); }
  send(method, params = {}, sessionId) { return new Promise((...w) => { if (this.gone) return w[1](new Error(this.gone)); this.waiting.set(++this.id, w); this.ws.send(JSON.stringify({ id: this.id, method, params, sessionId })); }); }
  async open(url, [width, height]) {
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank", newWindow: true }); // a background tab never paints
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (m, p) => this.send(m, p, sessionId);
    const js = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await send("Page.enable");
    await send("Page.navigate", { url });
    for (let i = 0; i < 100 && !(await js("Boolean(window.ready)").catch(() => false)); i++) await new Promise((r) => setTimeout(r, 100));
    await js("window.ready");
    return { js, shot: async () => Buffer.from((await send("Page.captureScreenshot", { format: "jpeg", quality: 93 })).data, "base64") };
  }
  async stop() {
    if (this.waiting) this.fail("Chrome was closed.");
    this.ws?.close();
    if (this.proc.exitCode === null) { this.proc.kill(); await Promise.race([once(this.proc, "exit"), new Promise((r) => setTimeout(r, 3000))]); }
    await fs.rm(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}

export async function render({ story, out, size = "story", fps = 30, music, file, workers = Math.min(6, Math.max(2, os.cpus().length - 2)), onProgress = () => {} }) {
  const b = await buildPage({ story, out, size, fps, music });
  const total = Math.round(b.duration * fps);
  const sound = music === "none" ? [] : ["-i", path.join(b.build, "music.wav"), "-c:a", "aac", "-b:a", "192k"];
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(fps), "-i", "-", ...sound, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-vf", "scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", "-t", String(b.duration), file], { stdio: ["pipe", "ignore", "pipe"] });
  let err = "";
  ff.stderr.on("data", (d) => (err += d));
  ff.stdin.on("error", () => {});
  const closed = once(ff, "close");
  const chrome = await Chrome.start();
  try {
    const url = pathToFileURL(b.page).href + "?film";
    const ready = new Map();
    let next = 0, written = 0, failed = false, writing = Promise.resolve();
    // Frames finish out of order across tabs; write them to ffmpeg in order.
    const flush = async () => {
      while (ready.has(written)) {
        const buf = ready.get(written);
        ready.delete(written++);
        if (!ff.stdin.write(buf)) await Promise.race([once(ff.stdin, "drain"), closed]);
        if (written % 60 === 0) onProgress(written, total);
      }
    };
    await Promise.all(Array.from({ length: workers }, async () => {
      try {
      const tab = await chrome.open(url, SIZES[size]);
      while (next < total && !failed) {
        const n = next++;
        while (n - written > workers * 8 && !failed) await new Promise((r) => setTimeout(r, 5));
        if (ff.exitCode !== null) throw new Error(`ffmpeg stopped: ${err}`);
        await tab.js(`seek(${n / fps})`);
        ready.set(n, await tab.shot());
        writing = writing.then(flush);
        await writing;
      }
     } catch (e) { failed = true; throw e; } // or the other tabs would wait for this frame forever
    }));
    await writing;
    ff.stdin.end();
    const [code] = await closed;
    if (code) throw new Error(`ffmpeg failed: ${err}`);
  } finally {
    await chrome.stop();
    if (ff.exitCode === null) { ff.stdin.destroy(); ff.kill("SIGKILL"); } // it would wait for more frames
  }
  return file;
}

/** One still per slide, to check the design before filming. */
export async function stills({ story, out, size = "story", fps = 30 }) {
  const b = await buildPage({ story, out, size, fps, music: "none" });
  const dir = path.join(out, "stills");
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  const chrome = await Chrome.start();
  try {
    const tab = await chrome.open(pathToFileURL(b.page).href + "?film", SIZES[size]);
    for (const [i, s] of b.slides.entries()) {
      await tab.js(`seek(${s.start + s.length * 0.92})`);
      await fs.writeFile(path.join(dir, `${String(i + 1).padStart(2, "0")}-${s.type}.jpg`), await tab.shot());
    }
  } finally { await chrome.stop(); }
  return dir;
}
