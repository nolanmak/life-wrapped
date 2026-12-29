import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { folderFor, saveArchive, saveMedia } from "./archive.mjs";
import { yearRange } from "./collect.mjs";
import { instagramCode, instagramDate, linkedinDate, linkedinUrn, snowflakeDate } from "./ids.mjs";
import { embedMedia } from "./platforms/linkedin.mjs";

// Posts an agent read with some other browser tool. It hands over what it saw;
// ids, dates, media and merging are worked out here, where they can be tested.

const COUNTS = ["likes", "comments", "shares", "views"];
const isBlank = (v) => v == null || v === "" || (Array.isArray(v) && !v.length);
const on = (url, site) => url.protocol === "https:" && (url.hostname === site || url.hostname.endsWith("." + site));

/** Which post a link points to, and when it was made. */
export function identify(item) {
  if (item.platform === "facebook" && !item.url) {
    const date = new Date(/^\d{4}-\d\d-\d\d$/.test(item.date ?? "") ? `${item.date}T12:00:00` : item.date ?? NaN);
    if (isNaN(date)) throw new Error("a Facebook post needs its date, as 2026-05-01");
    if (!item.text && !item.title) throw new Error("a Facebook post without words needs a short title, so it can be told from others");
    const key = createHash("sha256").update(date.toISOString().slice(0, 10) + (item.title ?? "") + (item.text ?? "").slice(0, 80)).digest("hex").slice(0, 12);
    return { id: `facebook:${key}`, platform: "facebook", key, url: null, date: date.toISOString() };
  }
  let url;
  try { url = new URL(item.url); } catch { throw new Error(`${item.url} is not a link to a post`); }
  const post = (platform, key, date, link) => ({ id: `${platform}:${key}`, platform, key, url: link, date: date.toISOString() });
  if (on(url, "instagram.com")) {
    const code = instagramCode(url.pathname);
    if (code?.length >= 11) return post("instagram", code, instagramDate(code), `https://www.instagram.com/p/${code}/`);
  }
  if (on(url, "linkedin.com")) {
    const shared = /-(activity|ugcPost|share)-(\d{15,})/.exec(url.pathname);
    const urn = linkedinUrn(url.pathname) ?? (shared && { type: shared[1], id: shared[2] });
    if (urn) return post("linkedin", urn.id, linkedinDate(urn.id), `https://www.linkedin.com/feed/update/urn:li:${urn.type}:${urn.id}/`);
  }
  if (on(url, "x.com") || on(url, "twitter.com")) {
    const m = /^\/(\w+)\/status\/(\d{15,})/.exec(url.pathname);
    if (m) return post("x", m[2], snowflakeDate(m[2]), `https://x.com/${m[1]}/status/${m[2]}`);
  }
  throw new Error(`${item.url} is not a link to a post`);
}

function readItem(item) {
  if (!item || typeof item !== "object") throw new Error("is not a post");
  for (const k of COUNTS) if (item[k] != null && !(Number.isInteger(item[k]) && item[k] >= 0)) throw new Error(`${k} must be a whole number, or null if you couldn't see it`);
  for (const k of ["text", "title", "author"]) if (item[k] != null && typeof item[k] !== "string") throw new Error(`${k} must be text`);
  if (item.media != null && !(Array.isArray(item.media) && item.media.every((m) => typeof m === "string"))) throw new Error("media must be a list of links or file paths");
  return {
    ...identify(item), own: item.own !== false, repost: false, text: item.text ?? "",
    ...(item.title ? { title: item.title } : {}), ...(item.author ? { author: item.author, collab: true } : {}),
    ...Object.fromEntries(COUNTS.map((k) => [k, item[k] ?? null])), media: item.media ?? [],
  };
}

