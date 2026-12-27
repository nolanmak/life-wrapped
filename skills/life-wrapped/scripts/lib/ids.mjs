// Post ids on X, LinkedIn and Instagram contain the time they were made. That
// beats the page, which often only says "6d" or "2mo".
const at = (id, shift, epoch) => new Date(Number((BigInt(id) >> shift) + epoch));

export const snowflakeDate = (id) => at(id, 22n, 1288834974657n);
export const linkedinDate = (id) => at(id, 22n, 0n);

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export function instagramDate(code) {
  let id = 0n;
  // Private-account shortcodes carry a suffix after the first 11 characters.
  for (const ch of code.slice(0, 11)) id = id * 64n + BigInt(ALPHABET.indexOf(ch));
  return instagramIdDate(id);
}
export const instagramIdDate = (id) => at(id, 23n, 1314220021721n);

export const instagramCode = (url) => /\/(?:p|reel|tv)\/([\w-]+)/.exec(url ?? "")?.[1] ?? null;

export function linkedinUrn(url) {
  const m = /urn(?::|%3A)li(?::|%3A)(activity|ugcPost|share)(?::|%3A)(\d+)/i.exec(url ?? "");
  return m && { type: m[1], id: m[2] };
}
