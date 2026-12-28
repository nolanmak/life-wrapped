"use strict";
const S = window.STORY, stage = document.getElementById("stage");
const u = Math.min(S.width, S.height) / 100, side = S.width >= S.height;
stage.style.cssText = `width:${S.width}px;height:${S.height}px;--u:${u}px;--w:${S.width}px`;
stage.classList.toggle("side", side);

// Flat poster colours. Each slide takes the next pair, so months change colour.
const INKS = [["#ff4b2b", "#16130f", "#fff"], ["#f4efe6", "#16130f", "#ff4b2b"], ["#2438e0", "#fff", "#ffb800"], ["#ffb800", "#16130f", "#2438e0"], ["#0f7a5a", "#f4efe6", "#ffb800"], ["#ff9ecb", "#16130f", "#2438e0"], ["#16130f", "#f4efe6", "#ff4b2b"]];
const NAMES = { linkedin: "LinkedIn", instagram: "Instagram", stories: "Instagram story", x: "X", facebook: "Facebook" };
const el = (cls, text) => { const e = document.createElement("div"); e.className = cls; if (text != null) e.textContent = text; return e; };
const clamp = (v) => Math.max(0, Math.min(1, v));
const out = (v) => 1 - (1 - clamp(v)) ** 4;
const num = (n) => Math.round(n).toLocaleString("en-US");
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? "" : "s"}`;
const beat = 60 / 112;

const loaded = (src) => { const i = new Image(); i.src = src; return i.decode().then(() => i); };
/** Shrink the words until they fit the box. Descenders may hang out of it. */
function fit(box, words) {
  let px = parseFloat(getComputedStyle(box).fontSize);
  while ((words.offsetHeight > box.clientHeight + 1 || words.scrollWidth > box.clientWidth + 1) && px > 14) box.style.fontSize = (px -= 2) + "px";
}

const make = {
  intro(root, s) {
    const d = el("digits"), digits = [...String(s.year)].map((c) => { const e = document.createElement("span"); e.textContent = c; d.append(e); return e; });
    const who = el("who tight", s.title || `${s.name}, this was your year`);
    root.append(d, who);
    return (t) => {
      digits.forEach((e, i) => { const p = out((t - i * beat / 2) / 0.4); e.style.transform = `translateY(${(1 - p) * (i % 2 ? -1 : 1) * 130}%)`; e.style.opacity = t < (i * beat) / 2 ? 0 : 1; });
      const p = out((t - 2 * beat) / 0.35);
      who.style.opacity = p; who.style.transform = `translateY(${(1 - p) * 6 * u}px)`;
    };
  },
  numbers(root, s) {
    const count = el("count big", num(s.posts)), months = el("months"), labels = el("labels");
    const top = Math.max(...s.months), peak = s.months.indexOf(top);
    const full = new Date(2000, peak, 1).toLocaleString("en-US", { month: "long" });
    const what = el("what tight", `${s.posts === 1 ? "post" : "posts"}, ${plural(s.likes, "like")}. ${full} was the loudest month.`);
    const bars = s.months.map((n, i) => { const b = el(i === peak ? "peak" : ""); b.style.height = `${(n / top) * 100}%`; months.append(b); labels.append(el("small", "JFMAMJJASOND"[i])); return b; });
    root.append(count, what, months, labels);
    fitWidth(count);
    return (t) => {
      count.textContent = num(s.posts * out(t / (beat * 3)));
      const p = out((t - beat) / 0.5); what.style.opacity = p; what.style.transform = `translateY(${(1 - p) * 4 * u}px)`;
      bars.forEach((b, i) => (b.style.transform = `scaleY(${out((t - beat * 2 - i * beat / 6) / 0.45)})`));
    };
  },
  async moment(root, s, i) {
    const date = new Date(s.date);
    const month = el("month big", date.toLocaleString("en-US", { month: "short" })), day = el("day big", s.monthOnly ? "" : date.getDate());
    const text = el("text"), words = el("tight", s.headline.replace(/(\w)-(?=\w)/g, "$1\u2011")); // no line breaks inside "sold-out"
    text.append(words);
    const meta = el("meta small", [s.platforms.map((p) => NAMES[p] ?? p).join(" and "), s.likes ? plural(s.likes, "like") : "", s.comments ? plural(s.comments, "comment") : ""].filter(Boolean).join(", "));
    root.append(month, day, text, meta);
    const pile = [], area = side ? { x: S.width * 0.5, y: 8 * u, w: S.width * 0.5 - 8 * u, h: S.height - 16 * u } : { x: 7 * u, y: 45.5 * u, w: 86 * u, h: 76 * u };
    for (const [j, m] of (s.show ?? []).entries()) {
      const first = await loaded(m.first), frame = el("frame"), img = document.createElement("img");
      img.src = m.first;
      if (!j && s.position) img.style.objectPosition = s.position;
      frame.append(img); root.append(frame);
      const { ratio, banner } = frameShape(first.naturalWidth, first.naturalHeight);
      // In a pile, each photo is a little smaller and swaps sides, so the ones below still show.
      const k = s.show.length > 1 ? 0.94 : 1, w = Math.min(area.w * k, area.h * k * ratio), h = w / ratio;
      const right = (i + j) % 2, sway = banner ? 1 : [0.5, 0.15, 0.85, 0.35, 0.65, 0.5][j % 6];
      Object.assign(frame.style, { width: w + "px", height: h + "px", left: area.x + (area.w - w) * right + "px", top: area.y + (area.h - h) * (s.show.length > 1 ? sway : side ? 0.5 : 0.625) + "px" });
      pile.push({ frame, img, m, tilt: (right ? 1.4 : -1.4) * (1 + (j % 3) * 0.6), at: j ? j * S.photo : beat / 4, shown: 0 });
    }
    if (!pile.length) root.classList.add("plain");
    fit(text, words);
    return async (t) => {
      const m = out(t / 0.45); month.style.transform = `translateX(${(1 - m) * -60}%)`;
      const d = out((t - beat / 2) / 0.4); day.style.opacity = d;
      const w = out((t - beat) / 0.5); text.style.opacity = w; text.style.transform = `translateY(${(1 - w) * 6 * u}px)`;
      meta.style.opacity = out((t - beat * 2) / 0.5);
      for (const p of pile) {
        const since = t - p.at, f = out(since / (p === pile[0] ? 0.6 : 0.35));
        p.frame.style.visibility = since < 0 ? "hidden" : "inherit";
        if (since < 0) continue;
        p.frame.style.transform = `translateY(${(1 - f) * S.height * 0.7}px) rotate(${p.tilt + (1 - f) * p.tilt * 6}deg)`;
        p.img.style.transform = `scale(${1.02 + since * 0.012})`;
        if (!p.m.frames) continue;
        const n = Math.max(1, Math.min(p.m.count, Math.floor(since * S.fps + 1e-6) + 1));
        if (n !== p.shown) { p.shown = n; p.img.src = `${p.m.frames}/${String(n).padStart(4, "0")}.jpg`; await p.img.decode().catch(() => {}); }
      }
    };
  },
  async outro(root, s) {
    const wall = el("wall"), pics = (s.thumbs ?? []).slice(0, 12);
    const cols = side ? Math.min(4, Math.ceil(Math.sqrt(pics.length * 1.4))) : pics.length > 3 ? 2 : 1;
    // Only whole rows, so the wall has no holes.
    const keep = Math.max(cols, Math.floor(pics.length / cols) * cols);
    wall.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    wall.style.gridAutoRows = "1fr";
    const imgs = await Promise.all(pics.slice(0, keep).map(async ({ src, position }) => { const i = await loaded(src); if (position) i.style.objectPosition = position; return i; }));
    wall.append(...imgs);
    const band = el("band"); band.append(el("tight", s.closing || `That was ${s.year}.`));
    root.append(wall, band);
    return (t) => {
      imgs.forEach((e, i) => (e.style.opacity = t >= (i * beat) / 3 ? 1 : 0));
      const at = Math.min(beat * 4, (imgs.length * beat) / 3 + beat / 2), p = out((t - at) / 0.5);
      band.style.transform = `translateX(${(p - 1) * 100}%)`;
    };
  },
};
function fitWidth(e) {
  let px = parseFloat(getComputedStyle(e).fontSize);
  const max = side ? S.width * 0.44 : S.width - 12 * u;
  while (e.getBoundingClientRect().width > max && px > 20) e.style.fontSize = (px -= 4) + "px";
}

const slides = [];
window.ready = (async () => {
  await Promise.all(["900 40px Archivo", "800 40px Archivo", "600 40px Archivo"].map((f) => document.fonts.load(f)));
  for (const [i, s] of S.slides.entries()) {
    const root = document.createElement("section"), ink = INKS[i % INKS.length];
    root.className = `slide ${s.type}`;
    root.style.cssText = `--bg:${ink[0]};--fg:${ink[1]};--hot:${ink[2]}`;
    stage.append(root);
    slides.push({ s, root, draw: await make[s.type](root, s, i) });
  }
  await seek(0);
  return true;
})();

const WIPE = 0.38;
/** Draw the exact state at `time` seconds. Everything follows from the clock. */
window.seek = async (time) => {
  const jobs = [];
  for (const [i, { s, root, draw }] of slides.entries()) {
    const t = time - s.start, live = t >= 0 && t < s.length + (i < slides.length - 1 ? WIPE : 1);
    root.style.visibility = live ? "visible" : "hidden";
    if (!live) continue;
    const p = i ? out(t / WIPE) : 1;
    root.style.clipPath = p < 1 ? `inset(${(1 - p) * 100}% 0 0 0)` : "none";
    jobs.push(draw(t));
  }
  await Promise.all(jobs);
};

if (!location.search.includes("film")) {
  // Preview: click to play or pause.
  const size = () => { const k = Math.min(innerWidth / S.width, innerHeight / S.height); stage.style.transform = `translate(${(innerWidth - S.width * k) / 2}px, ${(innerHeight - S.height * k) / 2}px) scale(${k})`; };
  addEventListener("resize", size); size();
  const sound = S.music ? new Audio("music.wav") : null;
  let at = 0, from = 0, playing = false;
  const tick = () => { if (!playing) return; at = (performance.now() - from) / 1000; if (at >= S.duration) { playing = false; at = 0; return; } seek(at); requestAnimationFrame(tick); };
  addEventListener("click", () => { playing = !playing; if (playing) { from = performance.now() - at * 1000; if (sound) { sound.currentTime = at; sound.play(); } tick(); } else sound?.pause(); });
  window.ready.then(() => seek(S.duration ? 2.6 : 0));
}
