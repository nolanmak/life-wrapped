import { BAR } from "./music.mjs";
import { barsFor } from "./pace.mjs";

/** Starting points people can pick from. Any flag overrides them. */
export const FORMATS = {
  // Instagram's own songs run up to 90 seconds, so the reel is shorter and silent.
  reel: { seconds: 88, max: 60, music: "none", size: "story" },
  professional: { focus: "professional", max: 25 },
  deep: { max: 150 },
};

const SMALL = 2, LARGE = 4;
const trimmed = (m, n) => ({ ...m, media: m.media.slice(0, n) });

/** Choose and trim moments to fill `seconds`: more of them first, then more photos for the best. */
export function fitTo(moments, seconds, extraBars = 0) {
  const budget = Math.floor(seconds / BAR + 1e-9) - barsFor({ type: "intro" }) - barsFor({ type: "outro" }) - extraBars;
  const ranked = [...moments].sort((a, b) => b.keep - a.keep || b.score - a.score);
  const picked = [];
  let used = 0, next = 0;
  const addUntil = (limit) => {
    for (; next < ranked.length; next++) {
      const m = ranked[next], cost = barsFor(trimmed(m, SMALL));
      if (used + cost > budget) {
        if (m.keep) throw new Error(`The moments marked keep don't fit in ${seconds} seconds. Remove keep from some, or allow more time.`);
        return;
      }
      if (!m.keep && used >= limit) return;
      picked.push({ m, n: SMALL });
      used += cost;
    }
  };
  addUntil(budget * 0.62);
  for (const p of picked) {
    const more = barsFor(trimmed(p.m, LARGE)) - barsFor(trimmed(p.m, SMALL));
    if (more > 0 && used + more <= budget) { p.n = LARGE; used += more; }
  }
  addUntil(budget);
  return picked.map((p) => trimmed(p.m, p.n)).sort((a, b) => a.date.localeCompare(b.date));
}
