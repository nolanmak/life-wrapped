import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { timeline, SIZES, inside, blackBars, spread, wallOf } from "../skills/life-wrapped/scripts/lib/render.mjs";
import { BAR, makeTrack } from "../skills/life-wrapped/scripts/lib/music.mjs";

const slide = (type, o = {}) => ({ type, ...o });

test("slides change on the bar line, so cuts land on the beat", () => {
  const t = timeline([slide("intro"), slide("numbers"), slide("moment"), slide("outro")]);
  assert.equal(t.slides[0].start, 0);
  for (const s of t.slides) assert.ok(Math.abs(s.start / BAR - Math.round(s.start / BAR)) < 1e-9);
  assert.equal(t.duration, t.slides.at(-1).start + t.slides.at(-1).length);
});
test("every photo gets two beats; words and lone clips get longer", () => {
  const bars = (media) => Math.round(timeline([slide("moment", { media })]).duration / BAR);
  const photos = (n) => Array(n).fill({ type: "image" });
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => bars(photos(n))), [1, 1, 2, 2, 3, 3]);
  assert.equal(bars([]), 2);
  assert.equal(bars([{ type: "video" }]), 2);
});
test("the closing wall keeps each lead picture's own crop", () => {
  const slides = [{ type: "intro" }, { type: "moment", position: "50% 10%", show: [{ first: "a.jpg" }, { first: "b.jpg" }] }, { type: "moment", position: null, show: [{ first: "c.jpg" }] }, { type: "moment" }];
  assert.deepEqual(wallOf(slides), [{ src: "a.jpg", position: "50% 10%" }, { src: "c.jpg", position: null }]);
});
test("the closing wall samples the whole year", () => {
  const picks = spread(Array.from({ length: 70 }, (_, i) => i), 12);
  assert.equal(picks.length, 12);
  assert.deepEqual([picks[0], picks.at(-1)], [0, 69]);
  assert.deepEqual(spread([1, 2, 3], 12), [1, 2, 3]);
});
test("video sizes are even, as H.264 needs", () => {
  for (const [w, h] of Object.values(SIZES)) assert.ok(w % 2 === 0 && h % 2 === 0);
});
test("media paths can't point outside the archive", () => {
  assert.equal(inside("/a/b", "posts/x/1.jpg"), "/a/b/posts/x/1.jpg");
  assert.throws(() => inside("/a/b", "../../etc/passwd"));
  assert.equal(inside("/a/b", "/Users/me/original.mov"), "/Users/me/original.mov", "a full path the person chose is fine");
});
test("the soundtrack is a stereo WAV of the right length that never clips and ends quietly", () => {
  const wav = makeTrack(6);
  assert.equal(wav.toString("latin1", 0, 4), "RIFF");
  assert.equal(wav.readUInt16LE(22), 2);
  const rate = wav.readUInt32LE(24);
  assert.equal(wav.length, 44 + Math.round(6 * rate) * 4);
  let peak = 0, tail = 0;
  for (let i = 44; i < wav.length; i += 2) { const v = Math.abs(wav.readInt16LE(i)); peak = Math.max(peak, v); if (i > wav.length - 400) tail = Math.max(tail, v); }
  assert.ok(peak > 8000 && peak < 32767, String(peak));
  assert.ok(tail < 500, String(tail));
  assert.ok(wav.equals(makeTrack(6)), "same input, same track");
});

test("only matching black bars are cropped, not a dark photo", () => {
  assert.equal(blackBars([1000, 1250], [1000, 750, 0, 250]), "crop=1000:750:0:250");
  assert.equal(blackBars([1000, 1250], [600, 1250, 200, 0]), "crop=600:1250:200:0");
  assert.equal(blackBars([1000, 1250], [1000, 800, 0, 450]), null, "dark on one side is a night sky");
  assert.equal(blackBars([1000, 1250], [1000, 1240, 0, 5]), null, "a few pixels aren't bars");
  assert.equal(blackBars([1000, 1250], [200, 200, 400, 525]), null, "a small light in the dark is the picture");
  assert.equal(blackBars([1000, 1250], null), null);
});

const have = (cmd) => { try { execFileSync(cmd, ["-version"], { stdio: "ignore" }); return true; } catch { return false; } };
test("renders a playable video from a story", { skip: !have("ffmpeg") && "ffmpeg is not installed", timeout: 180_000 }, async (t) => {
  const { render, findChrome } = await import("../skills/life-wrapped/scripts/lib/render.mjs");
  if (!(await findChrome().catch(() => null))) return t.skip("Chrome is not installed");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lw-render-"));
  await fs.mkdir(path.join(dir, "posts"));
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=320x400:d=2:r=30", "-pix_fmt", "yuv420p", path.join(dir, "posts/a.mp4")]);
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=400x300", "-frames:v", "1", path.join(dir, "posts/b.jpg")]);
  const story = { year: 2026, name: "Sam", slides: [
    { type: "intro", name: "Sam", year: 2026 },
    { type: "moment", id: "x:1", date: "2026-05-01T12:00:00Z", headline: "Opened the <b>bakery</b>", platforms: ["x"], likes: 5, media: [{ type: "video", file: "posts/a.mp4" }, { type: "image", file: "posts/b.jpg" }] },
  ] };
  const file = await render({ story, out: dir, size: "test", fps: 6, file: path.join(dir, "v.mp4") });
  const info = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]));
  assert.deepEqual(info.streams.map((s) => s.codec_name).sort(), ["aac", "h264"]);
  assert.ok(Math.abs(Number(info.format.duration) - timeline(story.slides).duration) < 0.4);
});

test("a render fails promptly if Chrome dies, instead of waiting forever", { skip: (!have("ffmpeg") || process.platform === "win32") && "needs ffmpeg", timeout: 150_000 }, async (t) => {
  const { render, findChrome } = await import("../skills/life-wrapped/scripts/lib/render.mjs");
  if (!(await findChrome().catch(() => null))) return t.skip("Chrome is not installed");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lw-dies-"));
  const slides = Array.from({ length: 12 }, () => ({ type: "intro", name: "Sam", year: 2026 }));
  let killed = false;
  const onProgress = () => {
    if (killed) return;
    killed = true;
    // Only the browser this test process started.
    const mine = execFileSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).split("\n").map((l) => l.trim().split(/\s+/)).filter(([, ppid, ...cmd]) => Number(ppid) === process.pid && cmd.join(" ").includes("life-wrapped-chrome-"));
    for (const [pid] of mine) process.kill(Number(pid), "SIGKILL");
  };
  const result = await Promise.race([
    render({ story: { year: 2026, name: "Sam", slides }, out: dir, size: "test", fps: 30, music: "none", file: path.join(dir, "v.mp4"), onProgress }).then(() => "finished", (e) => e.message),
    new Promise((r) => setTimeout(r, 90_000, "still waiting").unref()),
  ]);
  assert.ok(killed);
  assert.match(result, /Chrome/);
});
