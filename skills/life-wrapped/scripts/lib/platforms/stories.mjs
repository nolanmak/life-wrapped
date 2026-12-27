import { instagramIdDate } from "../ids.mjs";

// The user's private story archive on Instagram. Only they can open it. Each
// tile's image link carries the story's id, and the id carries its time.
export { home, signedOut, handle } from "./instagram.mjs";
export const feed = () => "https://www.instagram.com/archive/stories/";

export function toPost({ style }) {
  const url = /url\(["']?([^"')]+)["']?\)/.exec(style ?? "")?.[1]?.replace(/&amp;/g, "&");
  const cache = /[?&]ig_cache_key=([^&]+)/.exec(url ?? "")?.[1];
  const key = cache && Buffer.from(decodeURIComponent(cache).split(".")[0], "base64").toString();
  if (!/^\d{15,}$/.test(key ?? "")) return null;
  return {
    id: `stories:${key}`, platform: "stories", key, url: null, date: instagramIdDate(key).toISOString(), own: true, repost: false,
    text: "", likes: null, comments: null, shares: null, views: null, media: [{ type: "image", url }],
  };
}
export const read = async (tab) => (await tab.extract("[style*='url(']", { style: ":scope@style" })).map(toPost).filter(Boolean);
