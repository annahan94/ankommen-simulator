// Browser WebSocket session for Gemini Live (web only — uses globalThis.WebSocket).

export const LIVE_MODEL = 'gemini-4-live';

export interface LiveSessionConfig {
  systemInstruction: string;
  voiceName: string;
  customVocabulary?: string[];
  languageCodes?: string[]; // speech-recognition codes for the learning language, e.g. ['de-DE']
  resumeHandle?: string; // a bookmark from an earlier connection: continue that conversation
}

export interface LiveSessionCallbacks {
  onSetupComplete(): void;
  onTranscript(text: string): void;
  onLearnerTranscript?: (text: string) => void;
  onAudioChunk(bytes: Uint8Array): void;
  onTurnComplete?: () => void;
  onClose(closedByApp: boolean, reason: string, code?: number): void;
  onBookmark?: (handle: string) => void;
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
  private closedByApp = false; // close() was called, so the close is not a drop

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
            inputAudioTranscription: {
              ...(config.languageCodes && config.languageCodes.length > 0
                ? { languageCodes: config.languageCodes }
                : {}),
              ...(config.customVocabulary && config.customVocabulary.length > 0
                ? { customVocabulary: config.customVocabulary }
                : {}),
            },
            outputAudioTranscription: {},
            // Asks Google for bookmarks; with a handle, continues from one.
            sessionResumption: config.resumeHandle ? { handle: config.resumeHandle } : {},
            realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 1000 } },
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

      // Some updates carry no handle (e.g. while the NPC is generating): keep the last good one.
      const handle = (msg.sessionResumptionUpdate as { newHandle?: string } | undefined)?.newHandle;
      if (handle) callbacks.onBookmark?.(handle);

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

      const learnerText = (sc.inputTranscription as { text?: string } | undefined)?.text;
      if (learnerText) {
        callbacks.onLearnerTranscript?.(learnerText);
      }

      if (sc.turnComplete) callbacks.onTurnComplete?.();
    };

    this.ws.onerror = () => {
      if (!this.closedByApp) callbacks.onError(new Error('WebSocket error'));
    };
    this.ws.onclose = (e: CloseEvent) => callbacks.onClose(this.closedByApp, e.reason, e.code);
  }

  // Sending on a closed connection raises no error, so callers check this first.
  get isOpen() {
    return this.ws.readyState === 1; // WebSocket.OPEN
  }

  // Sends a typed learner turn (e.g. a corrected line). A steering note, if given, goes first
  // as a hidden turn, the same way sendAudio sends it.
  sendText(text: string, note?: string) {
    if (note) {
      this.ws.send(
        JSON.stringify({
          clientContent: {
            turns: [{ role: 'user', parts: [{ text: note }] }],
            turnComplete: false,
          },
        }),
      );
    }
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text }] }],
          turnComplete: true,
        },
      }),
    );
  }

  // Sends recorded 16kHz PCM audio as a user turn via realtimeInput so the
  // learner's words come back as inputTranscription. If a steering note is
  // provided it is sent first as a hidden clientContent text turn
  // (turnComplete: false) so the model sees it before the audio arrives.
  sendAudio(bytes: Uint8Array, note?: string) {
    if (note) {
      this.ws.send(
        JSON.stringify({
          clientContent: {
            turns: [{ role: 'user', parts: [{ text: note }] }],
            turnComplete: false,
          },
        }),
      );
    }
    // Append 1.7 s of silence (54 400 zero bytes at 16kHz PCM) so automatic
    // speech detection reliably closes the turn without activityEnd.
    const silence = new Uint8Array(54400);
    const combined = new Uint8Array(bytes.length + silence.length);
    combined.set(bytes);
    combined.set(silence, bytes.length);
    for (let i = 0; i < combined.length; i += 3200) {
      const chunk = combined.subarray(i, Math.min(i + 3200, combined.length));
      this.ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: { mimeType: 'audio/pcm;rate=16000', data: bytesToBase64(chunk) },
          },
        }),
      );
    }
  }

  // Sends the opening line explicitly so Gemini says it verbatim.
  // System-instruction-only approaches (ERSTER SATZ) were unreliable —
  // Gemini kept generating its own greeting. Putting the exact line in the
  // user message makes it the most recent instruction, which Gemini follows.
  triggerGreeting(openingLine: string) {
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: `Jetzt anfangen. Sage genau und nur diesen Satz, dann warte: ${openingLine}` }] }],
          turnComplete: true,
        },
      }),
    );
  }

  close() {
    this.closedByApp = true;
    this.ws.close();
  }
}
