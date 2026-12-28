import test from "node:test";
import assert from "node:assert/strict";
import { FORMATS, fitTo } from "../skills/life-wrapped/scripts/lib/formats.mjs";
import { BAR } from "../skills/life-wrapped/scripts/lib/music.mjs";
import { timeline } from "../skills/life-wrapped/scripts/lib/render.mjs";
import { buildStory } from "../skills/life-wrapped/scripts/lib/story.mjs";

const photos = (n) => Array.from({ length: n }, (_, i) => ({ type: "image", file: `${i}.jpg` }));
const moment = (i, o = {}) => ({ id: "x:" + i, score: 1 - i / 100, keep: false, date: `2026-${String((i % 12) + 1).padStart(2, "0")}-01T12:00:00Z`, media: photos(4), ...o });
const length = (moments) => timeline([{ type: "intro" }, ...moments.map((m) => ({ type: "moment", ...m })), { type: "outro" }]).duration;

test("a fitted cut fills the time without going over", () => {
  for (const seconds of [30, 60, 88, 180]) {
    const got = length(fitTo(Array.from({ length: 80 }, (_, i) => moment(i)), seconds));
    assert.ok(got <= seconds + 1e-6, `${got} > ${seconds}`);
    assert.ok(got > seconds - 2 * BAR, `${got} leaves too much of ${seconds} unused`);
  }
});
test("the best moments get in, and get more photos than the rest", () => {
  const cut = fitTo(Array.from({ length: 80 }, (_, i) => moment(i)), 88);
  const ids = cut.map((m) => Number(m.id.slice(2))).sort((a, b) => a - b);
  assert.deepEqual(ids, ids.map((_, i) => i), "no gaps in the ranking");
  assert.equal(cut.find((m) => m.id === "x:0").media.length, 4);
  assert.equal(cut.find((m) => m.id === "x:" + ids.at(-1)).media.length, 2);
  assert.deepEqual(cut.map((m) => m.date), cut.map((m) => m.date).sort(), "still in date order");
});
test("moments someone insisted on beat better-scored ones", () => {
  const list = [...Array.from({ length: 60 }, (_, i) => moment(i)), moment(99, { keep: true })];
  assert.ok(fitTo(list, 60).some((m) => m.id === "x:99"));
});
test("too many must-haves for the time is an error that says what to do", () => {
  assert.throws(() => fitTo(Array.from({ length: 60 }, (_, i) => moment(i, { keep: true })), 60), /keep.*60 seconds/s);
});
test("a short list isn't padded", () => {
  assert.equal(fitTo([moment(0), moment(1)], 88).length, 2);
});
test("the reel fits under Instagram's 90 seconds and leaves the sound to them", () => {
  assert.ok(FORMATS.reel.seconds < 90);
  assert.equal(FORMATS.reel.music, "none");
  assert.equal(FORMATS.professional.focus, "professional");
  assert.ok(FORMATS.deep.max >= 100);
});
test("buildStory honours a time limit", () => {
  const posts = Array.from({ length: 70 }, (_, i) => ({ id: "x:" + i, platform: "x", date: `2026-01-01T12:00:00Z`, likes: i, folder: "p", files: photos(4) }));
  const v = posts.map((p) => ({ id: p.id, significance: 8, side: "personal", headline: "H" }));
  assert.ok(timeline(buildStory({ year: 2026, posts, platforms: {} }, v, { name: "S", max: 100, seconds: 60 }).slides).duration <= 60 + 1e-6);
});
