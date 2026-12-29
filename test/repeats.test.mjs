import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { findRepeats, repeatMessage } from "../skills/life-wrapped/scripts/lib/repeats.mjs";

let have = true;
try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { have = false; }
const skip = !have && "ffmpeg is not installed";
const make = (out, ...args) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args, out]);
const dir = have ? await fs.mkdtemp(path.join(os.tmpdir(), "lw-rep-")) : "";
const f = (n) => path.join(dir, n);
if (have) {
  make(f("a.jpg"), "-f", "lavfi", "-i", "mandelbrot=s=800x600", "-frames:v", "1");
  make(f("a-small.jpg"), "-i", f("a.jpg"), "-vf", "scale=300:-1", "-q:v", "12");
  make(f("a-crop.jpg"), "-i", f("a.jpg"), "-vf", "crop=600:600");
  make(f("b.jpg"), "-f", "lavfi", "-i", "testsrc2=s=800x600", "-frames:v", "1");
  make(f("c.jpg"), "-f", "lavfi", "-i", "smptebars=s=600x800", "-frames:v", "1");
  for (const [n, src] of [["dark1.mp4", "testsrc2=s=400x300:r=10:d=3"], ["dark2.mp4", "mandelbrot=s=400x300:r=10"]]) make(f(n), "-f", "lavfi", "-i", src, "-t", "3", "-vf", "fade=in:st=0.2:d=0.5", "-pix_fmt", "yuv420p");
  for (const n of ["black1.jpg", "black2.jpg"]) make(f(n), "-f", "lavfi", "-i", `color=c=${n === "black1.jpg" ? "black" : "0x040404"}:s=400x300`, "-frames:v", "1");
  make(f("a.mp4"), "-loop", "1", "-i", f("a.jpg"), "-t", "1", "-pix_fmt", "yuv420p");
}
const scene = (headline, ...names) => ({ type: "moment", headline, media: names.map((n) => ({ type: n.endsWith("mp4") ? "video" : "image", file: f(n) })) });

test("different pictures are not repeats", { skip }, async () => {
  assert.deepEqual(await findRepeats([scene("One", "a.jpg", "b.jpg"), scene("Two", "c.jpg")], dir), []);
});
test("the same picture is caught when resized, cropped or used as a clip", { skip }, async () => {
  for (const copy of ["a-small.jpg", "a-crop.jpg", "a.mp4", "a.jpg"]) {
    const found = await findRepeats([scene("One", "a.jpg"), scene("Two", "b.jpg", copy)], dir);
    assert.equal(found.length, 1, copy);
    assert.deepEqual([found[0].a.headline, found[0].b.headline], ["One", "Two"]);
  }
});
test("clips that open on black, and blank pictures, are not repeats", { skip }, async () => {
  assert.deepEqual(await findRepeats([scene("One", "dark1.mp4"), scene("Two", "dark2.mp4"), scene("Three", "black1.jpg"), scene("Four", "black2.jpg")], dir), []);
});
test("a repeat inside one scene counts too", { skip }, async () => {
  assert.equal((await findRepeats([scene("One", "a.jpg", "a-small.jpg")], dir)).length, 1);
});
test("the message names both scenes and files", () => {
  const msg = repeatMessage([{ a: { headline: "One", file: "x/1.jpg" }, b: { headline: "Two", file: "y/2.jpg" } }]);
  for (const s of ["One", "x/1.jpg", "Two", "y/2.jpg"]) assert.ok(msg.includes(s));
});
