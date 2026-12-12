// Step 1.3 agent check: generate a synthetic 48 kHz sine-wave fixture, then assert
// that resampleTo16kMono produces 16 kHz, mono, 16-bit output of the expected length.
// No API key required — the fixture is synthesised in code.

import { writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { resampleTo16kMono, int16ToBytes } from '../src/audio/resample';

const FIXTURE = join(process.cwd(), 'fixtures', 'test-48k.pcm');
const INPUT_RATE = 48000;
const DURATION_S = 2; // seconds of audio

function generateSineWave(sampleRate: number, durationS: number, freqHz = 440): Float32Array {
  const length = Math.round(sampleRate * durationS);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * 0.5;
  }
  return out;
}

function main() {
  // Generate or reuse fixture
  let float32: Float32Array;
  if (!existsSync(FIXTURE)) {
    console.log(`Generating synthetic ${INPUT_RATE} Hz sine-wave fixture (${DURATION_S} s)…`);
    float32 = generateSineWave(INPUT_RATE, DURATION_S);
    const int16 = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) int16[i] = Math.round(float32[i] * 32767);
    writeFileSync(FIXTURE, Buffer.from(new Uint8Array(int16.buffer)));
    console.log(`  Saved: ${int16.length} samples`);
  } else {
    const { readFileSync } = require('fs') as typeof import('fs');
    const raw = readFileSync(FIXTURE);
    const int16in = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
    float32 = new Float32Array(int16in.length);
    for (let i = 0; i < int16in.length; i++) float32[i] = int16in[i] / 32768;
    console.log(`Using existing fixture: ${float32.length} samples`);
  }

  const inputSamples = float32.length;
  console.log(`Input: ${inputSamples} samples at ${INPUT_RATE} Hz (${(inputSamples / INPUT_RATE).toFixed(2)} s)`);

  const out = resampleTo16kMono({ sampleRate: INPUT_RATE, channelCount: 1, samples: float32 });
  const outBytes = int16ToBytes(out);

  const expectedLength = Math.floor((inputSamples / INPUT_RATE) * 16000);
  const tolerance = 50; // samples

  console.log(`Output: ${out.length} samples at 16000 Hz (expected ~${expectedLength})`);

  let pass = true;

  if (Math.abs(out.length - expectedLength) > tolerance) {
    console.error(`FAIL: output length ${out.length} differs from expected ${expectedLength} by more than ${tolerance}`);
    pass = false;
  }

  if (outBytes.length !== out.length * 2) {
    console.error(`FAIL: byte length ${outBytes.length} ≠ samples * 2 (${out.length * 2})`);
    pass = false;
  }

  for (let i = 0; i < out.length; i++) {
    if (out[i] < -32768 || out[i] > 32767) {
      console.error(`FAIL: sample[${i}] = ${out[i]} out of range`);
      pass = false;
      break;
    }
  }

  // Verify 2-channel → mono path as well
  const stereo = new Float32Array(float32.length * 2);
  for (let i = 0; i < float32.length; i++) {
    stereo[i * 2] = float32[i];
    stereo[i * 2 + 1] = float32[i];
  }
  const stereoOut = resampleTo16kMono({ sampleRate: INPUT_RATE, channelCount: 2, samples: stereo });
  if (Math.abs(stereoOut.length - expectedLength) > tolerance) {
    console.error(`FAIL: stereo→mono output length ${stereoOut.length} wrong`);
    pass = false;
  }

  if (pass) {
    console.log('all audio checks passed');
    console.log(`  output: ${out.length} samples (${(out.length / 16000).toFixed(2)} s at 16 kHz mono 16-bit)`);
    console.log(`  bytes: ${outBytes.length}`);
  } else {
    process.exit(1);
  }
}

main();
