// 24 kHz 16-bit mono PCM player via the Web Audio API (browser only).

export class AudioPlayer {
  private ctx: AudioContext | null = null;
  private nextStartTime = 0;

  // Call once from a user-gesture handler to unlock autoplay.
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ sampleRate: 24000 });
    }
    return this.ctx.resume();
  }

  // Reset the scheduling clock so the next queue() call starts from now.
  // Call before replaying stored audio so it isn't scheduled far in the future
  // after live NPC audio has advanced nextStartTime.
  resetTime() {
    this.nextStartTime = 0;
  }

  // Cancel all queued audio (e.g. learner interrupts NPC mid-speech).
  clear() {
    if (!this.ctx) return;
    void this.ctx.close();
    this.ctx = new AudioContext({ sampleRate: 24000 });
    void this.ctx.resume();
    this.nextStartTime = 0;
  }

  queue(pcmBytes: Uint8Array) {
    console.log('[audio] queue entry — ctx:', this.ctx ? this.ctx.state : 'null', 'bytes:', pcmBytes.length);
    if (!this.ctx) return;
    if (pcmBytes.length === 0) return; // skip empty chunks (createBuffer throws on 0 frames)
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    const int16 = new Int16Array(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength / 2);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }
    const buffer = this.ctx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.ctx.destination);
    const startAt = Math.max(this.ctx.currentTime, this.nextStartTime);
    console.log('[audio] queue', pcmBytes.length, 'B ctx:', this.ctx.state, 'start:', startAt.toFixed(3), 'now:', this.ctx.currentTime.toFixed(3));
    source.start(startAt);
    this.nextStartTime = startAt + buffer.duration;
  }
}
