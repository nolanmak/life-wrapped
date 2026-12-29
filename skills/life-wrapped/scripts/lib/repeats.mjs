import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { inside } from "./render.mjs";

const exec = promisify(execFile);
const W = 17, H = 16;
// The whole picture, then its middle at common shapes: the same photo is often
// posted square in one place and full height in another.
const VIEWS = ["null", "crop='min(iw,ih)':'min(iw,ih)'", "crop='min(iw,ih*4/3)':'min(ih,iw*3/4)'", "crop='min(iw,ih*3/4)':'min(ih,iw*4/3)'"];
/** Of 256 bits. The same photo stays well under this; different ones land near 128. */
export const SAME = 47;
/** Nearly blank pictures all look alike to this test, so they are left out. */
const FLAT = 5;

async function views(file, start) {
  const split = `[0:v]split=${VIEWS.length}${VIEWS.map((_, i) => `[s${i}]`).join("")};` + VIEWS.map((v, i) => `[s${i}]${v},scale=${W}:${H}:flags=area,format=gray[o${i}]`).join(";") + `;${VIEWS.map((_, i) => `[o${i}]`).join("")}vstack=${VIEWS.length}`;
  const { stdout } = await exec("ffmpeg", ["-v", "error", ...(start ? ["-ss", String(start)] : []), "-i", file, "-filter_complex", split, "-frames:v", "1", "-f", "rawvideo", "-"], { encoding: "buffer", maxBuffer: 1 << 20 });
  return VIEWS.map((_, v) => stdout.subarray(v * W * H, (v + 1) * W * H)).filter((p) => p.length === W * H);
}
const spreadOf = (p) => { const mean = p.reduce((a, b) => a + b, 0) / p.length; return Math.sqrt(p.reduce((a, b) => a + (b - mean) ** 2, 0) / p.length); };

/** Fingerprints of a picture, or of a clip a moment in, since many open on black. */
async function prints({ file, video, start }) {
  let found = video ? await views(file, start + 1) : [];
  if (!found.length) found = await views(file, start);
  return found.filter((p) => spreadOf(p) >= FLAT).map((p) => {
    const bits = new Uint8Array(256);
    for (let y = 0; y < H; y++) for (let x = 0; x < W - 1; x++) bits[y * 16 + x] = p[y * W + x] > p[y * W + x + 1] ? 1 : 0;
    return bits;
  });
}
const apart = (a, b) => { let n = 0; for (let i = 0; i < 256; i++) n += a[i] ^ b[i]; return n; };

/** Every pair of pictures in the video that are really the same picture. */
export async function findRepeats(slides, root, same = SAME) {
  const shown = slides.flatMap((s) => (s.media ?? []).map((m, i) => ({ headline: s.headline, file: m.file, video: m.type === "video", start: i === 0 && m.type === "video" ? s.clipStart ?? 0 : 0 })));
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, os.cpus().length >> 1)) }, async () => {
    while (next < shown.length) { const m = shown[next++]; m.prints = await prints({ ...m, file: inside(root, m.file) }); }
  }));
  const found = [];
  for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
    const distance = Math.min(...shown[i].prints.flatMap((a) => shown[j].prints.map((b) => apart(a, b))));
    if (distance <= same) found.push({ a: shown[i], b: shown[j], distance });
  }
  return found;
}

const short = (file) => file.split(path.sep).slice(-2).join("/");
export const repeatMessage = (found) => `The same picture appears twice:\n${found.map(({ a, b }) => `  "${a.headline}" (${short(a.file)}) and "${b.headline}" (${short(b.file)})`).join("\n")}\nChange one of them in its verdict's media list.`;
