import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { allowedMedia, folderFor, saveMedia, csv, indexHtml, archivePosts } from "../skills/life-wrapped/scripts/lib/archive.mjs";

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "lw-test-"));
const post = (o = {}) => ({ id: "instagram:ABC", platform: "instagram", key: "ABC", url: "https://www.instagram.com/p/ABC/", date: "2026-12-18T21:00:00.000Z", own: true, text: "hi", likes: 3, comments: 1, shares: null, views: null, ...o });

test("media is only fetched over https from the platforms' own image hosts", () => {
  assert.equal(allowedMedia("https://scontent-lga3-1.cdninstagram.com/v/a.jpg"), true);
  assert.equal(allowedMedia("https://media.licdn.com/a"), true);
  for (const u of ["http://media.licdn.com/a", "https://evil-licdn.com/a", "https://licdn.com.evil.io/a", "file:///etc/passwd", "https://127.0.0.1/a", "nope"]) assert.equal(allowedMedia(u), false, u);
});
test("folders sort by date and can't escape the archive", () => {
  assert.match(folderFor(post()), /^2026-12-1[89]_instagram_ABC$/);
  assert.ok(!folderFor(post({ key: "../../x" })).includes("/"));
});
test("files are named by what the server sent, not by the link", async () => {
  const dir = await tmp();
  const fetchImpl = async (u) => new Response(Buffer.from("x"), { headers: { "content-type": u.includes("v.mp4") ? "video/mp4" : "image/webp" } });
  const files = await saveMedia(dir, [{ type: "image", url: "https://media.licdn.com/a" }, { type: "video", url: "https://media.licdn.com/v.mp4" }], fetchImpl);
  assert.deepEqual(files.map((f) => f.file), ["01.webp", "02.mp4"]);
  assert.deepEqual((await fs.readdir(dir)).sort(), ["01.webp", "02.mp4"]);
});
test("a page served in place of a picture is an error, not a file", async () => {
  const dir = await tmp();
  await assert.rejects(saveMedia(dir, [{ type: "image", url: "https://media.licdn.com/a" }], async () => new Response("<html>", { headers: { "content-type": "text/html" } })), /text\/html/);
  assert.deepEqual(await fs.readdir(dir), []);
});
test("spreadsheet export quotes text and defuses formulas", () => {
  const out = csv([post({ text: '=HYPERLINK("x"), a\nb' })]);
  assert.match(out, /"'=HYPERLINK\(""x""\), a\nb"/);
});
test("the index page escapes post text", () => {
  const html = indexHtml({ year: 2026, posts: [post({ text: "<script>alert(1)</script>", files: [], folder: "f" })] });
  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes("https://www.instagram.com/p/ABC/"));
});
test("one failing post is recorded and the rest continue; a second run retries only it", async () => {
  const out = await tmp();
  const posts = [post(), post({ id: "instagram:BAD", key: "BAD" })];
  const seen = [];
  let broken = true;
  const visit = async (p) => { seen.push(p.key); if (p.key === "BAD" && broken) throw new Error("page did not load"); return { likes: 9 }; };
  let done = await archivePosts({ out, posts, visit });
  assert.equal(done.find((p) => p.key === "ABC").likes, 9);
  assert.match(done.find((p) => p.key === "BAD").problems[0], /did not load/);
  broken = false;
  done = await archivePosts({ out, posts, visit });
  assert.deepEqual(seen, ["ABC", "BAD", "BAD"]);
  assert.deepEqual(done.map((p) => p.problems.length), [0, 0]);
});
