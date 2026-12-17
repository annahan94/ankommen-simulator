// Unit test for src/audio/speechCheck.ts: npm run test-speech-check
import { checkSpeech } from '../src/audio/speechCheck';

const RATE = 16000;
function tone(ms: number, amp: number): Int16Array {
  const n = Math.round((RATE * ms) / 1000);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(amp * Math.sin((2 * Math.PI * 220 * i) / RATE));
  return out;
}
function join(...parts: Int16Array[]): Int16Array {
  const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const cases: Array<[string, Int16Array, string]> = [
  ['digital silence', tone(1500, 0), 'silent'],
  ['quiet room hum', tone(1500, 60), 'silent'],
  ['a 100 ms blip in silence', join(tone(700, 0), tone(100, 8000), tone(700, 0)), 'tooShort'],
  ['a short "Ja" (300 ms)', join(tone(500, 0), tone(300, 6000), tone(500, 0)), 'ok'],
  ['a full sentence (1.5 s)', join(tone(300, 40), tone(1500, 5000), tone(300, 40)), 'ok'],
];
let failed = 0;
for (const [name, samples, want] of cases) {
  const got = checkSpeech(samples);
  const ok = got === want;
  if (!ok) failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}: ${got}${ok ? '' : ` (expected ${want})`}`);
}
console.log(`\n${cases.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
