import test from "node:test";
import assert from "node:assert/strict";
import { engagement, checkVerdicts, choose, leftOut, buildStory } from "../skills/life-wrapped/scripts/lib/story.mjs";

const post = (id, o = {}) => ({ id, platform: id.split(":")[0], date: "2026-05-01T12:00:00Z", text: "t", likes: 10, comments: 0, shares: 0, folder: "posts/" + id, files: [], ...o });
const verdict = (id, o = {}) => ({ id, significance: 5, side: "professional", headline: "A thing happened", ...o });

test("engagement is ranked within a platform, so a small account on one still counts", () => {
  const e = engagement([post("x:1", { likes: 1 }), post("x:2", { likes: 5 }), post("linkedin:1", { likes: 100 }), post("linkedin:2", { likes: 900 })]);
  assert.equal(e.get("x:2"), e.get("linkedin:2"));
  assert.ok(e.get("x:1") < e.get("x:2"));
});
test("unknown like counts are neutral, not last", () => {
  const e = engagement([post("instagram:1", { likes: null, comments: null }), post("instagram:2", { likes: 5 }), post("instagram:3", { likes: 9 })]);
  assert.equal(e.get("instagram:1"), 0.5);
});
test("every post needs exactly one usable verdict", () => {
  const posts = [post("x:1"), post("x:2")];
  assert.deepEqual(checkVerdicts(posts, [verdict("x:1"), verdict("x:2")]), []);
  const errs = checkVerdicts(posts, [verdict("x:1"), verdict("x:1"), verdict("x:9", { significance: 11, side: "other", headline: "y".repeat(80) })]).join("\n");
  for (const want of ["x:2: no verdict", "x:1: judged twice", "x:9: not a captured post", "significance", "side", "headline"]) assert.ok(errs.includes(want), want);
});
test("a life moment with few likes beats a popular but ordinary post", () => {
  const posts = [post("x:baby", { likes: 1 }), post("x:meme", { likes: 999 })];
  const [top] = choose(posts, [verdict("x:baby", { significance: 10 }), verdict("x:meme", { significance: 2 })], { max: 1 });
  assert.equal(top.id, "x:baby");
});
test("the same event on two platforms is one moment, keeping both and the better media", () => {
  const posts = [post("linkedin:1", { likes: 40, files: [] }), post("instagram:1", { likes: 70, files: [{ type: "video", file: "01.mp4" }] })];
  const picks = choose(posts, posts.map((p) => verdict(p.id, { event: "launch" })), { max: 5 });
  assert.equal(picks.length, 1);
  assert.deepEqual(picks[0].platforms.sort(), ["instagram", "linkedin"]);
  assert.equal(picks[0].likes, 110);
  assert.deepEqual(picks[0].media.map((m) => m.file), ["posts/instagram:1/01.mp4"]);
});
test("sensitive posts stay out until the person says yes", () => {
  const posts = [post("x:1"), post("x:2")];
  const v = [verdict("x:1", { significance: 10, sensitive: true }), verdict("x:2")];
  assert.deepEqual(choose(posts, v, {}).map((p) => p.id), ["x:2"]);
  v[0].approved = true;
  assert.equal(choose(posts, v, {}).length, 2);
});
test("focus changes what makes the cut; a mix keeps room for both sides", () => {
  const posts = Array.from({ length: 12 }, (_, i) => post("x:" + i));
  const v = posts.map((p, i) => verdict(p.id, { significance: i < 9 ? 8 : 6, side: i < 9 ? "professional" : "personal" }));
  const sides = (focus) => choose(posts, v, { focus, max: 6 }).filter((p) => p.side === "personal").length;
  assert.equal(sides("professional"), 0);
  assert.equal(sides("personal"), 3);
  assert.equal(sides("mix"), 2);
});
test("dropping and pinning by hand override the score", () => {
  const posts = [post("x:1"), post("x:2"), post("x:3")];
  const v = [verdict("x:1", { significance: 9, drop: true }), verdict("x:2", { significance: 1, keep: true }), verdict("x:3", { significance: 8 })];
  assert.deepEqual(choose(posts, v, { max: 1 }).map((p) => p.id), ["x:2"]);
});
test("the story goes straight to the posts, in date order", () => {
  const posts = [post("x:b", { date: "2026-09-01T12:00:00Z", likes: 5 }), post("x:a", { date: "2026-02-01T12:00:00Z", likes: null })];
  const capture = { year: 2026, posts, platforms: {} }, v = posts.map((p) => verdict(p.id));
  const plain = buildStory(capture, v, { name: "Sam" });
  assert.deepEqual(plain.slides.map((x) => x.type), ["intro", "moment", "moment", "outro"]);
  assert.deepEqual(plain.slides.slice(1, 3).map((x) => x.id), ["x:a", "x:b"]);
  assert.ok(plain.slides.every((x) => !("likes" in x) && !("comments" in x)), "no counts anywhere unless asked for");
});
test("stats are opt-in, come after the posts, and have honest totals", () => {
  const posts = [post("x:b", { date: "2026-09-01T12:00:00Z", likes: 5 }), post("x:a", { date: "2026-02-01T12:00:00Z", likes: null })];
  const s = buildStory({ year: 2026, posts, platforms: {} }, posts.map((p) => verdict(p.id)), { name: "Sam", stats: true });
  assert.deepEqual(s.slides.map((x) => x.type), ["intro", "moment", "moment", "numbers", "outro"]);
  assert.equal(s.slides[2].likes, 5);
  const n = s.slides[3];
  assert.deepEqual([n.posts, n.likes, n.months.length, n.months[1], n.months[8]], [2, 5, 12, 1, 1]);
});
test("building refuses incomplete judging", () => {
  assert.throws(() => buildStory({ year: 2026, posts: [post("x:1")], platforms: {} }, [], { name: "Sam" }), /no verdict/);
});

