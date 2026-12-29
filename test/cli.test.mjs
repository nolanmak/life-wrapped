import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const CLI = new URL("../skills/life-wrapped/scripts/life-wrapped.mjs", import.meta.url).pathname;
const run = (...args) => promisify(execFile)(process.execPath, [CLI, ...args]).then((r) => ({ code: 0, ...r }), (e) => e);
const archive = async (verdicts) => {
  const out = await fs.mkdtemp(path.join(os.tmpdir(), "lw-cli-"));
  const posts = [{ id: "x:1", platform: "x", key: "1", date: "2026-05-01T12:00:00Z", text: "We opened.\nCome by", likes: 4, comments: 1, shares: 0, files: [], folder: "posts/a", problems: [] }];
  await fs.writeFile(path.join(out, "capture.json"), JSON.stringify({ year: 2026, platforms: { x: { handle: "sam", complete: false, stopped: "feed-stopped-loading" } }, posts }));
  if (verdicts) await fs.writeFile(path.join(out, "verdicts.json"), JSON.stringify(verdicts));
  return out;
};

test("no command prints the usage; unknown platforms and years are refused", async () => {
  assert.match((await run()).stdout, /capture/);
  assert.match((await run("capture", "myspace")).stderr, /myspace/);
  assert.match((await run("capture", "x", "--year", "soon")).stderr, /year/);
  assert.match((await run("capture", "x", "--yaer", "2026")).stderr, /yaer/);
});
test("posts prints every post for judging and says when the capture may be partial", async () => {
  const { stdout } = await run("posts", "--out", await archive());
  assert.match(stdout, /x:1/);
  assert.match(stdout, /We opened\. Come by/);
  assert.match(stdout, /x: may be incomplete/);
});
test("check fails loudly until every post is judged, then lists the picks", async () => {
  const bad = await run("check", "--out", await archive([]));
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /x:1: no verdict/);
  const good = await run("check", "--name", "Sam", "--out", await archive([{ id: "x:1", significance: 8, side: "professional", headline: "Opened the bakery" }]));
  assert.equal(good.code, 0, good.stderr);
  assert.match(good.stdout, /Opened the bakery/);
});
test("check names what was left out", async () => {
  const out = await archive();
  const c = JSON.parse(await fs.readFile(path.join(out, "capture.json"), "utf8"));
  c.posts.push({ ...c.posts[0], id: "x:2", key: "2" });
  await fs.writeFile(path.join(out, "capture.json"), JSON.stringify(c));
  await fs.writeFile(path.join(out, "verdicts.json"), JSON.stringify([{ id: "x:1", significance: 8, side: "personal", headline: "Bakery" }, { id: "x:2", significance: 5, side: "personal", headline: "Camping" }]));
  const { stdout } = await run("check", "--max", "1", "--out", out);
  assert.match(stdout, /Left out[\s\S]*Camping/);
});
test("a named cut has its own verdicts and is told apart by name", async () => {
  const out = await archive([{ id: "x:1", significance: 8, side: "personal", headline: "Main one" }]);
  await fs.writeFile(path.join(out, "verdicts-work.json"), JSON.stringify([{ id: "x:1", significance: 8, side: "professional", headline: "Work one" }]));
  assert.match((await run("check", "--cut", "work", "--out", out)).stdout, /Work one/);
  assert.match((await run("check", "--out", out)).stdout, /Main one/);
  assert.match((await run("check", "--cut", "../x", "--out", out)).stderr, /cut/);
  assert.match((await run("check", "--cut", "nope", "--out", out)).stderr, /verdicts-nope.json/);
});
test("formats set sensible defaults that flags can override; scenes are numbered with a length", async () => {
  const out = await archive([{ id: "x:1", significance: 8, side: "personal", headline: "Bakery" }]);
  const reel = await run("check", "--format", "reel", "--out", out);
  assert.equal(reel.code, 0, reel.stderr);
  assert.match(reel.stdout, /^ *1\. .*Bakery/m);
  assert.match(reel.stdout, /Length 0:\d\d/);
  assert.match((await run("check", "--format", "imax", "--out", out)).stderr, /reel, professional, deep/);
  assert.match((await run("check", "--format", "reel", "--seconds", "5", "--out", out)).stderr, /seconds/);
});
test("a repeated picture is named by check and stops the render", async (t) => {
  try { await promisify(execFile)("ffmpeg", ["-version"]); } catch { return t.skip("ffmpeg is not installed"); }
  const out = await archive();
  await fs.mkdir(path.join(out, "posts/a"), { recursive: true });
  await promisify(execFile)("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=400x300", "-frames:v", "1", path.join(out, "posts/a/1.jpg")]);
  const c = JSON.parse(await fs.readFile(path.join(out, "capture.json"), "utf8"));
  const files = [{ type: "image", file: "1.jpg" }];
  c.posts = [{ ...c.posts[0], files }, { ...c.posts[0], id: "x:2", key: "2", files }];
  await fs.writeFile(path.join(out, "capture.json"), JSON.stringify(c));
  await fs.writeFile(path.join(out, "verdicts.json"), JSON.stringify([{ id: "x:1", significance: 8, side: "personal", headline: "Bakery" }, { id: "x:2", significance: 8, side: "personal", headline: "Camping" }]));
  const check = await run("check", "--out", out);
  assert.equal(check.code, 0);
  assert.match(check.stdout, /same picture appears twice[\s\S]*Bakery[\s\S]*Camping/);
  const render = await run("render", "--out", out);
  assert.equal(render.code, 1);
  assert.match(render.stderr, /same picture appears twice[\s\S]*--allow-repeats/);
});
