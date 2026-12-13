// Browser WebSocket session for Gemini Live (web only — uses globalThis.WebSocket).

export const LIVE_MODEL = 'gemini-4-live';

export interface LiveSessionConfig {
  systemInstruction: string;
  voiceName: string;
}

export interface LiveSessionCallbacks {
  onSetupComplete(): void;
  onTranscript(text: string): void;
  onLearnerTranscript?: (text: string) => void;
  onAudioChunk(bytes: Uint8Array): void;
  onTurnComplete?: () => void;
  onClose(): void;
  onError(err: Error): void;
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let str = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    str += String.fromCharCode(...bytes.subarray(i, Math.min(i + 8192, bytes.length)));
  }
  return btoa(str);
}

export class LiveSession {
  private ws: WebSocket;

  constructor(tokenName: string, config: LiveSessionConfig, callbacks: LiveSessionCallbacks) {
    // Constrained endpoint for ephemeral tokens; token goes as access_token (not key).
    const url =
      `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta` +
      `.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(tokenName)}`;
    this.ws = new WebSocket(url);
    // Gemini sends binary frames; arraybuffer lets us decode them synchronously.
    this.ws.binaryType = 'arraybuffer';

    this.ws.onopen = () => {
      this.ws.send(
        JSON.stringify({
          setup: {
            model: `models/${LIVE_MODEL}`,
            systemInstruction: { parts: [{ text: config.systemInstruction }] },
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: config.voiceName } },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
          },
        }),
      );
    };

    this.ws.onmessage = (event: MessageEvent) => {
      let msg: Record<string, unknown>;
      try {
        const text =
          typeof event.data === 'string'
            ? event.data
            : new TextDecoder().decode(event.data as ArrayBuffer);
        msg = JSON.parse(text);
      } catch {
        return;
      }

      if (msg.setupComplete) {
        callbacks.onSetupComplete();
      }

      const sc = msg.serverContent as Record<string, unknown> | undefined;
      if (!sc) return;

      const parts = (
        ((sc.modelTurn as Record<string, unknown> | undefined)?.parts ?? []) as Array<
          Record<string, unknown>
        >
      );
      for (const part of parts) {
        const inlineData = part.inlineData as { data?: string } | undefined;
        if (inlineData?.data) {
          callbacks.onAudioChunk(base64ToBytes(inlineData.data));
        }
      }

      const text = (sc.outputTranscription as { text?: string } | undefined)?.text;
      if (text) callbacks.onTranscript(text);

      // Debug: log serverContent keys so we can verify inputTranscription is arriving
      console.debug('[live] serverContent keys:', Object.keys(sc));
      const learnerText = (sc.inputTranscription as { text?: string } | undefined)?.text;
      if (learnerText) {
        console.debug('[live] inputTranscription:', learnerText);
        callbacks.onLearnerTranscript?.(learnerText);
      }

      if (sc.turnComplete) callbacks.onTurnComplete?.();
    };

    this.ws.onerror = () => callbacks.onError(new Error('WebSocket error'));
    this.ws.onclose = () => callbacks.onClose();
  }

  sendText(text: string) {
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text }] }],
          turnComplete: true,
        },
      }),
    );
  }

  // Sends recorded 16kHz PCM audio as a user turn.
  // Uses clientContent (not activityStart/activityEnd) because on gemini-4-live
  // the activityEnd signal does not reliably trigger reply generation.
  sendAudio(bytes: Uint8Array) {
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{
            role: 'user',
            parts: [{ inlineData: { mimeType: 'audio/pcm;rate=16000', data: bytesToBase64(bytes) } }],
          }],
          turnComplete: true,
        },
      }),
    );
  }

  activityStart() {
    this.ws.send(JSON.stringify({ realtimeInput: { activityStart: {} } }));
  }

  activityEnd() {
    this.ws.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }));
  }

  // Sends a silent empty turn to trigger the NPC's opening line.
  // Gemini Live won't start generating without a first client message,
  // even when the system instruction says to open immediately.
  triggerGreeting() {
    // 'Hallo?' triggered Gemini's greeting response, overriding the scripted
    // opening line. '.' caused no response (no language signal).
    // 'Na?' is ambiguous with English slang.
    // 'Los.' is unambiguously German ('Go.') — gives Gemini a clear German
    // language signal without being a greeting, so it falls back to the
    // system instruction's ERSTER SATZ directive.
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: 'Los.' }] }],
          turnComplete: true,
        },
      }),
    );
  }

  sendLanguageReminder(text: string) {
    this.ws.send(JSON.stringify({ realtimeInput: { text } }));
  }

  close() {
    this.ws.close();
  }
}
