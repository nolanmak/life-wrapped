import { fitTo } from "./formats.mjs";

/** 0..1 rank of each post among the same platform's posts. */
export function engagement(posts) {
  const raw = (p) => (p.likes == null && p.comments == null ? null : (p.likes ?? 0) + 3 * (p.comments ?? 0) + 4 * (p.shares ?? 0));
  const out = new Map();
  for (const platform of new Set(posts.map((p) => p.platform))) {
    const mine = posts.filter((p) => p.platform === platform);
    const known = mine.map(raw).filter((v) => v != null);
    for (const p of mine) {
      const v = raw(p);
      out.set(p.id, v == null || known.length < 2 ? 0.5 : known.filter((k) => k < v).length / (known.length - 1));
    }
  }
  return out;
}

export const HEADLINE_MAX = 60;
const PILE = 4, PILE_MAX = 6;
export function checkVerdicts(posts, verdicts) {
  const errors = [], ids = new Set(posts.map((p) => p.id)), seen = new Set();
  for (const v of verdicts) {
    if (!ids.has(v.id)) errors.push(`${v.id}: not a captured post`);
    if (seen.has(v.id)) errors.push(`${v.id}: judged twice`);
    seen.add(v.id);
    if (!(v.significance >= 0 && v.significance <= 10)) errors.push(`${v.id}: significance must be 0 to 10`);
    if (!["professional", "personal"].includes(v.side)) errors.push(`${v.id}: side must be professional or personal`);
    if (v.date && !/^\d{4}-\d\d(-\d\d)?$/.test(v.date)) errors.push(`${v.id}: date looks like 2026-06-13, or 2026-06 for just the month`);
    if (!v.headline?.trim() && v.significance >= 4) errors.push(`${v.id}: needs a headline`);
    if ((v.headline ?? "").length > HEADLINE_MAX) errors.push(`${v.id}: headline is over ${HEADLINE_MAX} characters`);
  }
  for (const v of verdicts) {
    if (!v.media || !ids.has(v.id)) continue;
    const group = new Set(verdicts.filter((o) => o.id === v.id || (v.event && o.event === v.event)).map((o) => o.id));
    const files = filesOf(posts.filter((p) => group.has(p.id))), all = filesOf(posts);
    for (const name of [v.media].flat()) if (!named(files, all, name)) errors.push(`${v.id}: no file called ${name}`);
    if (Array.isArray(v.media) && v.media.length > PILE_MAX) errors.push(`${v.id}: at most ${PILE_MAX} photos in a moment`);
  }
  // People post hundreds of stories, so only the ones worth using need a verdict.
  for (const id of ids) if (!seen.has(id) && !id.startsWith("stories:")) errors.push(`${id}: no verdict`);
  return errors;
}

const filesOf = (posts) => posts.flatMap((p) => (p.files ?? []).map((f) => ({ type: f.type, file: f.local ? f.file : `${p.folder}/${f.file}` })));
// The moment's own posts come first, so a bare "01.jpg" means its own.
const named = (own, all, name) => own.find((m) => m.file.endsWith(name)) ?? (name.includes("/") ? all.find((m) => m.file.endsWith(name)) : undefined);

/**
 * The pile of photos for a moment. A list is used as given. One name leads and
 * its album follows. Only one post's album is used, because the same photos are
 * usually posted on every platform.
 */
function mediaFor(posts, wanted, all) {
  const files = filesOf(posts);
  if (Array.isArray(wanted)) return wanted.map((w) => named(files, all, w));
  const lead = wanted && named(files, all, wanted);
  const albums = posts.map((p) => filesOf([p])).sort((a, b) => b.length - a.length);
  const album = (lead && albums.find((x) => x.some((m) => m.file === lead.file))) || albums[0] || [];
  const first = lead ?? album.find((m) => m.type === "video") ?? album[0];
  return first ? [first, ...album.filter((m) => m.file !== first.file)].slice(0, PILE) : [];
}

/** Everything worth a slide that didn't get one, best first. */
export function leftOut(posts, verdicts, options) {
  const shown = new Set(options?.shown ?? choose(posts, verdicts, options).map((m) => m.id));
  const every = choose(posts, verdicts.map((v) => ({ ...v, approved: true, drop: false })), { focus: options?.focus, max: Infinity });
  const by = new Map(verdicts.map((v) => [v.id, v]));
  return every.filter((m) => !shown.has(m.id)).sort((a, b) => b.score - a.score).map((m) => {
    const v = by.get(m.id);
    return { ...m, why: v.drop ? "dropped" : v.sensitive && !v.approved ? "sensitive, ask first" : "scored lower" };
  });
}

