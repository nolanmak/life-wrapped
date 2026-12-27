export const home = "https://x.com/home";
export const signedOut = (url) => /\/(login|i\/flow)/.test(url ?? "");
export const feed = (handle) => `https://x.com/${handle}`;
export async function handle(tab) {
  const [row] = await tab.extract("a[data-testid=AppTabBar_Profile_Link]", { href: ":scope@href" });
  return row?.href?.split("/").pop();
}

const FIELDS = {
  href: "a[href*='/status/']:has(time)@href", time: "time@datetime", text: "[data-testid=tweetText]", social: "[data-testid=socialContext]",
  group: "[role=group][aria-label]@aria-label", img: "[data-testid=tweetPhoto] img@src", poster: "video@poster",
};
export const read = async (tab, me) => (await tab.extract("article[data-testid=tweet]", FIELDS)).map((r) => toPost(r, me)).filter(Boolean);

export function toPost(r, me) {
  const m = /x\.com\/([^/]+)\/status\/(\d+)/.exec(r.href ?? "");
  if (!m || !r.time) return null;
  const n = (word) => Number((new RegExp(`([\\d,]+) ${word}`).exec(r.group ?? "")?.[1] ?? "0").replace(/,/g, ""));
  const own = m[1].toLowerCase() === me.toLowerCase();
  const img = r.img?.replace(/([?&]name=)\w+/, "$1large");
  return {
    id: `x:${m[2]}`, platform: "x", key: m[2], url: `https://x.com/${m[1]}/status/${m[2]}`, date: new Date(r.time).toISOString(),
    own, repost: !own, pinned: /pinned/i.test(r.social ?? ""), text: r.text ?? "",
    likes: n("likes?\\b"), comments: n("repl(?:y|ies)"), shares: n("reposts?"), views: n("views?") || null,
    media: img ? [{ type: "image", url: img }] : [],
  };
}
