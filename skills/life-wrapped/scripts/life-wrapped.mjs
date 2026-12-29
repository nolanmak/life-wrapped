#!/usr/bin/env node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const USAGE = `Life Wrapped: your year on social media, as a short video.

  capture <platform...>   Read your own posts for the year and save them
                          (linkedin, instagram, x, facebook), or
                          stories, for your Instagram story archive
  add <posts.json>        No TabAgent? Save posts your agent read with another
                          browser tool. See references/without-tabagent.md
  posts                   Print every saved post, for judging
  check                   Check verdicts.json and list the chosen moments
  stills                  One picture per slide, to look over before filming
  render                  Make the video

  --year 2026             Default: this year (last year in January)
  --out <folder>          Default: ~/Downloads/life-wrapped-<year>
  --handle x=<name>       Use this account instead of the signed-in one
  --profile <name>        Chrome profile, if TabAgent has more than one
  --format reel           88 seconds, silent, ready for an Instagram song
           professional   Work, events and community, about two minutes
           deep           Everything worth a slide
  --seconds 60            Fit any length: picks moments and photos to fill it
  --focus professional | personal | mix
  --cut <name>            A second version, judged in verdicts-<name>.json
  --max 10                Most moments to include
  --allow-repeats         Film even if a picture appears twice
  --stats                 Add like and comment counts, and a totals slide
  --name, --title, --closing    Words on the opening and closing slides
  --size story | wide | square
  --music <file> | none   Default: a built-in track
