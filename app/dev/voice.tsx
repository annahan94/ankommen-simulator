import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { AudioPlayer } from '../../src/audio/player.web';
import { LiveSession } from '../../src/live/session';
import { MicRecorder } from '../../src/audio/recorder.web';

const TOKEN_URL = '/api/live-token';
const SYSTEM_INSTRUCTION =
  'Du bist Antoine, ein Barista im Café in Berlin. Antworte auf Deutsch, kurz und freundlich.';
const VOICE_NAME = 'Iapetus';

export default function VoiceTestScreen() {
  const [status, setStatus] = useState('Ready');
  const [transcript, setTranscript] = useState('');
  const [chunks, setChunks] = useState(0);
  const [recording, setRecording] = useState(false);
  const sessionRef = useRef<LiveSession | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  const recorderRef = useRef<MicRecorder | null>(null);

  async function handleSpeak() {
    if (!recorderRef.current) recorderRef.current = new MicRecorder();

    if (!recording) {
      try {
        await recorderRef.current.start();
        setRecording(true);
        setStatus('Recording…');
      } catch (err: unknown) {
        setStatus(`Mic error: ${(err as Error).message}`);
      }
    } else {
      const pcmBytes = recorderRef.current.stop();
      setRecording(false);
      setStatus(`Recorded ${pcmBytes.length} bytes — playing back once`);
      // Anna check only: play captured audio once to confirm it sounds right.
      // Removed in step 2.6.
      if (!playerRef.current) playerRef.current = new AudioPlayer();
      await playerRef.current.unlock();
      playerRef.current.queue(pcmBytes);
      setTimeout(() => setStatus('Playback done — mic capture verified'), 2000);
    }
  }

  async function handleTest() {
    setStatus('Fetching token…');
    setTranscript('');

    try {
      setChunks(0);
      if (!playerRef.current) playerRef.current = new AudioPlayer();
      await playerRef.current.unlock();

      const res = await fetch(TOKEN_URL, { method: 'POST' });
      if (!res.ok) throw new Error(`Token error: ${res.status}`);
      const { name: tokenName } = (await res.json()) as { name: string };
      setStatus('Connecting…');

      const session = new LiveSession(
        tokenName,
        { systemInstruction: SYSTEM_INSTRUCTION, voiceName: VOICE_NAME },
        {
          onSetupComplete() {
            setStatus('Connected — sending text turn');
            session.sendText('Hallo, einen Kaffee bitte');
          },
          onTranscript(text) {
            setTranscript((prev) => prev + text);
            setStatus('Receiving…');
          },
          onAudioChunk(bytes) {
            playerRef.current?.queue(bytes);
            setChunks((n) => n + 1);
          },
          onClose() {
            setStatus('Done');
          },
          onError(err) {
            setStatus(`Error: ${err.message}`);
          },
        },
      );
      sessionRef.current = session;
    } catch (err: unknown) {
      setStatus(`Failed: ${(err as Error).message}`);
    }
  }

  return (
    <View
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#f7f7f7' }}
    >
      <View style={{ gap: 16, alignItems: 'center', maxWidth: 400, width: '100%' }}>
        <Text style={{ fontSize: 20, fontWeight: '600' }}>Voice test (step 1.2 / 1.3)</Text>
        <Text style={{ color: '#555' }}>{status}{chunks > 0 ? ` (${chunks} audio chunks)` : ''}</Text>
        <Pressable
          onPress={handleTest}
          style={{ backgroundColor: '#333', paddingVertical: 12, paddingHorizontal: 32, borderRadius: 8 }}
        >
          <Text style={{ color: '#fff', fontWeight: '600' }}>Test NPC reply</Text>
        </Pressable>
        <Pressable
          onPress={handleSpeak}
          style={{
            backgroundColor: recording ? '#c00' : '#555',
            paddingVertical: 12,
            paddingHorizontal: 32,
            borderRadius: 8,
          }}
        >
          <Text style={{ color: '#fff', fontWeight: '600' }}>
            {recording ? 'Stop & play back' : 'Speak (mic test)'}
          </Text>
        </Pressable>
        {transcript ? (
          <ScrollView
            style={{ maxHeight: 200, width: '100%', backgroundColor: '#fff', padding: 12, borderRadius: 8 }}
          >
            <Text style={{ color: '#333' }}>{transcript}</Text>
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}