/** A month on its own sorts after everything else that month. */
function dayOf(date) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, d ? m - 1 : m, d ?? 0, 12).toISOString();
}

/** Pick the moments: mostly what it meant, partly how people responded. */
export function choose(posts, verdicts, { focus = "mix", max = 10 } = {}) {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const rank = engagement(posts), everyFile = filesOf(posts);
  const events = new Map();
  for (const v of verdicts) {
    if (v.drop || (v.sensitive && !v.approved)) continue;
    const key = v.event ? `event:${v.event}` : v.id;
    events.set(key, [...(events.get(key) ?? []), v]);
  }
  const sum = (list, k) => { const known = list.map((p) => p[k]).filter((n) => n != null); return known.length ? known.reduce((a, b) => a + b, 0) : null; };
  const moments = [...events.values()].map((group) => {
    group.sort((a, b) => b.significance - a.significance || rank.get(b.id) - rank.get(a.id));
    const lead = group[0], members = group.map((v) => byId.get(v.id));
    const off = focus !== "mix" && lead.side !== focus;
    const on = group.find((v) => v.date)?.date;
    const base = 0.7 * (lead.significance / 10) + 0.3 * Math.max(...group.map((v) => rank.get(v.id)));
    return {
      id: lead.id, side: lead.side, headline: lead.headline, line: lead.line ?? null, kind: lead.kind ?? null,
      date: on ? dayOf(on) : members.map((p) => p.date).sort()[0], platforms: [...new Set(members.map((p) => p.platform))], urls: members.map((p) => p.url).filter(Boolean),
      monthOnly: on?.length === 7, likes: sum(members, "likes"), comments: sum(members, "comments"),
      media: mediaFor(members, group.find((v) => v.media)?.media, everyFile), clipStart: group.find((v) => v.clipStart != null)?.clipStart ?? 0, position: group.find((v) => v.position)?.position ?? null,
      keep: group.some((v) => v.keep), significance: lead.significance, score: base * (off ? 0.4 : 1),
    };
  }).filter((m) => m.keep || m.significance >= 4).sort((a, b) => b.keep - a.keep || b.score - a.score);

  let picks = moments.slice(0, max);
  if (focus === "mix" && Number.isFinite(max)) {
    // A mix that came out 10 to 0 isn't a mix: hold a third for the quieter side.
    const room = Math.floor(max / 3);
    for (const side of ["professional", "personal"]) {
      const spare = moments.filter((m) => m.side === side && !picks.includes(m));
      while (picks.length === max && spare.length && picks.filter((m) => m.side === side).length < room) {
        const out = picks.findLastIndex((m) => m.side !== side && !m.keep);
        if (out < 0) break;
        picks.splice(out, 1);
        picks.push(spare.shift());
      }
    }
  }
  return picks.sort((a, b) => a.date.localeCompare(b.date));
}

export function buildStory(capture, verdicts, { name, focus = "mix", max = 10, title, closing, stats = false, seconds } = {}) {
  const errors = checkVerdicts(capture.posts, verdicts);
  if (errors.length) throw new Error(`The verdicts need fixing first:\n${errors.join("\n")}`);
  let moments = choose(capture.posts, verdicts, { focus, max });
  if (seconds) moments = fitTo(moments, seconds, stats ? 2 : 0);
  if (!moments.length) throw new Error("No moments scored high enough for a video. Raise some verdicts or set keep: true.");
  const posts = capture.posts.filter((p) => p.platform !== "stories");
  const months = Array(12).fill(0);
  for (const p of posts) months[new Date(p.date).getMonth()]++;
  const total = (k) => posts.reduce((a, p) => a + (p[k] ?? 0), 0);
  return {
    year: capture.year, name, focus,
    slides: [
      { type: "intro", name, year: capture.year, title: title ?? null },
      ...moments.map(({ likes, comments, ...m }) => ({ type: "moment", ...m, ...(stats ? { likes, comments } : {}) })),
      ...(stats ? [{ type: "numbers", posts: posts.length, likes: total("likes"), comments: total("comments"), months }] : []),
      { type: "outro", name, year: capture.year, closing: closing ?? null },
    ],
  };
}
