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
export function checkVerdicts(posts, verdicts) {
  const errors = [], ids = new Set(posts.map((p) => p.id)), seen = new Set();
  for (const v of verdicts) {
    if (!ids.has(v.id)) errors.push(`${v.id}: not a captured post`);
    if (seen.has(v.id)) errors.push(`${v.id}: judged twice`);
    seen.add(v.id);
    if (!(v.significance >= 0 && v.significance <= 10)) errors.push(`${v.id}: significance must be 0 to 10`);
    if (!["professional", "personal"].includes(v.side)) errors.push(`${v.id}: side must be professional or personal`);
    if (!v.headline?.trim() && v.significance >= 4) errors.push(`${v.id}: needs a headline`);
    if ((v.headline ?? "").length > HEADLINE_MAX) errors.push(`${v.id}: headline is over ${HEADLINE_MAX} characters`);
  }
  for (const id of ids) if (!seen.has(id)) errors.push(`${id}: no verdict`);
  return errors;
}

function mediaFor(posts, wanted) {
  const all = posts.flatMap((p) => (p.files ?? []).map((f) => ({ type: f.type, file: f.local ? f.file : `${p.folder}/${f.file}` })));
  return (wanted && all.find((m) => m.file.endsWith(wanted))) || all.find((m) => m.type === "video") || all[0] || null;
}

/** Pick the moments: mostly what it meant, partly how people responded. */
export function choose(posts, verdicts, { focus = "mix", max = 10 } = {}) {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const rank = engagement(posts);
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
    const base = 0.7 * (lead.significance / 10) + 0.3 * Math.max(...group.map((v) => rank.get(v.id)));
    return {
      id: lead.id, side: lead.side, headline: lead.headline, line: lead.line ?? null, kind: lead.kind ?? null,
      date: members.map((p) => p.date).sort()[0], platforms: [...new Set(members.map((p) => p.platform))], urls: members.map((p) => p.url).filter(Boolean),
      likes: sum(members, "likes"), comments: sum(members, "comments"),
      media: mediaFor(members, group.find((v) => v.media)?.media), clipStart: group.find((v) => v.clipStart != null)?.clipStart ?? 0, position: group.find((v) => v.position)?.position ?? null,
      keep: group.some((v) => v.keep), significance: lead.significance, score: base * (off ? 0.4 : 1),
    };
  }).filter((m) => m.keep || m.significance >= 4).sort((a, b) => b.keep - a.keep || b.score - a.score);

  let picks = moments.slice(0, max);
  if (focus === "mix") {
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

export function buildStory(capture, verdicts, { name, focus = "mix", max = 10, title, closing } = {}) {
  const errors = checkVerdicts(capture.posts, verdicts);
  if (errors.length) throw new Error(`The verdicts need fixing first:\n${errors.join("\n")}`);
  const moments = choose(capture.posts, verdicts, { focus, max });
  if (!moments.length) throw new Error("No moments scored high enough for a video. Raise some verdicts or set keep: true.");
  const months = Array(12).fill(0);
  for (const p of capture.posts) months[new Date(p.date).getMonth()]++;
  const total = (k) => capture.posts.reduce((a, p) => a + (p[k] ?? 0), 0);
  return {
    year: capture.year, name, focus,
    slides: [
      { type: "intro", name, year: capture.year, title: title ?? null },
      { type: "numbers", posts: capture.posts.length, likes: total("likes"), comments: total("comments"), months, platforms: [...new Set(capture.posts.map((p) => p.platform))] },
      ...moments.map((m) => ({ type: "moment", ...m })),
      { type: "outro", name, year: capture.year, closing: closing ?? null, media: moments.map((m) => m.media).filter(Boolean) },
    ],
  };
}
