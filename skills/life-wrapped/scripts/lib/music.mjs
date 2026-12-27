// A small synthesised track, so the video has sound without anyone's licence.
const RATE = 44100, BPM = 112;
export const BEAT = 60 / BPM, BAR = BEAT * 4;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
// F, G, Em, Am: a lift that never quite settles.
const CHORDS = [[53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62], [57, 60, 64, 67]];

export function makeTrack(seconds) {
  const n = Math.round(seconds * RATE), L = new Float32Array(n), R = new Float32Array(n);
  let seed = 7;
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741824 - 1; };
  const put = (at, len, fn, pan = 0) => {
    const s = Math.round(at * RATE), e = Math.min(n, s + Math.round(len * RATE));
    for (let i = s; i < e; i++) { const v = fn((i - s) / RATE); L[i] += v * (1 - pan); R[i] += v * (1 + pan); }
  };
  const tri = (p) => 4 * Math.abs((p % 1) - 0.5) - 1;
  const bars = Math.ceil(seconds / BAR);
  for (let b = 0; b < bars; b++) {
    const at = b * BAR, chord = CHORDS[b % 4], last = b >= bars - 2;
    // Longer videos breathe: every fourth block of eight bars drops the drums.
    const calm = bars > 24 && b % 32 >= 24 && b % 32 < 30, open = b >= 2 && !calm, up = b % 16 >= 8 ? 12 : 0;
    for (const [i, note] of chord.entries()) {
      const f = hz(note);
      put(at, BAR + 0.3, (t) => 0.034 * Math.min(1, t / 0.25) * Math.min(1, Math.max(0, (BAR + 0.3 - t) / 0.3)) * (tri(f * t) + tri(f * 1.004 * t)), i % 2 ? 0.4 : -0.4);
    }
    for (let k = 0; k < 8; k++) {
      const f = hz(chord[[0, 2, 1, 3, 2, 0, 3, 1][k]] + 12 + (k === 6 || (up && k === 3) ? 12 : 0));
      put(at + k * BEAT / 2, 0.45, (t) => 0.11 * Math.exp(-t * 9) * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t)), k % 2 ? 0.5 : -0.5);
    }
    for (let k = 0; k < 4; k++) {
      if ((!last && !calm) || k === 0) put(at + k * BEAT, 0.28, (t) => 0.5 * Math.exp(-t * 14) * Math.sin(2 * Math.PI * (48 * t + 5.5 * (1 - Math.exp(-t * 32)))));
      if (open && !last) put(at + (k + 0.5) * BEAT, 0.07, (t) => 0.07 * Math.exp(-t * 60) * noise(), 0.25);
      if (open && !last && k % 2) put(at + k * BEAT, 0.16, (t) => 0.16 * Math.exp(-t * 26) * noise());
      if (open) put(at + (k + 0.5) * BEAT, 0.24, (t) => 0.2 * Math.min(1, t * 80) * Math.exp(-t * 7) * tri(hz(chord[0] - 12) * t));
    }
  }
  const wav = Buffer.alloc(44 + n * 4);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + n * 4, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(n * 4, 40);
  const fade = Math.min(2.2, seconds / 3) * RATE;
  for (let i = 0; i < n; i++) {
    const g = Math.min(1, (n - i) / fade) ** 1.5;
    wav.writeInt16LE(Math.round(Math.tanh(L[i] * 1.15) * g * 30000), 44 + i * 4);
    wav.writeInt16LE(Math.round(Math.tanh(R[i] * 1.15) * g * 30000), 46 + i * 4);
  }
  return wav;
}
