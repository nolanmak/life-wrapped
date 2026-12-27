import test from "node:test";
import assert from "node:assert/strict";
import { snowflakeDate, linkedinDate, instagramDate, instagramCode, linkedinUrn } from "../skills/life-wrapped/scripts/lib/ids.mjs";

// Made-up ids with the real layout: time in the high bits.
test("an X status id carries its posting time", () => {
  assert.equal(snowflakeDate("1212092628029698048").toISOString().slice(0, 10), "2019-12-31");
});
test("a LinkedIn activity id carries its posting time", () => {
  assert.equal(linkedinDate("7540917773330994823").toISOString().slice(0, 10), "2026-12-21");
});
test("an Instagram shortcode carries its posting time", () => {
  assert.equal(instagramDate("DhGuJGh9Mux").toISOString().slice(0, 10), "2026-12-18");
});
test("shortcodes come from post, reel and username-prefixed links", () => {
  for (const u of ["https://www.instagram.com/p/DhGuJGh9Mux/", "https://www.instagram.com/someone/p/DhGuJGh9Mux/?x=1", "https://www.instagram.com/reel/DhGuJGh9Mux/"])
    assert.equal(instagramCode(u), "DhGuJGh9Mux");
  assert.equal(instagramCode("https://www.instagram.com/someone/"), null);
});
test("LinkedIn urns come from feed, analytics and percent-encoded links", () => {
  assert.deepEqual(linkedinUrn("https://www.linkedin.com/feed/update/urn:li:ugcPost:7539416391478335111/"), { type: "ugcPost", id: "7539416391478335111" });
  assert.deepEqual(linkedinUrn("https://www.linkedin.com/analytics/post-summary/urn%3Ali%3Aactivity%3A7528874484603999879/"), { type: "activity", id: "7528874484603999879" });
  assert.equal(linkedinUrn("https://www.linkedin.com/in/someone/"), null);
  assert.equal(linkedinUrn(null), null);
});
