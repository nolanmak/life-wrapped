import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const load = () => { const c = vm.createContext({}); vm.runInContext(fs.readFileSync(new URL("../skills/life-wrapped/template/shape.js", import.meta.url), "utf8"), c); return c.frameShape; };
test("photos keep a comfortable shape; tall stories stay whole", () => {
  const shape = load();
  assert.equal(shape(1080, 1350).ratio, 0.8);
  assert.equal(shape(1080, 1920).ratio, 0.5625);
  assert.equal(shape(1900, 1000).ratio, 1.6);
  assert.equal(shape(1900, 1000).banner, false);
});
test("a banner is shown whole, and sits low so it doesn't cover faces", () => {
  const s = load()(3000, 1000);
  assert.deepEqual([s.ratio, s.banner], [3, true]);
});