const pics = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ type: "image", file: `${String(i + from).padStart(2, "0")}.jpg` }));
test("a moment shows several photos from its post, up to four unless asked for", () => {
  const files = (v, n) => choose([post("x:1", { files: pics(n) })], [verdict("x:1", v)])[0].media.map((m) => m.file.split("/").pop());
  assert.deepEqual(files({}, 9), ["01.jpg", "02.jpg", "03.jpg", "04.jpg"]);
  assert.deepEqual(files({}, 2), ["01.jpg", "02.jpg"]);
  assert.deepEqual(files({ media: ["x:1/07.jpg", "x:1/02.jpg"] }, 9), ["07.jpg", "02.jpg"], "a list is kept in its order");
  assert.deepEqual(files({ media: "x:1/07.jpg" }, 9), ["07.jpg", "01.jpg", "02.jpg", "03.jpg"], "one name is the lead, the rest follow");
});
test("a cross-posted album isn't shown twice", () => {
  const posts = [post("linkedin:1", { files: pics(3) }), post("instagram:1", { files: pics(5) })];
  const [m] = choose(posts, posts.map((p) => verdict(p.id, { event: "a" })));
  assert.equal(m.media.length, 4);
  assert.ok(m.media.every((f) => f.file.startsWith("posts/instagram:1/")));
});
test("naming a picture that isn't there is an error, not a silent swap", () => {
  const errs = checkVerdicts([post("x:1", { files: pics(2) })], [verdict("x:1", { media: ["x:1/01.jpg", "x:1/09.jpg"] })]);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /x:1\/09\.jpg/);
});
test("more than six photos is refused", () => {
  assert.match(checkVerdicts([post("x:1", { files: pics(9) })], [verdict("x:1", { media: pics(7).map((f) => "x:1/" + f.file) })])[0], /at most 6/);
});
test("a moment can borrow photos from another post, and use the day it happened", () => {
  const posts = [post("x:1", { files: pics(1), date: "2026-06-15T12:00:00Z", likes: 4 }), post("x:2", { files: pics(3), date: "2026-06-22T12:00:00Z", likes: 90 })];
  const v = [verdict("x:1", { media: ["01.jpg", "x:2/03.jpg"], date: "2026-06-13" }), verdict("x:2")];
  assert.deepEqual(checkVerdicts(posts, v), []);
  const m = choose(posts, v).find((p) => p.id === "x:1");
  assert.deepEqual(m.media.map((f) => f.file), ["posts/x:1/01.jpg", "posts/x:2/03.jpg"]);
  assert.equal(m.likes, 4, "borrowing a photo doesn't borrow its likes");
  assert.equal(new Date(m.date).getDate(), 13);
  assert.match(checkVerdicts(posts, [verdict("x:1", { date: "June" }), verdict("x:2")])[0], /date/);
});
test("moments that missed the cut are reported, with sensitive ones marked", () => {
  const posts = [post("x:1"), post("x:2"), post("x:3"), post("x:4")];
  const v = [verdict("x:1", { significance: 9 }), verdict("x:2", { significance: 6 }), verdict("x:3", { sensitive: true }), verdict("x:4", { significance: 2 })];
  assert.deepEqual(leftOut(posts, v, { max: 1 }).map((m) => [m.id, m.why]), [["x:2", "scored lower"], ["x:3", "sensitive, ask first"]]);
});
test("a month without a day sorts to the end of that month and hides the day", () => {
  const posts = [post("x:1", { date: "2026-09-16T12:00:00Z" }), post("x:2", { date: "2026-08-20T12:00:00Z" }), post("x:3", { date: "2026-09-01T12:00:00Z" })];
  const picks = choose(posts, [verdict("x:1", { date: "2026-08" }), verdict("x:2"), verdict("x:3")]);
  assert.deepEqual(picks.map((p) => p.id), ["x:2", "x:1", "x:3"]);
  assert.equal(picks[1].monthOnly, true);
  assert.deepEqual(checkVerdicts(posts.slice(0, 1), [verdict("x:1", { date: "2026-08" })]), []);
});
