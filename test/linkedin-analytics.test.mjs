import test from "node:test";
import assert from "node:assert/strict";
import * as linkedin from "../skills/life-wrapped/scripts/lib/platforms/linkedin.mjs";
import { yearRange } from "../skills/life-wrapped/scripts/lib/collect.mjs";

const range = yearRange(2026);
const row = (id, verb = "posted") => ({ an: `https://www.linkedin.com/analytics/post-summary/urn:li:activity:${id}`, t: `Sam Rivera ${verb} this • 6mo 6mo Hello` });

test("one analytics page per month, never past today", () => {
  const urls = linkedin.analyticsPages(range, new Date(2026, 2, 10));
  assert.equal(urls.length, 3);
  assert.match(urls[0], /startDate=2026-01-01&endDate=2026-01-31/);
  assert.match(urls[2], /startDate=2026-03-01&endDate=2026-03-10/);
  assert.equal(linkedin.analyticsPages(range, new Date(2027, 5, 1)).length, 12);
});
test("analytics rows become own posts; plain reposts do not", () => {
  const p = linkedin.fromAnalytics(row("7540917773330994823"));
  assert.equal(p.id, "linkedin:7540917773330994823");
  assert.equal(p.own, true);
  assert.equal(linkedin.fromAnalytics(row("7540917773330994823", "reposted")).own, false);
});
test("a full page whose last row is still from that month may be missing posts", () => {
  const month = { start: new Date(2026, 11, 1), end: new Date(2027, 0, 1) };
  const inMonth = linkedin.fromAnalytics(row("7540917773330994823"));
  const older = linkedin.fromAnalytics(row("7368629193725367943"));
  const fill = (last) => [...Array(48).fill(inMonth), last];
  assert.equal(linkedin.maybeCut(fill(inMonth), month), true);
  assert.equal(linkedin.maybeCut(fill(older), month), false, "older posts at the bottom mean the month's own are all above");
  assert.equal(linkedin.maybeCut([inMonth], month), false);
});
test("LinkedIn's own error page is recognised", () => {
  assert.equal(linkedin.broken("https://www.linkedin.com/404/"), true);
  assert.equal(linkedin.broken("https://www.linkedin.com/in/sam/recent-activity/all/"), false);
});
test("hidden pictures are counted from the tile, not from the text", () => {
  assert.equal(linkedin.hiddenPictures("ILY. +16 102 28 2 \u200b 3,360 impressions View analytics"), 16);
  assert.equal(linkedin.hiddenPictures("call +15 people now 102 28 2 3,360 impressions"), 0);
});
