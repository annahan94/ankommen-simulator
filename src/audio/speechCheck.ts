// Decides, on the device and before sending, whether a recording holds enough speech.
// 16 kHz mono 16-bit PCM. Thresholds are first guesses (17 Dec 2026): tune them on a real
// microphone. Too high and quiet speakers count as silent; too low and room noise counts as speech.

export type SpeechVerdict = 'ok' | 'silent' | 'tooShort';

const FRAME = 320; // 20 ms at 16 kHz
export const SILENCE_RMS = 150; // loudest 20 ms below this (about -47 dBFS) counts as silence
export const MIN_SPEECH_MS = 200; // less than this much sound counts as too short ("Ja" is about 250 ms)

export function checkSpeech(samples: Int16Array): SpeechVerdict {
  const rms: number[] = [];
  for (let i = 0; i < samples.length; i += FRAME) {
    let e = 0;
    const end = Math.min(samples.length, i + FRAME);
    for (let j = i; j < end; j++) e += samples[j] * samples[j];
    rms.push(Math.sqrt(e / Math.max(1, end - i)));
  }
  const loudest = rms.reduce((m, x) => Math.max(m, x), 0);
  if (loudest < SILENCE_RMS) return 'silent';
  const threshold = Math.max(SILENCE_RMS, loudest * 0.2);
  const speechMs = rms.filter(x => x >= threshold).length * 20;
  return speechMs < MIN_SPEECH_MS ? 'tooShort' : 'ok';
}
