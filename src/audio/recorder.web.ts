// Browser-only microphone capture. Returns 16 kHz 16-bit mono PCM bytes per recording.
// Warning 13: echo cancellation + noise suppression on. Warning 1: 48→16 kHz conversion.

import { resampleTo16kMono, int16ToBytes } from './resample';

export class MicRecorder {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private chunks: Float32Array[] = [];
  private sampleRate = 48000;

  async start(): Promise<void> {
    this.chunks = [];
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        sampleRate: 48000,
      },
    });
    this.context = new AudioContext({ sampleRate: 48000 });
    this.sampleRate = this.context.sampleRate;
    const source = this.context.createMediaStreamSource(this.stream);
    // 4096-sample buffer; 1 input channel, 1 output channel
    this.processor = this.context.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (e) => {
      const ch = e.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(ch));
    };
    source.connect(this.processor);
    this.processor.connect(this.context.destination);
  }

  stop(): Uint8Array {
    if (!this.stream || !this.context || !this.processor) return new Uint8Array(0);

    this.processor.disconnect();
    this.stream.getTracks().forEach((t) => t.stop());

    const totalSamples = this.chunks.reduce((n, c) => n + c.length, 0);
    const merged = new Float32Array(totalSamples);
    let offset = 0;
    for (const chunk of this.chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    const int16 = resampleTo16kMono({
      sampleRate: this.sampleRate,
      channelCount: 1,
      samples: merged,
    });

    this.chunks = [];
    this.stream = null;
    this.processor = null;
    // Don't close AudioContext — keeping it avoids a brief re-init delay on next recording
    return int16ToBytes(int16);
  }

  get isRecording(): boolean {
    return this.stream !== null;
  }
}
