export const yearRange = (year) => ({ year, start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1) });

const isBlank = (v) => v == null || v === "" || (Array.isArray(v) && !v.length);

/** Posts seen so far, in feed order (newest first, apart from pins). */
export class Collector {
  constructor(range, { olderToStop = 5 } = {}) {
    this.range = range;
    this.olderToStop = olderToStop;
    this.posts = new Map();
  }
  add(rows) {
    let fresh = 0;
    for (const row of rows) {
      const had = this.posts.get(row.id);
      if (!had) { this.posts.set(row.id, { ...row }); fresh++; continue; }
      for (const [k, v] of Object.entries(row)) if (isBlank(had[k]) && !isBlank(v)) had[k] = v;
    }
    return fresh;
  }
  /**
   * True once the newest-first feed has clearly passed the start of the year.
   * Pins sit out of order, and a repost's id dates the original post, so
   * neither counts. A run is needed because feeds aren't perfectly sorted.
   */
  reachedStart() {
    const dated = [...this.posts.values()].filter((p) => p.own && !p.pinned);
    const tail = dated.slice(-this.olderToStop);
    return tail.length === this.olderToStop && tail.every((p) => new Date(p.date) < this.range.start);
  }
  inRange() {
    return [...this.posts.values()]
      .filter((p) => { const d = new Date(p.date); return d >= this.range.start && d < this.range.end; })
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }
}

export async function scrollFeed({ collector, read, scroll, wait, stallLimit = 6, maxScrolls = 400, onProgress = () => {} }) {
  let stalls = 0;
  for (let i = 0; i < maxScrolls; i++) {
    const fresh = collector.add(await read());
    onProgress(collector, i);
    if (collector.reachedStart()) return { stopped: "reached-start-of-year", scrolls: i };
    stalls = fresh ? 0 : stalls + 1;
    if (stalls >= stallLimit) return { stopped: "feed-stopped-loading", scrolls: i };
    await scroll(stalls);
    await wait(stalls);
  }
  return { stopped: "scroll-limit", scrolls: maxScrolls };
}