const LOCAL = { ".jpg": "image", ".jpeg": "image", ".png": "image", ".webp": "image", ".gif": "image", ".mp4": "video", ".mov": "video" };
async function saveOne(dir, source, index, fetchImpl) {
  if (/^\w+:\/\//.test(source)) return (await saveMedia(dir, [{ url: source }], fetchImpl, index))[0];
  const from = path.resolve(source.replace(/^~(?=\/)/, os.homedir()));
  const ext = path.extname(from).toLowerCase();
  if (!LOCAL[ext]) throw new Error(`${path.basename(from)} is not a JPG, PNG, WebP, GIF, MP4 or MOV`);
  const file = `${String(index + 1).padStart(2, "0")}${ext}`;
  await fs.copyFile(from, path.join(dir, file)).catch((e) => { throw new Error(e.code === "ENOENT" ? `${from} does not exist` : e.message); });
  return { type: LOCAL[ext], file };
}

/** LinkedIn's public page has the pictures, so nobody has to collect them by hand. */
async function publicMedia(post, fetchImpl) {
  const res = await fetchImpl(post.url.replace("/feed/", "/embed/feed/"), { signal: AbortSignal.timeout(30_000), headers: { "user-agent": "Mozilla/5.0" } });
  if (!res.ok) throw new Error(`LinkedIn has no public page for this post (${res.status}), so its pictures must be added by hand`);
  return embedMedia(await res.text()).map((m) => m.url);
}

async function readArchive(out, year) {
  const file = path.join(out, "capture.json");
  let body;
  try { body = await fs.readFile(file, "utf8"); } catch (e) { if (e.code === "ENOENT") return { year, platforms: {}, posts: [] }; throw e; }
  let archive;
  try { archive = JSON.parse(body); } catch (e) { throw new Error(`${file} is damaged (${e.message}). Nothing was changed.`); }
  if (archive.year !== year) throw new Error(`${file} is for ${archive.year}, not ${year}. Choose another folder with --out.`);
  return archive;
}

export async function addPosts({ items, out, year, handles = {}, fetchImpl = fetch, onProgress = () => {} }) {
  if (!Array.isArray(items)) throw new Error("The file must hold a list of posts: [ { \"url\": ... }, ... ]");
  const bad = [], found = [];
  for (const [i, item] of items.entries()) try {
    const post = readItem(item);
    if (post.platform === "facebook" && found.some((p) => p.id === post.id)) throw new Error("same day and words as another entry. Remove it, or give each its own title");
    found.push(post);
  } catch (e) { bad.push(`entry ${i + 1}: ${e.message}`); }
  if (bad.length) throw new Error(`Nothing was added. Fix these first:\n${bad.join("\n")}`);

  const range = yearRange(year), archive = await readArchive(out, year);
  const known = new Map(archive.posts.map((p) => [p.id, p]));
  const added = new Set(), updated = new Set(), skipped = [], problems = [];
  await fs.mkdir(out, { recursive: true, mode: 0o700 });
  for (const [i, { media, ...post }] of found.entries()) {
    const date = new Date(post.date), old = known.get(post.id);
    if (!post.own) { skipped.push(`${post.url ?? post.id}: someone else's post`); continue; }
    if (date < range.start || date >= range.end) { skipped.push(`${post.url ?? post.id}: from ${date.getFullYear()}`); continue; }
    const full = old ?? { ...post, via: "extension", files: [], folder: path.join("posts", folderFor(post)), problems: [] };
    // What TabAgent read is exact, so it is only filled in. An earlier add is updated.
    for (const [k, v] of Object.entries(post)) if (!isBlank(v) && (full.via || isBlank(full[k]))) full[k] = v;
    const dir = path.join(out, full.folder);
    await fs.mkdir(dir, { recursive: true });
    if (full.via ? media.length || !full.files.length : media.length && !full.files.length) {
      const staging = path.join(dir, ".new"), files = [], trouble = [];
      await fs.rm(staging, { recursive: true, force: true });
      await fs.mkdir(staging);
      const sources = media.length || post.platform !== "linkedin" ? media : await publicMedia(post, fetchImpl).catch((e) => { trouble.push(e.message); return []; });
      for (const [n, source] of sources.entries()) try { files.push(await saveOne(staging, source, n, fetchImpl)); } catch (e) { trouble.push(e.message); }
      // Verdicts name pictures by file, so an album is swapped whole or not at all.
      if (files.length && (!trouble.length || !full.files.length)) {
        for (const f of full.files) if (!f.local) await fs.rm(path.join(dir, path.basename(f.file)), { force: true });
        for (const f of files) await fs.rename(path.join(staging, f.file), path.join(dir, f.file));
        full.files = files;
      }
      await fs.rm(staging, { recursive: true, force: true });
      full.problems = trouble;
      problems.push(...trouble.map((t) => `${post.url ?? post.id}: ${t}`));
    }
    await fs.writeFile(path.join(dir, "post.json"), JSON.stringify(full, null, 2));
    known.set(post.id, full);
    if (!old) added.add(post.id); else if (!added.has(post.id)) updated.add(post.id);
    onProgress(i + 1, found.length);
  }
  archive.posts = [...known.values()].sort((a, b) => new Date(a.date) - new Date(b.date));
  for (const name of new Set([...added, ...updated].map((id) => known.get(id).platform))) {
    const had = archive.platforms[name];
    if (had && !had.via) {
      const n = [...added].filter((id) => known.get(id).platform === name).length;
      if (n) { had.complete = false; had.addedByHand = (had.addedByHand ?? 0) + n; }
      continue;
    }
    const mine = archive.posts.filter((p) => p.platform === name);
    archive.platforms[name] = { handle: handles[name] ?? had?.handle ?? "you", via: "extension", complete: false, oldestSeen: mine[0].date, capturedAt: new Date().toISOString(), problems: mine.filter((p) => p.problems.length).length };
  }
  await saveArchive(out, archive);
  return { ...archive, added: added.size, updated: updated.size, skipped, problems };
}
