// Converts raw PCM audio to 16 kHz, mono, 16-bit signed PCM.
// Pure function — no browser or Node APIs — so it can run in any test environment.

export interface PcmInfo {
  sampleRate: number;
  channelCount: number;
  // Float32 samples, interleaved if channelCount > 1
  samples: Float32Array;
}

export function resampleTo16kMono(input: PcmInfo): Int16Array {
  const { sampleRate, channelCount, samples } = input;
  const targetRate = 16000;

  // Mix to mono first (average across channels)
  const monoLength = Math.floor(samples.length / channelCount);
  const mono = new Float32Array(monoLength);
  for (let i = 0; i < monoLength; i++) {
    let sum = 0;
    for (let c = 0; c < channelCount; c++) sum += samples[i * channelCount + c];
    mono[i] = sum / channelCount;
  }

  // Resample using linear interpolation
  const ratio = sampleRate / targetRate;
  const outLength = Math.floor(monoLength / ratio);
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const lo = Math.floor(srcPos);
    const hi = Math.min(lo + 1, monoLength - 1);
    const frac = srcPos - lo;
    const sample = mono[lo] * (1 - frac) + mono[hi] * frac;
    out[i] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
  }
  return out;
}

// Convenience: convert a Vercel/Web Audio API Float32Array channel buffer (single channel, any rate)
export function float32To16kMono(samples: Float32Array, sampleRate: number): Int16Array {
  return resampleTo16kMono({ sampleRate, channelCount: 1, samples });
}

// Pack Int16Array to Uint8Array (little-endian, as Gemini expects)
export function int16ToBytes(samples: Int16Array): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    bytes[i * 2] = samples[i] & 0xff;
    bytes[i * 2 + 1] = (samples[i] >> 8) & 0xff;
  }
  return bytes;
}
