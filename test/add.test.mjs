import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { addPosts, identify } from "../skills/life-wrapped/scripts/lib/add.mjs";
import { archivePosts } from "../skills/life-wrapped/scripts/lib/archive.mjs";
import { linkedinDate } from "../skills/life-wrapped/scripts/lib/ids.mjs";

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "lw-add-"));
const linkedinId = (iso) => String(BigInt(new Date(iso).getTime()) << 22n);
const xId = (iso) => String((BigInt(new Date(iso).getTime()) - 1288834974657n) << 22n);
const x = (iso, o = {}) => ({ url: `https://x.com/sam/status/${xId(iso)}`, text: "We opened", ...o });
const picture = async () => new Response(Buffer.from("x"), { headers: { "content-type": "image/jpeg" } });
const none = async () => { throw new Error("should not go online"); };
const add = (out, items, o = {}) => addPosts({ out, year: 2026, items, fetchImpl: none, ...o });
const saved = async (out) => JSON.parse(await fs.readFile(path.join(out, "capture.json"), "utf8"));

test("links people copy are recognised, and give the exact date", () => {
  const id = linkedinId("2026-05-01T12:00:00Z");
  for (const url of [`https://www.linkedin.com/feed/update/urn:li:activity:${id}/`, `https://www.linkedin.com/posts/sam-lee_we-opened-activity-${id}-aBcD?utm_source=share`]) {
    const p = identify({ url });
    assert.equal(p.id, `linkedin:${id}`);
    assert.equal(p.date, linkedinDate(id).toISOString());
    assert.equal(p.url, `https://www.linkedin.com/feed/update/urn:li:activity:${id}/`);
  }
  assert.equal(identify({ url: "https://www.instagram.com/sam/reel/DhGuJGhkkf4/?igsh=1" }).id, "instagram:DhGuJGhkkf4");
  assert.equal(identify({ url: `https://twitter.com/sam/status/${xId("2026-05-01T12:00:00Z")}` }).date, "2026-05-01T12:00:00.000Z");
});
test("a date read off the page never beats the one in the link", () => {
  assert.equal(identify(x("2026-05-01T12:00:00Z", { date: "2026-01-01" })).date, "2026-05-01T12:00:00.000Z");
});
test("lookalike sites and links that aren't posts are refused", () => {
  for (const url of ["https://evil-instagram.com/p/DhGuJGhkkf4/", "https://instagram.com.evil.io/p/DhGuJGhkkf4/", "https://www.instagram.com/sam/", "https://www.instagram.com/p/short/", "http://x.com/sam/status/1", "nope"])
    assert.throws(() => identify({ url }), /not a link to a post/, url);
});
test("Facebook has no links, so it needs a date", () => {
  assert.throws(() => identify({ platform: "facebook", text: "hi" }), /date/);
  assert.match(identify({ platform: "facebook", text: "hi", date: "2026-05-01" }).id, /^facebook:\w{12}$/);
});
test("one bad entry stops everything, names itself, and writes nothing", async () => {
  const out = await tmp();
  await assert.rejects(add(out, [x("2026-05-01T12:00:00Z"), { url: "nope" }, x("2026-05-02T12:00:00Z", { likes: "1.2K" })]), (e) => /entry 2/.test(e.message) && /entry 3.*likes/s.test(e.message));
  assert.deepEqual(await fs.readdir(out), []);
  await assert.rejects(add(out, { posts: [] }), /list of posts/);
});
test("counts nobody saw stay unknown, not zero", async () => {
  const out = await tmp();
  await add(out, [x("2026-05-01T12:00:00Z", { likes: 0 })]);
  const [p] = (await saved(out)).posts;
  assert.equal(p.likes, 0);
  assert.equal(p.comments, null);
});
test("other years and other people's posts are skipped and reported", async () => {
  const out = await tmp();
  const r = await add(out, [x("2026-05-01T12:00:00Z"), x("2025-05-01T12:00:00Z"), x("2026-06-01T12:00:00Z", { own: false })]);
  assert.equal(r.added, 1);
  assert.equal(r.skipped.length, 2);
  assert.equal((await saved(out)).posts.length, 1);
});
test("the year is never called complete", async () => {
  const out = await tmp();
  await add(out, [x("2026-05-01T12:00:00Z")], { handles: { x: "sam" } });
  const { platforms } = await saved(out);
  assert.equal(platforms.x.complete, false);
  assert.equal(platforms.x.via, "extension");
  assert.equal(platforms.x.handle, "sam");
});
test("picture links are downloaded and local files are copied, in order", async () => {
  const out = await tmp(), dir = await tmp();
  await fs.writeFile(path.join(dir, "Mine.PNG"), "local");
  await add(out, [x("2026-05-01T12:00:00Z", { media: ["https://pbs.twimg.com/media/a.jpg", path.join(dir, "Mine.PNG")] })], { fetchImpl: picture });
  const [p] = (await saved(out)).posts;
  assert.deepEqual(p.files, [{ type: "image", file: "01.jpg" }, { type: "image", file: "02.png" }]);
  assert.equal(await fs.readFile(path.join(out, p.folder, "02.png"), "utf8"), "local");
});
test("media that can't be used is a problem on that post, and the post is kept", async () => {
  const out = await tmp(), dir = await tmp();
  await fs.writeFile(path.join(dir, "id_rsa"), "secret");
  const r = await add(out, [x("2026-05-01T12:00:00Z", { media: [path.join(dir, "id_rsa")] }), x("2026-05-02T12:00:00Z", { media: ["https://evil.io/a.jpg"] }), x("2026-05-03T12:00:00Z", { media: ["/nowhere/a.jpg"] })]);
  assert.equal(r.problems.length, 3);
  const c = await saved(out);
  assert.equal(c.posts.length, 3);
  assert.equal(c.platforms.x.problems, 3);
  for (const p of c.posts) assert.deepEqual(p.files, []);
});
test("LinkedIn media comes from the public page without a browser", async () => {
  const out = await tmp(), asked = [];
  const url = `https://www.linkedin.com/feed/update/urn:li:activity:${linkedinId("2026-05-01T12:00:00Z")}/`;
  const fetchImpl = async (u) => { asked.push(String(u)); return /embed/.test(u) ? new Response('<img data-delayed-url="https://media.licdn.com/dms/a">') : picture(); };
  await add(out, [{ url, text: "hi" }], { fetchImpl });
  assert.match(asked[0], /linkedin\.com\/embed\/feed\/update\/urn:li:activity:/);
  assert.deepEqual((await saved(out)).posts[0].files, [{ type: "image", file: "01.jpg" }]);

  const closed = await tmp();
  const r = await add(closed, [{ url, text: "hi" }], { fetchImpl: async () => new Response("", { status: 404 }) });
  assert.match(r.problems[0], /public/);
  assert.equal((await saved(closed)).posts.length, 1);
});
test("adding again updates the post, keeps its pictures and makes no copy", async () => {
  const out = await tmp();
  await add(out, [x("2026-05-01T12:00:00Z", { likes: 3, media: ["https://pbs.twimg.com/a.jpg"] })], { fetchImpl: picture });
  const r = await add(out, [x("2026-05-01T12:00:00Z", { likes: 9, text: "" }), x("2026-05-01T12:00:00Z")]);
  assert.deepEqual([r.added, r.updated], [0, 1]);
  const { posts } = await saved(out);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].likes, 9);
  assert.equal(posts[0].text, "We opened");
  assert.equal(posts[0].files.length, 1);
});
test("a TabAgent capture is only filled in, never overwritten or marked incomplete", async () => {
  const out = await tmp();
  const { id, key, url, date } = identify(x("2026-05-01T12:00:00Z"));
  const files = [{ type: "image", file: "01.jpg" }];
  await fs.writeFile(path.join(out, "capture.json"), JSON.stringify({ year: 2026, platforms: { x: { handle: "sam", complete: true } }, posts: [{ id, key, url, date, platform: "x", own: true, text: "", likes: 5, files, folder: "posts/a", problems: [] }] }));
  await add(out, [x("2026-05-01T12:00:00Z", { likes: 1, media: ["https://pbs.twimg.com/a.jpg"] })]);
  const c = await saved(out);
  assert.equal(c.platforms.x.complete, true);
  assert.equal(c.posts[0].likes, 5);
  assert.equal(c.posts[0].text, "We opened");
  assert.deepEqual(c.posts[0].files, files);
});
test("an archive for another year, or a damaged one, is not touched", async () => {
  const out = await tmp(), file = path.join(out, "capture.json");
  for (const body of [JSON.stringify({ year: 2025, platforms: {}, posts: [] }), "{oops"]) {
    await fs.writeFile(file, body);
    await assert.rejects(add(out, [x("2026-05-01T12:00:00Z")]), /capture\.json/);
    assert.equal(await fs.readFile(file, "utf8"), body);
  }
});
test("a later TabAgent run revisits added posts, and keeps them if the visit fails", async () => {
  const out = await tmp();
  await add(out, [x("2026-05-01T12:00:00Z")]);
  const listed = { ...identify(x("2026-05-01T12:00:00Z")), own: true, text: "", likes: null };
  const [failed] = await archivePosts({ out, posts: [listed], visit: async () => { throw new Error("no"); } });
  assert.equal(failed.text, "We opened");
  assert.deepEqual(failed.problems, ["no"]);
  const [p] = await archivePosts({ out, posts: [listed], visit: async () => ({ text: "Full words", files: [] }) });
  assert.equal(p.text, "Full words");
  assert.equal(p.via, undefined);
});
test("the add command saves, warns, and leaves an archive `posts` can print", async () => {
  const CLI = new URL("../skills/life-wrapped/scripts/life-wrapped.mjs", import.meta.url).pathname;
  const run = (...args) => promisify(execFile)(process.execPath, [CLI, ...args]).then((r) => ({ code: 0, ...r }), (e) => e);
  const out = await tmp(), list = path.join(await tmp(), "found.json");
  await fs.writeFile(list, JSON.stringify([x("2026-05-01T12:00:00Z")]));
  const r = await run("add", list, "--year", "2026", "--out", out);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /1 added/);
  assert.match(r.stdout, /posts may be missing/i);
  assert.match((await run("posts", "--year", "2026", "--out", out)).stdout, /We opened/);
  assert.match((await run("add", "--out", out)).stderr, /Name the file/);
  assert.match((await run("add", "/nowhere.json", "--out", out)).stderr, /nowhere\.json/);
});
