import test from "node:test";
import assert from "node:assert/strict";
import { Collector, scrollFeed, yearRange } from "../skills/life-wrapped/scripts/lib/collect.mjs";

const post = (id, date, extra = {}) => ({ id, date, own: true, ...extra });
const range = yearRange(2026);

test("the year is the local calendar year, end exclusive", () => {
  assert.equal(range.start.getTime(), new Date(2026, 0, 1).getTime());
  assert.equal(range.end.getTime(), new Date(2027, 0, 1).getTime());
});
test("keeps one copy of a post and fills in fields a later read adds", () => {
  const c = new Collector(range);
  assert.equal(c.add([post("a", "2026-05-01T12:00:00Z", { text: "" })]), 1);
  assert.equal(c.add([post("a", "2026-05-01T12:00:00Z", { text: "hello" })]), 0);
  assert.equal(c.inRange()[0].text, "hello");
});
test("old pinned posts at the top do not end the scroll", () => {
  const c = new Collector(range, { olderToStop: 2 });
  c.add([post("p1", "2020-01-01T12:00:00Z", { pinned: true }), post("p2", "2020-01-02T12:00:00Z", { pinned: true }), post("a", "2026-12-01T12:00:00Z")]);
  assert.equal(c.reachedStart(), false);
});
test("one out-of-order old post does not end the scroll; a run of them does", () => {
  const c = new Collector(range, { olderToStop: 2 });
  c.add([post("a", "2026-03-01T12:00:00Z"), post("old", "2025-12-01T12:00:00Z"), post("b", "2026-02-01T12:00:00Z")]);
  assert.equal(c.reachedStart(), false);
  c.add([post("o2", "2025-11-01T12:00:00Z"), post("o3", "2025-10-01T12:00:00Z")]);
  assert.equal(c.reachedStart(), true);
});
test("reposts never end the scroll: their id dates the original, not the repost", () => {
  const c = new Collector(range, { olderToStop: 2 });
  c.add([post("r1", "2024-01-01T12:00:00Z", { own: false }), post("r2", "2024-01-02T12:00:00Z", { own: false })]);
  assert.equal(c.reachedStart(), false);
});
test("scrollFeed reports why it stopped", async () => {
  const pages = [[post("a", "2026-06-01T12:00:00Z")], [post("b", "2025-06-01T12:00:00Z")], [post("c", "2025-05-01T12:00:00Z")]];
  let i = 0;
  const done = await scrollFeed({ collector: new Collector(range, { olderToStop: 2 }), read: async () => pages[Math.min(i++, 2)], scroll: async () => {}, wait: async () => {} });
  assert.equal(done.stopped, "reached-start-of-year");

  const ended = await scrollFeed({ collector: new Collector(range), read: async () => pages[0], scroll: async () => {}, wait: async () => {}, stallLimit: 3 });
  assert.equal(ended.stopped, "feed-stopped-loading");

  let n = 0;
  const capped = await scrollFeed({ collector: new Collector(range), read: async () => [post("x" + n++, "2026-06-01T12:00:00Z")], scroll: async () => {}, wait: async () => {}, maxScrolls: 4 });
  assert.equal(capped.stopped, "scroll-limit");
});
test("a picture that loads after the first read is still picked up", () => {
  const c = new Collector(range);
  c.add([post("a", "2026-05-01T12:00:00Z", { media: [] })]);
  c.add([post("a", "2026-05-01T12:00:00Z", { media: [{ type: "image", url: "u" }] })]);
  assert.equal(c.inRange()[0].media.length, 1);
});