`;
const options = Object.fromEntries(["year", "out", "profile", "focus", "max", "name", "title", "closing", "size", "format", "seconds", "cut", "music", "limit"].map((k) => [k, { type: "string" }]));
const PLATFORMS = ["linkedin", "instagram", "stories", "x", "facebook"];
const fail = (m) => { throw Object.assign(new Error(m), { plain: true }); };

const handlesFrom = (list = []) => Object.fromEntries(list.map((h) => { const [p, ...n] = h.split("="); if (!PLATFORMS.includes(p) || !n.length) fail("--handle looks like linkedin=your-handle"); return [p, n.join("=").replace(/^@/, "")]; }));

async function main() {
  const { values: o, positionals: [cmd, ...rest] } = parseArgs({ allowPositionals: true, options: { ...options, handle: { type: "string", multiple: true }, stats: { type: "boolean" }, "allow-repeats": { type: "boolean" }, help: { type: "boolean" } } });
  if (!cmd || o.help) return console.log(USAGE);
  const now = new Date();
  const year = o.year === undefined ? now.getFullYear() - (now.getMonth() === 0 ? 1 : 0) : Number(o.year);
  if (!Number.isInteger(year) || year < 2004 || year > now.getFullYear()) fail(`--year must be a year up to ${now.getFullYear()}`);
  const out = path.resolve(o.out ?? path.join(os.homedir(), "Downloads", `life-wrapped-${year}`));
  const { FORMATS } = await import("./lib/formats.mjs");
  if (o.format !== undefined && !Object.hasOwn(FORMATS, o.format)) fail(`--format must be one of: ${Object.keys(FORMATS).join(", ")}`);
  const preset = FORMATS[o.format] ?? {};
  const focus = o.focus ?? preset.focus ?? "mix", size = o.size ?? preset.size ?? "story", music = o.music ?? preset.music;
  const seconds = o.seconds === undefined ? preset.seconds : Number(o.seconds);
  if (seconds !== undefined && !(seconds >= 20 && seconds <= 900)) fail("--seconds must be 20 to 900");
  const max = Number(o.max ?? (o.seconds ? 150 : preset.max) ?? 10);
  if (!["professional", "personal", "mix"].includes(focus)) fail("--focus must be professional, personal or mix");
  if (!Number.isInteger(max) || max < 1 || max > 150) fail("--max must be 1 to 150");
  if (!["story", "wide", "square"].includes(size)) fail("--size must be story, wide or square");

  if (o.cut !== undefined && !/^[\w-]+$/.test(o.cut)) fail("--cut is a plain name, such as professional");

  if (cmd === "capture") {
    if (!rest.length) fail(`Name at least one platform: ${PLATFORMS.join(", ")}`);
    for (const p of rest) if (!PLATFORMS.includes(p)) fail(`${p} is not supported. Choose from: ${PLATFORMS.join(", ")}`);
    const { capture } = await import("./lib/capture.mjs");
    const handles = handlesFrom(o.handle);
    const r = await capture({ platforms: [...new Set(rest)], year, out, handles, profile: o.profile, limit: o.limit && Number(o.limit) });
    console.log(status(r));
    console.log(`\nSaved in ${out}`);
    if (r.failures.length) fail(r.failures.join("\n"));
    return;
  }

  if (cmd === "add") {
    if (rest.length !== 1) fail("Name the file that holds the posts: add posts.json");
    let items;
    try { items = JSON.parse(await fs.readFile(rest[0], "utf8")); } catch (e) { fail(`${rest[0]}: ${e.code === "ENOENT" ? "no such file" : e.message}`); }
    const { addPosts } = await import("./lib/add.mjs");
    const r = await addPosts({ items, out, year, handles: handlesFrom(o.handle), onProgress: (n, all) => { if (n % 10 === 0) process.stderr.write(`${n}/${all}\n`); } });
    console.log(`${r.added} added, ${r.updated} updated, ${r.skipped.length} skipped`);
    for (const line of [...r.skipped.map((s) => `skipped ${s}`), ...r.problems.map((p) => `problem ${p}`)]) console.log(line);
    console.log(`\n${status(r)}\n\nSaved in ${out}\nThese were read without TabAgent, so posts may be missing. Tell the user.`);
    return;
  }

  const read = async (f) => { try { return JSON.parse(await fs.readFile(path.join(out, f), "utf8")); } catch (e) { fail(e.code === "ENOENT" ? `${path.join(out, f)} does not exist yet` : `${f}: ${e.message}`); } };
  const capture = await read("capture.json");
  if (cmd === "posts") {
    console.log(status(capture) + "\n");
    const stories = capture.posts.filter((p) => p.platform === "stories").length;
    if (stories) console.log(`${stories} Instagram stories have no text here. Look at their pictures in posts/*_stories_*.\n`);
    for (const p of capture.posts.filter((q) => q.platform !== "stories")) {
      const n = Object.entries({ likes: p.likes, comments: p.comments, shares: p.shares, views: p.views }).filter(([, v]) => v != null).map(([k, v]) => `${v} ${k}`).join(", ");
      const files = (p.files ?? []).map((f) => f.file).join(" ");
      console.log(`## ${p.id}  ${p.date.slice(0, 10)}${p.collab ? `  (with ${p.author})` : ""}\n${n || "no counts"}${files ? `\nmedia: ${p.folder}: ${files}` : ""}\n${[p.title, p.text].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 900) || "(no text: look at the media)"}\n`);
    }
    return;
  }
  if (!["check", "stills", "render"].includes(cmd)) fail(`Unknown command: ${cmd}\n\n${USAGE}`);
  const { buildStory, leftOut } = await import("./lib/story.mjs");
  const verdicts = await read(o.cut ? `verdicts-${o.cut}.json` : "verdicts.json");
  const story = buildStory(capture, verdicts, { name: o.name ?? Object.values(capture.platforms)[0]?.handle ?? "You", focus, max, title: o.title, stats: o.stats, seconds, closing: o.closing });
  await fs.writeFile(path.join(out, "story.json"), JSON.stringify(story, null, 2));
  const { findRepeats, repeatMessage } = await import("./lib/repeats.mjs");
  const repeats = o["allow-repeats"] ? [] : await findRepeats(story.slides, out).catch((e) => { if (cmd === "check") { console.error(`Could not look for repeated pictures: ${e.message.split("\n")[0]}`); return []; } throw e; });
  if (cmd === "check") {
    const { timeline } = await import("./lib/render.mjs");
    const shown = story.slides.filter((s) => s.type === "moment"), total = Math.round(timeline(story.slides).duration);
    for (const [i, s] of shown.entries()) console.log(`${String(i + 1).padStart(3)}. ${s.date.slice(0, 10)}  ${s.headline}  [${s.side}, ${s.platforms.join("+")}, ${s.score.toFixed(2)}]  ${s.media.length ? `${s.media.length} from ${s.media[0].file}` : "no media"}`);
    console.log(`\nLength ${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}${music === "none" ? ", no sound" : ""}`);
    if (repeats.length) console.log(`\n${repeatMessage(repeats)}`);
    const missed = leftOut(capture.posts, verdicts, { focus, max, shown: shown.map((s) => s.id) });
    if (missed.length) console.log(`\nLeft out (${missed.length}). Show these to the user:`);
    for (const m of missed) console.log(`${m.date.slice(0, 10)}  ${m.headline}  [${m.why}, ${m.score.toFixed(2)}]`);
    return;
  }
  const { render, stills } = await import("./lib/render.mjs");
  if (repeats.length) fail(`${repeatMessage(repeats)}\nOr pass --allow-repeats to keep them.`);
  if (cmd === "stills") return console.log(await stills({ story, out, size }));
  const name = [o.cut, o.format].filter(Boolean).join("-");
  const file = path.join(out, `life-wrapped-${capture.year}${name && "-" + name}${size === "story" ? "" : "-" + size}.mp4`);
  await render({ story, out, size, music, file, onProgress: (n, all) => process.stderr.write(`\rfilming ${Math.round((n / all) * 100)}%`) });
  process.stderr.write("\n");
  console.log(file);
}

function status(c) {
  return Object.entries(c.platforms).map(([name, p]) => {
    const n = c.posts.filter((q) => q.platform === name).length;
    const why = p.via ? "read without TabAgent" : p.addedByHand ? `${p.addedByHand} added by hand that the capture missed` : p.monthsToCheck?.length ? `check ${p.monthsToCheck.join(", ")}` : `the feed stopped at ${(p.oldestSeen ?? "?").slice(0, 10)}`;
    return `${name}: ${n} posts by ${p.handle}${p.complete ? ", whole year read" : `\n${name}: may be incomplete (${why})`}${p.problems ? `\n${name}: ${p.problems} with problems, listed in index.html; run ${p.via ? "add" : "capture"} again to retry` : ""}`;
  }).join("\n");
}

main().catch((e) => { console.error(e.plain || e.code?.startsWith?.("ERR_PARSE_ARGS") ? e.message : e.message ?? e); process.exitCode = 1; });
