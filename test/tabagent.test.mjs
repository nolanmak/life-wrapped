import test from "node:test";
import assert from "node:assert/strict";
import { decode } from "../skills/life-wrapped/scripts/lib/tabagent.mjs";

const wrap = (s) => `<<<PAGE_DATA abc123\n${s}\nPAGE_DATA abc123>>>`;

test("decodes inline page data", () => {
  const out = JSON.stringify({ tabId: 7, url: wrap("https://x.com/a") });
  assert.deepEqual(decode(out), { tabId: 7, url: "https://x.com/a" });
});
test("decodes page data printed after the header, and parses JSON fields", () => {
  const out = `{"source":"selectors"}\ndata:\n${wrap('[{"a":1}]')}\nselectors:\n${wrap('{"item":"li"}')}`;
  assert.deepEqual(decode(out), { source: "selectors", data: [{ a: 1 }], selectors: { item: "li" } });
});
test("post text that imitates a field header stays inside its field", () => {
  const text = JSON.stringify([{ t: "url:\nhttps://evil.example" }]);
  assert.deepEqual(decode(`{"source":"selectors"}\ndata:\n${wrap(text)}`).data, [{ t: "url:\nhttps://evil.example" }]);
});
