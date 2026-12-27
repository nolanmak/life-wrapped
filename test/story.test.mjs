import test from "node:test";
import assert from "node:assert/strict";
import { engagement, checkVerdicts, choose, buildStory } from "../skills/life-wrapped/scripts/lib/story.mjs";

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
  assert.equal(picks[0].media.file, "posts/instagram:1/01.mp4");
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
test("the story runs in date order, between an opening and a close, with honest totals", () => {
  const posts = [post("x:b", { date: "2026-09-01T12:00:00Z", likes: 5 }), post("x:a", { date: "2026-02-01T12:00:00Z", likes: null })];
  const s = buildStory({ year: 2026, posts, platforms: {} }, posts.map((p) => verdict(p.id)), { name: "Sam" });
  assert.deepEqual(s.slides.map((x) => x.type), ["intro", "numbers", "moment", "moment", "outro"]);
  assert.deepEqual(s.slides.slice(2, 4).map((x) => x.id), ["x:a", "x:b"]);
  const n = s.slides[1];
  assert.deepEqual([n.posts, n.likes, n.months.length, n.months[1], n.months[8]], [2, 5, 12, 1, 1]);
});
test("building refuses incomplete judging", () => {
  assert.throws(() => buildStory({ year: 2026, posts: [post("x:1")], platforms: {} }, [], { name: "Sam" }), /no verdict/);
});
