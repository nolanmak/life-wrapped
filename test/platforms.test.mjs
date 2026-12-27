import test from "node:test";
import assert from "node:assert/strict";
import * as linkedin from "../skills/life-wrapped/scripts/lib/platforms/linkedin.mjs";
import * as instagram from "../skills/life-wrapped/scripts/lib/platforms/instagram.mjs";
import * as x from "../skills/life-wrapped/scripts/lib/platforms/x.mjs";
import * as facebook from "../skills/life-wrapped/scripts/lib/platforms/facebook.mjs";

test("LinkedIn: own post with counts, impressions and mentions", () => {
  const p = linkedin.toPost({
    analytics: "https://www.linkedin.com/analytics/post-summary/urn:li:activity:7540917773330994823/",
    link: "https://www.linkedin.com/feed/update/urn:li:activity:7540917773330994823/",
    text: "Feed post Sam Rivera • You Baker with Lee • 6d • We opened in 2026 … more 15 2 4 \u200b 1,621 impressions View analytics View analytics",
    body: "We opened in 2026",
  });
  assert.equal(p.id, "linkedin:7540917773330994823");
  assert.equal(p.own, true);
  assert.equal(p.text, "We opened in 2026");
  assert.deepEqual([p.likes, p.comments, p.shares, p.views], [15, 2, 4, 1621]);
  assert.equal(p.date.slice(0, 10), "2026-12-21");
});
test("LinkedIn: a body ending in a number is not read as a count", () => {
  assert.deepEqual(linkedin.counts("Feed post Sam • You 1w • Best year: 2026 15 View analytics", "Best year: 2026"), { likes: 15, comments: 0, shares: 0, views: null });
});
test("LinkedIn: a repost is not the user's post", () => {
  const p = linkedin.toPost({ analytics: null, link: "https://www.linkedin.com/feed/update/urn:li:ugcPost:7539416391478335111/", text: "Feed post Sam Rivera reposted this Lee • 1st 1w • hi 60", body: "hi" });
  assert.equal(p.own, false);
  assert.equal(p.repost, true);
});
test("LinkedIn: items without a post id are dropped", () => {
  assert.equal(linkedin.toPost({ text: "Filter by: All" }), null);
});
test("LinkedIn: embed page gives best mp4, full images and skips avatars", () => {
  const html = `<video data-sources="[{&quot;src&quot;:&quot;https://dms.licdn.com/a.mp4?e=1&amp;t=lo&quot;,&quot;type&quot;:&quot;video/mp4&quot;,&quot;data-bitrate&quot;:100},{&quot;src&quot;:&quot;https://dms.licdn.com/b.mp4?e=1&amp;t=hi&quot;,&quot;type&quot;:&quot;video/mp4&quot;,&quot;data-bitrate&quot;:900}]"></video>
  <img data-delayed-url="https://media.licdn.com/dms/image/v2/D5/image-shrink_800/x/0/1?e=2&amp;t=z"><img data-delayed-url="https://media.licdn.com/dms/image/v2/D5/profile-displayphoto-shrink_100_100/x">`;
  assert.deepEqual(linkedin.embedMedia(html), [
    { type: "video", url: "https://dms.licdn.com/b.mp4?e=1&t=hi" },
    { type: "image", url: "https://media.licdn.com/dms/image/v2/D5/image-shrink_800/x/0/1?e=2&t=z" },
  ]);
});

