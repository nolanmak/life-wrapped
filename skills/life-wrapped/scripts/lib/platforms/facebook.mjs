import { createHash } from "node:crypto";

// Facebook hides post ids and scrambles the date in the markup, but its
// accessibility labels are clean, so posts are read from the snapshot.
export const home = "https://www.facebook.com/me";
export const handleFrom = (url) => /facebook\.com\/(profile\.php\?id=\d+|[^/?#]+)/.exec(url ?? "")?.[1];
export const signedOut = (url) => /\/(login|checkpoint)/.test(url ?? "");
export const feed = (handle) => `https://www.facebook.com/${handle}`;
export const read = async (tab) => parseSnapshot(await tab.snapshot(), new Date());

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
export function parseDate(label, now) {
  const rel = /^(\d+)\s?(m|h|d|w)$/.exec(label);
  if (rel) return new Date(now - rel[1] * { m: 6e4, h: 36e5, d: 864e5, w: 6048e5 }[rel[2]]);
  if (/^yesterday\b/i.test(label)) return new Date(now - 864e5);
  const m = /^([A-Z][a-z]+) (\d{1,2})(?:, (\d{4}))?(?: at .*)?$/.exec(label);
  const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  if (month < 0) return null;
  const date = new Date(Number(m[3] ?? now.getFullYear()), month, Number(m[2]), 12);
  if (!m[3] && date > now) date.setFullYear(date.getFullYear() - 1);
  return date;
}

export function parseSnapshot(snapshot, now) {
  const rows = [...snapshot.matchAll(/^\s*- (\w+) "((?:[^"\\]|\\.)*)"/gm)].map((m) => ({ role: m[1], name: m[2].replace(/\\(.)/g, "$1") }));
  const posts = [];
  let title = "", date = null, post = null;
  for (const { role, name } of rows) {
    if (role === "heading") { title = name; date = null; post = null; continue; }
    if (role === "link" && !post) { date = parseDate(name, now) ?? date; continue; }
    if (role === "button" && /^Actions for this post by /.test(name)) {
      if (date) posts.push((post = { platform: "facebook", title, author: name.slice(25), date: date.toISOString(), own: true, repost: false, text: "", likes: null, comments: null, shares: null, views: null }));
      continue;
    }
    if (!post) continue;
    if (/^React with Like|^See insights/.test(name)) post.done = true;
    if (role === "text" && !post.done && name !== "…" && !/^[\d:/]+$/.test(name)) post.text += (post.text ? "\n" : "") + name;
    const n = (re) => { const m = re.exec(name); return m && Number(m[1].replace(/,/g, "")); };
    if (role !== "button") continue;
    if (/^(Like|Love|Care|Haha|Wow|Sad|Angry): /.test(name)) post.likes = (post.likes ?? 0) + (n(/: ([\d,]+)/) ?? 0);
    post.shares = n(/post, ([\d,]+) shares?$/) ?? post.shares;
    post.comments = n(/^([\d,]+) comments?$/) ?? post.comments;
    post.views = n(/^([\d,]+) views?$/) ?? post.views;
  }
  return posts.map(({ done, ...p }) => {
    const key = createHash("sha256").update(p.date.slice(0, 10) + p.title + p.text.slice(0, 80)).digest("hex").slice(0, 12);
    return { id: `facebook:${key}`, key, url: null, ...p };
  });
}
