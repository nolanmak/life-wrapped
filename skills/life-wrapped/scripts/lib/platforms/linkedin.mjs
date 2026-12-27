import { linkedinDate, linkedinUrn } from "../ids.mjs";

export const home = "https://www.linkedin.com/in/me/";
export const handleFrom = (url) => /linkedin\.com\/in\/([^/?#]+)/.exec(url ?? "")?.[1];
export const signedOut = (url) => /\/(authwall|login|checkpoint|signup|uas)\b/.test(url ?? "");
export const feed = (handle) => `https://www.linkedin.com/in/${handle}/recent-activity/all/`;

export const card = "[role=listitem][componentkey^='update-card']";
const FIELDS = {
  analytics: "a[href*='/analytics/post-summary/']@href",
  link: "a[href*='urn:li:']@href",
  text: ":scope",
  body: "[data-testid=expandable-text-box]",
};
export const read = async (tab) => (await tab.extract(card, FIELDS)).map((r) => toPost(r)).filter(Boolean);

const int = (s) => Number(String(s).replace(/,/g, ""));

/** Reactions, comments and reposts are bare numbers at the end of the card. */
export function counts(text, body) {
  let tail = (text ?? "").replace(/\u200b/g, " ").replace(/\s+/g, " ");
  const end = (body ?? "").replace(/\s+/g, " ").trim().slice(-40);
  const cut = end ? tail.lastIndexOf(end) : -1;
  if (cut >= 0) tail = tail.slice(cut + end.length);
  const views = /([\d,]+) impressions/.exec(tail)?.[1];
  tail = tail.replace(/[\d,]+ impressions.*$/, "").replace(/View analytics.*$/, "").trim();
  const run = /((?:(?:^|\s)[\d,]+)+)$/.exec(tail)?.[1].trim().split(" ").slice(-3).map(int) ?? [];
  return { likes: run[0] ?? 0, comments: run[1] ?? 0, shares: run[2] ?? 0, views: views ? int(views) : null };
}

/** "+16" on the last tile: LinkedIn shows five pictures and hides the rest. */
export const hiddenPictures = (text) => Number(/\s\+(\d+)(?=(?:\s[\d,]+){0,3}\s*\u200b?\s*(?:[\d,]+ impressions|View analytics|$))/.exec(text ?? "")?.[1] ?? 0);

/** Counts from the post's own page, keeping what the feed knew if they are missing. */
export function cardCounts(text, body, known) {
  const c = counts(text, body);
  return { likes: c.likes || known.likes, comments: c.comments || known.comments, shares: c.shares || known.shares, views: c.views ?? known.views };
}

export function toPost(r, plainRepost = false) {
  // The analytics link only exists on the user's own posts. It also names the
  // outer post when they quote someone else's.
  const urn = linkedinUrn(r.analytics) ?? linkedinUrn(r.link);
  if (!urn) return null;
  const repost = plainRepost || !r.analytics && /reposted this/.test((r.text ?? "").slice(0, 200));
  const own = !plainRepost && Boolean(r.analytics) || (!repost && /• You\b/.test((r.text ?? "").slice(0, 300)));
  return {
    id: `linkedin:${urn.id}`, platform: "linkedin", key: urn.id,
    url: `https://www.linkedin.com/feed/update/urn:li:${urn.type}:${urn.id}/`,
    date: linkedinDate(urn.id).toISOString(), own, repost, text: r.body ?? "", ...counts(r.text, r.body),
  };
}

const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/** LinkedIn's public embed page lists plain MP4s and larger images. */
export function embedMedia(html) {
  const media = [];
  for (const m of html.matchAll(/data-sources="([^"]+)"/g)) {
    try {
      const best = JSON.parse(unescape(m[1])).filter((s) => s.type === "video/mp4").sort((a, b) => (b["data-bitrate"] ?? 0) - (a["data-bitrate"] ?? 0))[0];
      if (best) media.push({ type: "video", url: best.src });
    } catch { /* not a source list */ }
  }
  const seen = new Set();
  for (const m of html.matchAll(/data-delayed-url="(https:\/\/media\.licdn\.com\/[^"]+)"/g)) {
    const url = unescape(m[1]);
    if (/profile-|company-logo|company-background/.test(url) || seen.has(url)) continue;
    seen.add(url);
    media.push({ type: "image", url });
  }
  return media;
}

export async function detail(tab, post, fetchText) {
  const type = /urn:li:(\w+):/.exec(post.url)[1];
  const embed = `https://www.linkedin.com/embed/feed/update/urn:li:${type}:${post.key}`;
  await tab.goto(post.url);
  let media = [];
  const notes = [];
  try { media = embedMedia(await fetchText(embed)); }
  catch (e) { notes.push(`The public embed page is not available (${e.message}); this post may be limited to connections.`); }
  return { media, notes, embed, card, body: "[data-testid=expandable-text-box]" };
}

// The activity feed sometimes fails on its second page (LinkedIn redirects to
// /404/). Creator analytics lists the user's posts by date range, so it is read
// month by month as a second source.
export const broken = (url) => /linkedin\.com\/404/.test(url ?? "");
const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function months(range, now = new Date()) {
  return Array.from({ length: 12 }, (_, m) => ({ start: new Date(range.year, m, 1), end: new Date(range.year, m + 1, 1) })).filter((r) => r.start <= now);
}
export function analyticsPages(range, now = new Date()) {
  return months(range, now).map(({ start, end }) => {
    const last = new Date(end.getFullYear(), end.getMonth(), 0);
    return `https://www.linkedin.com/analytics/creator/top-posts/?timeRange=custom&startDate=${day(start)}&endDate=${day(last > now ? now : last)}&metricType=IMPRESSIONS`;
  });
}
export function fromAnalytics(r) {
  return toPost({ analytics: r.an, link: r.an, text: r.t, body: "" }, /^.{0,120}? reposted this/.test(r.t ?? ""));
}
/** The page lists at most about 50 posts, most seen first. */
export const maybeCut = (posts, month) => posts.length >= 48 && new Date(posts.at(-1).date) >= month.start && new Date(posts.at(-1).date) < month.end;

export async function readAnalytics(tab, range, wait) {
  const posts = [], cut = [];
  const pages = analyticsPages(range), spans = months(range);
  for (const [i, url] of pages.entries()) {
    await tab.goto(url);
    let rows = [];
    for (let n = 0; n < 6 && !rows.length; n++) { await wait(2500); rows = await tab.extract("li:has(a[href*='/analytics/post-summary/'])", { an: "a[href*='/analytics/post-summary/']@href", t: ":scope" }); }
    const found = rows.map(fromAnalytics).filter(Boolean);
    posts.push(...found);
    if (!found.length || maybeCut(found, spans[i])) cut.push(day(spans[i].start).slice(0, 7));
  }
  return { posts, unsure: cut };
}