test("Instagram: grid rows give id, date, pin and collab author", () => {
  const p = instagram.toPost({ href: "https://www.instagram.com/friend/p/DhGuJGh9Mux/", icon: "Pinned post icon", alt: "x" }, "sam");
  assert.equal(p.id, "instagram:DhGuJGh9Mux");
  assert.equal(p.pinned, true);
  assert.equal(p.author, "friend");
  assert.equal(p.collab, true);
  assert.equal(p.date.slice(0, 10), "2026-12-18");
});
test("Instagram: post JSON gives counts, caption and every carousel item at its largest", () => {
  const item = { code: "ABC", taken_at: 1780000000, like_count: 44, comment_count: 2, caption: { text: "Hello!" }, user: { username: "sam" },
    image_versions2: { candidates: [{ url: "https://c.cdninstagram.com/cover.jpg", width: 9, height: 9 }] },
    carousel_media: [
      { image_versions2: { candidates: [{ url: "https://c.cdninstagram.com/s.jpg", width: 100, height: 100 }, { url: "https://c.cdninstagram.com/l.jpg", width: 1440, height: 1800 }] } },
      { video_versions: [{ url: "https://c.cdninstagram.com/v.mp4", width: 720, height: 1280 }], image_versions2: { candidates: [{ url: "https://c.cdninstagram.com/p.jpg", width: 720, height: 1280 }] } },
    ] };
  const other = { code: "OTHER", like_count: 9, image_versions2: { candidates: [] } };
  const d = instagram.detail([JSON.stringify({ a: [{ b: other }, { c: item }] }), "not json"], "ABC");
  assert.deepEqual([d.likes, d.comments, d.text, d.author], [44, 2, "Hello!", "sam"]);
  assert.deepEqual(d.media.map((m) => [m.type, m.url.split("/").pop()]), [["image", "l.jpg"], ["video", "v.mp4"]]);
  assert.equal(instagram.detail(["{}"], "ABC"), null);
});
test("Instagram: hidden like counts are unknown, not zero", () => {
  const d = instagram.detail([JSON.stringify({ code: "ABC", like_and_view_counts_disabled: true, like_count: 3, comment_count: 1, image_versions2: { candidates: [] } })], "ABC");
  assert.equal(d.likes, null);
});

test("X: counts come from the action-bar label", () => {
  const p = x.toPost({ href: "https://x.com/Sam/status/2133636915592877703", time: "2026-12-17T18:54:16.000Z", text: "hi", group: "3 replies, 2 reposts, 1,012 likes, Liked, 1 bookmark, 5021 views" }, "sam");
  assert.deepEqual([p.comments, p.shares, p.likes, p.views, p.own], [3, 2, 1012, 5021, true]);
});
test("X: someone else's post on the timeline is a repost", () => {
  assert.equal(x.toPost({ href: "https://x.com/lee/status/2133636915592877703", time: "2026-12-17T18:54:16.000Z", social: "Sam reposted" }, "sam").own, false);
});

const snap = `- heading "Posts" level=2
- heading "Sam Rivera is with Lee at Lake Placid, New York." level=3
  - link "Sam Rivera" [ref=e1]
- link "December 18 at 4:29 PM" [ref=e2]
- text "Shared with Public"
- button "Actions for this post by Sam Rivera" [ref=e3]
- text "Lake \\"day one\\""
- link "May be an image of lake" [ref=e4]
- button "Like: 12 people" [ref=e5]
- button "React with Like to Sam Rivera's post" [ref=e6]
- button "Share Sam Rivera's post, 1 share" [ref=e7]
- button "134 views" [ref=e8]
- heading "Sam Rivera" level=3
- link "November 24, 2025" [ref=e9]
- button "Actions for this post by Sam Rivera" [ref=e10]
- text "potluck"
- button "React with Like to Sam Rivera's post" [ref=e11]`;
test("Facebook: posts are read from the accessibility snapshot", () => {
  const [a, b] = facebook.parseSnapshot(snap, new Date(2026, 11, 27));
  assert.equal(a.text, 'Lake "day one"');
  assert.deepEqual([a.likes, a.shares, a.views], [12, 1, 134]);
  assert.equal(a.title, "Sam Rivera is with Lee at Lake Placid, New York.");
  assert.equal(new Date(a.date).getDate(), 18);
  assert.equal(new Date(b.date).getFullYear(), 2025);
  assert.notEqual(a.id, b.id);
  assert.equal(b.likes, null, "no reaction label means unknown, not zero");
});
test("Facebook: a year-less date in the future means last year", () => {
  assert.equal(facebook.parseDate("December 30", new Date(2026, 11, 27)).getFullYear(), 2025);
  assert.equal(facebook.parseDate("3d", new Date(2026, 11, 27)).getDate(), 24);
  assert.equal(facebook.parseDate("Yesterday at 9:00 AM", new Date(2026, 11, 27)).getDate(), 26);
  assert.equal(facebook.parseDate("Philadelphia", new Date(2026, 11, 27)), null);
});
