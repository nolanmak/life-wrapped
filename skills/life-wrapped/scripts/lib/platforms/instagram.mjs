import { instagramCode, instagramDate } from "../ids.mjs";

export const home = "https://www.instagram.com/";
export const signedOut = (url) => /\/accounts\/login/.test(url ?? "");
export const feed = (handle) => `https://www.instagram.com/${handle}/`;
export async function handle(tab) {
  const rows = await tab.extract("a[href] img[alt$=\"'s profile picture\"]", { alt: ":scope@alt" });
  return rows[0]?.alt?.replace(/'s profile picture$/, "");
}

const FIELDS = { href: ":scope@href", icon: "svg@aria-label", alt: "img@alt" };
export const read = async (tab, me) => (await tab.extract("a[href*='/p/'],a[href*='/reel/']", FIELDS)).map((r) => toPost(r, me)).filter(Boolean);

export function toPost(r, me) {
  const key = instagramCode(r.href);
  if (!key) return null;
  const author = /instagram\.com\/([\w.]+)\/(?:p|reel|tv)\//.exec(r.href)?.[1] ?? me;
  return {
    id: `instagram:${key}`, platform: "instagram", key, url: `https://www.instagram.com/p/${key}/`,
    date: instagramDate(key).toISOString(), own: true, repost: false, pinned: /pinned/i.test(r.icon ?? ""),
    author, collab: author.toLowerCase() !== me.toLowerCase(), text: "", likes: null, comments: null, shares: null, views: null,
  };
}

const largest = (list) => [...(list ?? [])].sort((a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0))[0]?.url;
const mediaOf = (o) => {
  const video = largest(o.video_versions);
  const image = largest(o.image_versions2?.candidates);
  return video ? { type: "video", url: video, poster: image } : image ? { type: "image", url: image } : null;
};

/** Find the post `code` in the JSON that Instagram ships inside the page. */
export function detail(scripts, code) {
  let best = null;
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    if (o.code === code && (o.image_versions2 || o.video_versions || o.carousel_media) && (!best || Object.keys(o).length > Object.keys(best).length)) best = o;
    for (const v of Object.values(o)) walk(v);
  };
  for (const s of scripts) if (s?.includes(code)) try { walk(JSON.parse(s)); } catch { /* JavaScript, not data */ }
  if (!best) return null;
  return {
    likes: best.like_and_view_counts_disabled ? null : best.like_count ?? null,
    comments: best.comment_count ?? null,
    views: best.play_count ?? best.view_count ?? null,
    text: best.caption?.text ?? "",
    author: best.user?.username,
    media: (best.carousel_media?.length ? best.carousel_media : [best]).map(mediaOf).filter(Boolean),
  };
}

export async function fetchDetail(tab, post) {
  await tab.goto(post.url);
  const scripts = (await tab.extract("script[type='application/json']", { t: ":scope" })).map((r) => r.t);
  return detail(scripts, post.key);
}
