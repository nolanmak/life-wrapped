import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { addPosts, identify } from "../skills/life-wrapped/scripts/lib/add.mjs";
import { archivePosts, mergePosts } from "../skills/life-wrapped/scripts/lib/archive.mjs";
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
test("a capture that misses a hand-added post keeps it, and replaces the ones it finds", () => {
  const p = (id, o = {}) => ({ id, platform: id.split(":")[0], date: "2026-05-01T12:00:00Z", ...o });
  const before = [p("x:1", { via: "extension" }), p("x:2", { via: "extension" }), p("x:3"), p("linkedin:4")];
  assert.deepEqual(mergePosts(before, "x", [p("x:2", { text: "full" })]).map((q) => [q.id, q.via, q.text]).sort(), [["linkedin:4", undefined, undefined], ["x:1", "extension", undefined], ["x:2", undefined, "full"]]);
});
test("a retry that only half works leaves the saved album alone", async () => {
  const out = await tmp(), media = ["https://pbs.twimg.com/a.jpg", "https://pbs.twimg.com/b.jpg"];
  const serve = (broken) => async (u) => (u.includes(broken) ? new Response("", { status: 500 }) : new Response(Buffer.from(u), { headers: { "content-type": "image/jpeg" } }));
  const item = x("2026-05-01T12:00:00Z", { media });
  await add(out, [item], { fetchImpl: serve("none") });
  const r = await add(out, [item], { fetchImpl: serve("a.jpg") });
  assert.equal(r.problems.length, 1);
  const [p] = (await saved(out)).posts;
  assert.deepEqual(p.files.map((f) => f.file), ["01.jpg", "02.jpg"]);
  assert.match(await fs.readFile(path.join(out, p.folder, "01.jpg"), "utf8"), /a\.jpg/);
  assert.deepEqual((await fs.readdir(path.join(out, p.folder))).sort(), ["01.jpg", "02.jpg", "post.json"]);
});
test("a photo keeps its number when an earlier one fails the first time", async () => {
  const out = await tmp();
  await add(out, [x("2026-05-01T12:00:00Z", { media: ["https://evil.io/a.jpg", "https://pbs.twimg.com/b.jpg"] })], { fetchImpl: picture });
  assert.deepEqual((await saved(out)).posts[0].files, [{ type: "image", file: "02.jpg" }]);
});
test("a TabAgent visit that finds no pictures keeps the ones added by hand", async () => {
  const out = await tmp();
  await add(out, [x("2026-05-01T12:00:00Z", { likes: 4, media: ["https://pbs.twimg.com/a.jpg"] })], { fetchImpl: picture });
  const listed = { ...identify(x("2026-05-01T12:00:00Z")), own: true, text: "", likes: null };
  const [p] = await archivePosts({ out, posts: [listed], visit: async () => ({ files: [] }) });
  assert.deepEqual([p.files.length, p.text, p.likes, p.via], [1, "We opened", 4, undefined]);
});
test("Facebook posts that can't be told apart are refused, not merged", async () => {
  const fb = (o) => ({ platform: "facebook", date: "2026-05-01", ...o }), out = await tmp();
  assert.throws(() => identify(fb({})), /title/);
  await assert.rejects(add(out, [fb({ text: "Beach" }), fb({ text: "Beach" })]), /entry 2.*title/s);
  const two = [fb({ title: "Beach 1" }), fb({ title: "Beach 2" })];
  assert.equal((await add(out, two)).added, 2);
  assert.equal((await add(out, two)).updated, 2);
});
test("photos and words can be added to a TabAgent post that has none, and last", async () => {
  const out = await tmp(), item = x("2026-05-01T12:00:00Z");
  const { id, key, url, date } = identify(item);
  const post = { id, key, url, date, platform: "x", own: true, text: "", likes: 5, files: [], folder: "posts/2026-05-01_x_" + key, problems: ["No pictures"] };
  await fs.writeFile(path.join(out, "capture.json"), JSON.stringify({ year: 2026, platforms: { x: { handle: "sam", complete: true } }, posts: [post] }));
  await add(out, [{ ...item, media: ["https://pbs.twimg.com/a.jpg"] }], { fetchImpl: picture });
  const [p] = (await saved(out)).posts;
  assert.deepEqual([p.files.length, p.problems, p.text], [1, [], "We opened"]);
  const cached = JSON.parse(await fs.readFile(path.join(out, p.folder, "post.json"), "utf8"));
  assert.deepEqual(cached, p);
});
test("finding a post TabAgent missed means the year wasn't complete", async () => {
  const out = await tmp();
  await fs.writeFile(path.join(out, "capture.json"), JSON.stringify({ year: 2026, platforms: { x: { handle: "sam", complete: true } }, posts: [] }));
  await add(out, [x("2026-05-01T12:00:00Z")]);
  const { platforms } = await saved(out);
  assert.equal(platforms.x.complete, false);
  assert.equal(platforms.x.addedByHand, 1);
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
