import fs from "node:fs/promises";
import path from "node:path";

const HOSTS = ["cdninstagram.com", "fbcdn.net", "licdn.com", "twimg.com"];
/** Links come out of web pages, so only the platforms' own media hosts are fetched. */
export function allowedMedia(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && HOSTS.some((h) => hostname === h || hostname.endsWith("." + h));
  } catch { return false; }
}

const localDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const folderFor = (p) => `${localDay(p.date)}_${p.platform}_${p.key.replace(/[^\w-]/g, "")}`;

const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "image/avif": "avif", "video/mp4": "mp4", "video/quicktime": "mov" };
export async function saveMedia(dir, media, fetchImpl = fetch, offset = 0) {
  const files = [];
  for (const [i, m] of media.entries()) {
    if (!allowedMedia(m.url)) throw new Error(`Refusing to download from an unexpected address: ${String(m.url).slice(0, 80)}`);
    const res = await fetchImpl(m.url, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`Media ${i + 1} answered ${res.status}`);
    const mime = (res.headers.get("content-type") ?? "").split(";")[0];
    if (!EXT[mime]) throw new Error(`Media ${i + 1} is ${mime || "of unknown type"}, not a picture or video`);
    const file = `${String(offset + i + 1).padStart(2, "0")}.${EXT[mime]}`;
    await fs.writeFile(path.join(dir, file), Buffer.from(await res.arrayBuffer()));
    files.push({ type: mime.startsWith("video") ? "video" : "image", file });
  }
  return files;
}

const readJson = async (f) => { try { return JSON.parse(await fs.readFile(f, "utf8")); } catch { return null; } };

/** Visit each post once. Finished posts are kept, so an interrupted run resumes. */
export async function archivePosts({ out, posts, visit, onProgress = () => {} }) {
  const done = [];
  for (const [i, p] of posts.entries()) {
    const folder = path.join("posts", folderFor(p));
    const dir = path.join(out, folder);
    await fs.mkdir(dir, { recursive: true });
    const saved = await readJson(path.join(dir, "post.json"));
    let full = saved;
    // Posts added without TabAgent are read again properly, but not lost if that fails.
    if (!saved || saved.via || saved.problems.length) {
      try {
        const { problems = [], ...extra } = await visit(p, dir);
        full = { ...p, ...extra, folder, problems };
        // Never swap something we have for nothing.
        if (saved) for (const k of ["text", "likes", "comments", "shares", "views"]) if (full[k] == null || full[k] === "") full[k] = saved[k] ?? full[k];
        if (saved?.files?.length && !full.files?.length) full.files = saved.files;
      } catch (e) { full = saved?.via ? { ...p, ...saved, problems: [e.message] } : { ...p, folder, files: saved?.files ?? [], problems: [e.message] }; }
      await fs.writeFile(path.join(dir, "post.json"), JSON.stringify(full, null, 2));
    }
    done.push(full);
    onProgress(full, i + 1, posts.length);
  }
  return done;
}

const cell = (v) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t]/.test(s) && !/^-?\d+$/.test(s)) s = "'" + s;
  return /[",\n']/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const csv = (posts) => [["date", "platform", "author", "url", "likes", "comments", "shares", "views", "text", "folder"],
  ...posts.map((p) => [localDay(p.date), p.platform, p.author, p.url, p.likes, p.comments, p.shares, p.views, p.text, p.folder])].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A fresh capture replaces a platform's posts, except hand-added ones it didn't find. */
export function mergePosts(before, platform, found) {
  const ids = new Set(found.map((p) => p.id));
  return [...before.filter((p) => p.platform !== platform || (p.via && !ids.has(p.id))), ...found].sort((a, b) => new Date(a.date) - new Date(b.date));
}

export async function saveArchive(out, archive) {
  await fs.writeFile(path.join(out, "capture.json"), JSON.stringify(archive, null, 2));
  await fs.writeFile(path.join(out, "links.csv"), csv(archive.posts));
  await fs.writeFile(path.join(out, "index.html"), indexHtml(archive));
}

export function indexHtml({ year, posts }) {
  const cards = [...posts].reverse().map((p) => {
    const media = (p.files ?? []).map((f) => { const src = esc(`${p.folder}/${f.file}`); return f.type === "video" ? `<video src="${src}" controls preload="metadata"></video>` : `<img src="${src}" loading="lazy" alt="">`; }).join("");
    const stats = [["likes", p.likes], ["comments", p.comments], ["shares", p.shares], ["views", p.views]].filter(([, v]) => v != null).map(([k, v]) => `${v} ${k}`).join(" · ");
    return `<article><header><time>${localDay(p.date)}</time> ${esc(p.platform)}${p.url ? ` · <a href="${esc(p.url)}">open post</a>` : ""}${p.screenshot ? ` · <a href="${esc(p.folder + "/" + p.screenshot)}">screenshot</a>` : ""}</header><p>${esc(p.text)}</p><div>${media}</div><footer>${stats}${p.problems?.length ? `<br><b>${esc(p.problems.join("; "))}</b>` : ""}</footer></article>`;
  }).join("\n");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Posts, ${year}</title><style>
body{font:16px/1.5 system-ui;max-width:760px;margin:40px auto;padding:0 20px;color:#16130f;background:#f6f3ec}article{padding:24px 0;border-top:1px solid #0002}header,footer{color:#665;font-size:14px}p{white-space:pre-wrap;overflow-wrap:anywhere}div{display:flex;gap:8px;overflow-x:auto}img,video{height:280px;border-radius:6px}b{color:#b3261e}a{color:inherit}</style><h1>${posts.length} posts, ${year}</h1>${cards}</html>`;
}
