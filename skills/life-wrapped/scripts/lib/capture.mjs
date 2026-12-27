import fs from "node:fs/promises";
import path from "node:path";
import { Browser, pause, sleep } from "./tabagent.mjs";
import { Collector, scrollFeed, yearRange } from "./collect.mjs";
import { archivePosts, csv, indexHtml, saveMedia } from "./archive.mjs";
import * as linkedin from "./platforms/linkedin.mjs";
import * as instagram from "./platforms/instagram.mjs";
import * as stories from "./platforms/stories.mjs";
import * as x from "./platforms/x.mjs";
import * as facebook from "./platforms/facebook.mjs";

export const PLATFORMS = { linkedin, instagram, stories, x, facebook };
const log = (s) => process.stderr.write(s + "\n");

async function fetchText(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function until(fn, tries = 20) {
  for (let i = 0; i < tries; i++) { const v = await fn(); if (v) return v; await sleep(700); }
  return null;
}

async function findHandle(name, p, tab) {
  await sleep(2500);
  const handle = await until(async () => {
    const url = await tab.url();
    if (p.signedOut(url)) throw new Error(`${name}: not signed in. Sign in to it in Chrome, then run this again.`);
    return p.handle ? p.handle(tab) : p.handleFrom(url)?.replace(/^me$/, "");
  });
  if (!handle) throw new Error(`${name}: could not tell which account is signed in. Pass --handle ${name}=<your handle>.`);
  return handle;
}

/** Scroll one profile back to 1 January. */
async function list(name, tab, range, given) {
  const p = PLATFORMS[name];
  const handle = given ?? (await findHandle(name, p, tab));
  log(`${name}: reading ${handle}`);
  await tab.goto(p.feed(handle));
  await until(async () => (await p.read(tab, handle)).length);
  const collector = new Collector(range);
  const result = await scrollFeed({
    collector,
    read: () => p.read(tab, handle),
    // After a stall, nudge up first: some feeds only load when the end re-enters view.
    scroll: async (stalls) => {
      if (p.card) return tab.scrollToLast(p.card); // LinkedIn scrolls an inner pane, not the page
      if (stalls) { await tab.scroll(-900); await sleep(400); }
      await tab.scroll(2200);
    },
    wait: (stalls) => pause(1300 + stalls * 1200),
    onProgress: (c, i) => { if (i % 10 === 0) log(`${name}: ${c.posts.size} posts seen, ${c.inRange().length} in ${range.year}`); },
  });
  if (p.broken?.(await tab.url())) result.stopped = "site-error";
  let complete = result.stopped === "reached-start-of-year";
  let unsure;
  if (p.readAnalytics && !complete) {
    log(`${name}: the feed stopped early (${result.stopped}); reading creator analytics month by month`);
    const more = await p.readAnalytics(tab, range, pause);
    collector.add(more.posts);
    unsure = more.unsure;
    complete = !unsure.length;
  }
  const all = collector.inRange();
  const own = all.filter((q) => q.own);
  const oldest = [...collector.posts.values()].filter((q) => q.own && !q.pinned).at(-1)?.date ?? null;
  log(`${name}: ${own.length} of your posts in ${range.year} (${result.stopped})`);
  return { posts: own, summary: { handle, ...result, complete, ...(unsure?.length ? { monthsToCheck: unsure } : {}), oldestSeen: oldest, own: own.length, repostsSkipped: all.length - own.length } };
}

async function screenshot(tab, dir) {
  await fs.copyFile(await tab.screenshot(), path.join(dir, "screenshot.jpg"));
  return "screenshot.jpg";
}

const visitors = {
  async instagram(tab, p, dir) {
    let d = await instagram.fetchDetail(tab, p);
    if (!d) { await sleep(3000); d = await instagram.fetchDetail(tab, p); }
    if (!d) throw new Error("Instagram did not include this post's data in the page.");
    await sleep(1200);
    const shot = await screenshot(tab, dir);
    const { media, ...rest } = d;
    return { ...rest, screenshot: shot, files: await saveMedia(dir, media), collab: p.collab, author: rest.author ?? p.author };
  },
  async linkedin(tab, p, dir) {
    const d = await linkedin.detail(tab, p, fetchText);
    await until(() => tab.find(d.card).catch(() => null), 12);
    await sleep(800);
    const [card] = await tab.extract(d.card, { t: d.body, all: ":scope" });
    const more = linkedin.hiddenPictures(card?.all);
    const result = {
      text: card?.t || p.text, ...(card ? linkedin.cardCounts(card.all, card.t, p) : {}), problems: d.notes,
      files: await saveMedia(dir, d.media), ...(more ? { morePictures: more } : {}),
    };
    // The signed-in page has private message windows over it, so the picture is
    // taken of the public view. A post without one gets no screenshot.
    if (!d.notes.length) { await tab.goto(d.embed); await sleep(1800); result.screenshot = await screenshot(tab, dir); }
    return result;
  },
  async x(tab, p, dir) {
    await tab.goto(p.url);
    await sleep(2500);
    return { screenshot: await screenshot(tab, dir), files: await saveMedia(dir, p.media ?? []) };
  },
  // The archive tile is the whole picture. Video stories give their first frame.
  async stories(tab, p, dir) { return { files: await saveMedia(dir, p.media) }; },
  // No permalinks on Facebook: the words, date and counts are what we keep.
  async facebook() { return { files: [] }; },
};

export async function capture({ platforms, year, out, handles = {}, profile, limit }) {
  const range = yearRange(year);
  const browser = new Browser({ profile });
  const file = path.join(out, "capture.json");
  await fs.mkdir(out, { recursive: true, mode: 0o700 });
  const previous = await fs.readFile(file, "utf8").then(JSON.parse, () => ({ year, platforms: {}, posts: [] }));
  const failures = [];
  try {
    for (const name of platforms) {
      try {
        await browser.withTab(PLATFORMS[name].home, async (tab) => {
          const { posts, summary } = await list(name, tab, range, handles[name]);
          const done = await archivePosts({
            out, posts: limit ? posts.slice(-limit) : posts,
            visit: async (p, dir) => { const r = await visitors[name](tab, p, dir); if (name !== "stories") await pause(1500); return r; },
            onProgress: (p, i, n) => log(`${name}: ${i}/${n} ${p.date.slice(0, 10)} ${p.problems.length ? "PROBLEM " + p.problems[0] : (p.files?.length ?? 0) + " files"}`),
          });
          previous.platforms[name] = { ...summary, capturedAt: new Date().toISOString(), problems: done.filter((p) => p.problems.length).length };
          previous.posts = [...previous.posts.filter((p) => p.platform !== name), ...done].sort((a, b) => new Date(a.date) - new Date(b.date));
        });
      } catch (e) { failures.push(`${name}: ${e.message}`); log(`${name}: FAILED ${e.message}`); }
      await fs.writeFile(file, JSON.stringify(previous, null, 2));
      await fs.writeFile(path.join(out, "links.csv"), csv(previous.posts));
      await fs.writeFile(path.join(out, "index.html"), indexHtml(previous));
    }
  } finally { await browser.end(); }
  return { ...previous, failures };
}
