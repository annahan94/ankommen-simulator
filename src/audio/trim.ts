// Shorten every silent gap to at most 300 ms. 16 kHz mono Int16.
export function trimSilence(s: Int16Array): Int16Array {
  const F = 320;
  const n = Math.ceil(s.length / F);
  const rms: number[] = [];
  for (let i = 0; i < n; i++) {
    let e = 0, c = 0;
    for (let j = i * F; j < Math.min(s.length, (i + 1) * F); j++) {
      e += s[j] * s[j]; c++;
    }
    rms.push(Math.sqrt(e / c));
  }
  const loud = [...rms].sort((a, b) => a - b)[Math.floor(n * 0.95)];
  const th = loud * 0.08;
  const out: Int16Array[] = [];
  let q = 0;
  for (let i = 0; i < n; i++) {
    q = rms[i] < th ? q + 1 : 0;
    if (q <= 15) out.push(s.subarray(i * F, (i + 1) * F));
  }
  const result = new Int16Array(out.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const x of out) { result.set(x, p); p += x.length; }
  return result;
}
