import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const BLOCK = /^<<<PAGE_DATA [^\n]+\n([\s\S]*?)\nPAGE_DATA [^\n]+>>>$/;
const unwrap = (v) => (typeof v === "string" ? v.replace(BLOCK, "$1") : v);
const JSON_FIELDS = ["data", "links", "matches", "selectors", "requests", "tabs"];

/** Turn `tabagent <tool>` output (a JSON header, then page-data blocks) into one object. */
export function decode(out) {
  out = out.trim();
  const nl = out.indexOf("\n");
  const value = JSON.parse(nl < 0 ? out : out.slice(0, nl));
  for (const k of Object.keys(value)) value[k] = unwrap(value[k]);
  if (nl >= 0)
    for (const m of out.slice(nl + 1).matchAll(/^([A-Za-z]+):\n(<<<PAGE_DATA ([^\n]+)\n[\s\S]*?\nPAGE_DATA \3>>>)/gm)) value[m[1]] = unwrap(m[2]);
  for (const k of JSON_FIELDS) if (typeof value[k] === "string") try { value[k] = JSON.parse(value[k]); } catch { /* plain text */ }
  return value;
}

// Everything this project is able to do in the browser: open pages and read
// them. Nothing here can post, like, comment, type or change a setting.
const READ_ONLY = new Set(["tabs", "nav.goto", "nav.wait", "act.scroll", "extract.schema", "page.snapshot", "page.find", "page.screenshot", "task.start", "task.end", "session.end"]);

export class Browser {
  constructor({ session = `life-wrapped-${process.pid}`, profile } = {}) {
    this.session = session;
    this.profile = profile;
  }
  async raw(tool, params = {}) {
    if (!READ_ONLY.has(tool)) throw new Error(`${tool} is not one of the read-only browser tools Life Wrapped uses.`);
    try {
      const { stdout } = await exec("tabagent", [tool, "--session", this.session, "--json", JSON.stringify(params)], { maxBuffer: 1 << 28, timeout: 90_000 });
      return stdout;
    } catch (e) {
      if (e.code === "ENOENT") throw new Error("The tabagent command is not installed. See https://github.com/nolanmak/tabagent, or references/without-tabagent.md for the slower way without it.");
      throw new Error(`tabagent ${tool}: ${(e.stderr || e.stdout || e.message).trim().slice(0, 500)}`);
    }
  }
  async call(tool, params) { return decode(await this.raw(tool, params)); }

  /** Run `fn(tab)` in a tab of our own, and close it whatever happens. */
  async withTab(url, fn) {
    const { tabId } = await this.call("tabs", { action: "new", url, ...(this.profile ? { profile: this.profile } : {}) });
    const tab = {
      goto: (u) => this.call("nav.goto", { tabId, url: u }),
      url: async () => (await this.call("tabs", { action: "list" })).tabs.find((t) => t.tabId === tabId)?.url.replace(BLOCK, "$1"),
      scroll: (dy) => this.call("act.scroll", { tabId, dy }),
      scrollToLast: async (css) => {
        const last = (await this.call("page.find", { tabId, by: "css", value: css, timeout: 2000 })).matches?.at(-1)?.ref;
        if (last) await this.call("act.scroll", { tabId, ref: last });
      },
      extract: async (item, fields) => (await this.call("extract.schema", { tabId, selectors: { item, fields } })).data ?? [],
      snapshot: async () => (await this.call("page.snapshot", { tabId, mode: "full", maxTokens: 100_000 })).snapshot,
      find: async (css) => (await this.call("page.find", { tabId, by: "css", value: css, timeout: 3000 })).matches?.[0]?.ref,
      /** Returns the path of a temporary image file written by TabAgent. */
      screenshot: async () => {
        const out = await this.raw("page.screenshot", { tabId, format: "jpeg", quality: 88 });
        const file = /(\/\S+\.jpe?g)/.exec(out)?.[1];
        if (!file) throw new Error("TabAgent did not return a screenshot file.");
        return file;
      },
    };
    try { return await fn(tab); } finally { await this.call("tabs", { action: "close", tabId }).catch(() => {}); }
  }
  end() { return this.call("session.end").catch(() => {}); }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A person-like pause, so a year of posts isn't a burst of requests. */
export const pause = (ms) => sleep(ms * (0.75 + Math.random() * 0.5));
