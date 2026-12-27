import test from "node:test";
import assert from "node:assert/strict";
import * as stories from "../skills/life-wrapped/scripts/lib/platforms/stories.mjs";
import { buildStory, checkVerdicts } from "../skills/life-wrapped/scripts/lib/story.mjs";

const key = Buffer.from("4055130641179000000").toString("base64");
const style = `background-image: url("https://scontent-x.cdninstagram.com/v/a_n.jpg?stp=dst-jpg&ig_cache_key=${encodeURIComponent(key)}.3-ccb7-5&ccb=7-5");`;

test("an archive tile gives the story's id, time and picture", () => {
  const p = stories.toPost({ style });
  assert.equal(p.id, "stories:4055130641179000000");
  assert.equal(p.date.slice(0, 10), "2026-12-18");
  assert.equal(p.own, true);
  assert.deepEqual(p.media.map((m) => [m.type, new URL(m.url).hostname]), [["image", "scontent-x.cdninstagram.com"]]);
});
test("tiles without a story id are skipped", () => {
  assert.equal(stories.toPost({ style: 'background-image: url("https://scontent-x.cdninstagram.com/a.jpg")' }), null);
  assert.equal(stories.toPost({ style: null }), null);
});
test("stories needn't each be judged, but a judged one is checked and used", () => {
  const p = { ...stories.toPost({ style }), folder: "posts/s", files: [{ type: "image", file: "01.jpg" }] };
  const post = { id: "x:1", platform: "x", date: "2026-01-01T12:00:00Z", files: [], folder: "posts/x" };
  const v = [{ id: "x:1", significance: 8, side: "personal", headline: "A" }];
  assert.deepEqual(checkVerdicts([post, p], v), []);
  assert.match(checkVerdicts([post, p], [...v, { id: p.id, significance: 99, side: "personal", headline: "B" }]).join(), /significance/);
  const s = buildStory({ year: 2026, posts: [post, p], platforms: {} }, [...v, { id: p.id, significance: 8, side: "personal", headline: "B" }], { name: "Sam", stats: true });
  assert.equal(s.slides.filter((x) => x.type === "moment").length, 2);
  assert.equal(s.slides.find((x) => x.type === "numbers").posts, 1, "stories aren't posts in the totals");
});
