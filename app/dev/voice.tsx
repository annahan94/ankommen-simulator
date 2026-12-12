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
  // Step 1.2 / 1.3 state
  const [status, setStatus] = useState('Ready');
  const [transcript, setTranscript] = useState('');
  const [chunks, setChunks] = useState(0);
  const [recording, setRecording] = useState(false);
  const sessionRef = useRef<LiveSession | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  const recorderRef = useRef<MicRecorder | null>(null);

  // Step 1.4 state
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'connecting' | 'ready' | 'recording' | 'waiting' | 'error'>('idle');
  const [learnerTranscript, setLearnerTranscript] = useState('');
  const [npcTranscript, setNpcTranscript] = useState('');
  const [voiceChunks, setVoiceChunks] = useState(0);
  const voiceSessionRef = useRef<LiveSession | null>(null);
  const voicePlayerRef = useRef<AudioPlayer | null>(null);
  const voiceRecorderRef = useRef<MicRecorder | null>(null);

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

  async function handleVoiceConnect() {
    setVoiceStatus('connecting');
    setLearnerTranscript('');
    setNpcTranscript('');
    setVoiceChunks(0);
    voiceSessionRef.current?.close();

    try {
      if (!voicePlayerRef.current) voicePlayerRef.current = new AudioPlayer();
      await voicePlayerRef.current.unlock();

      const res = await fetch(TOKEN_URL, { method: 'POST' });
      if (!res.ok) throw new Error(`Token error: ${res.status}`);
      const { name: tokenName } = (await res.json()) as { name: string };

      const session = new LiveSession(
        tokenName,
        { systemInstruction: SYSTEM_INSTRUCTION, voiceName: VOICE_NAME },
        {
          onSetupComplete() { setVoiceStatus('ready'); },
          onLearnerTranscript(text) { setLearnerTranscript((prev) => prev + text); },
          onTranscript(text) {
            setNpcTranscript((prev) => prev + text);
            setVoiceStatus('waiting');
          },
          onAudioChunk(bytes) {
            voicePlayerRef.current?.queue(bytes);
            setVoiceChunks((n) => n + 1);
          },
          onClose() { if (voiceStatus !== 'error') setVoiceStatus('idle'); },
          onError() { setVoiceStatus('error'); },
        },
      );
      voiceSessionRef.current = session;
    } catch (err: unknown) {
      setVoiceStatus('error');
    }
  }

  async function handleVoiceSpeak() {
    const session = voiceSessionRef.current;
    if (!session) return;

    if (!voiceRecorderRef.current) voiceRecorderRef.current = new MicRecorder();

    if (voiceStatus === 'ready' || voiceStatus === 'waiting') {
      try {
        await voiceRecorderRef.current.start();
        session.activityStart();
        setVoiceStatus('recording');
        setLearnerTranscript('');
        setNpcTranscript('');
        setVoiceChunks(0);
      } catch (err: unknown) {
        setVoiceStatus('error');
      }
    } else if (voiceStatus === 'recording') {
      const pcmBytes = voiceRecorderRef.current.stop();
      session.sendAudio(pcmBytes);
      session.activityEnd();
      setVoiceStatus('waiting');
    }
  }

  const voiceStatusLabel: Record<string, string> = {
    idle: 'Not connected',
    connecting: 'Connecting…',
    ready: 'Ready — tap Speak',
    recording: 'Recording… tap to send',
    waiting: `Waiting for reply${voiceChunks > 0 ? ` (${voiceChunks} chunks)` : ''}`,
    error: 'Error — reconnect to try again',
  };

  return (
    <ScrollView contentContainerStyle={{ alignItems: 'center', padding: 24, backgroundColor: '#f7f7f7' }}>
      <View style={{ gap: 16, alignItems: 'center', maxWidth: 400, width: '100%' }}>

        <Text style={{ fontSize: 20, fontWeight: '600' }}>Steps 1.2 / 1.3 — text + mic test</Text>
        <Text style={{ color: '#555' }}>{status}{chunks > 0 ? ` (${chunks} audio chunks)` : ''}</Text>
        <Pressable
          onPress={handleTest}
          style={{ backgroundColor: '#333', paddingVertical: 12, paddingHorizontal: 32, borderRadius: 8 }}
        >
          <Text style={{ color: '#fff', fontWeight: '600' }}>Test NPC reply</Text>
        </Pressable>
        <Pressable
          onPress={handleSpeak}
          style={{ backgroundColor: recording ? '#c00' : '#555', paddingVertical: 12, paddingHorizontal: 32, borderRadius: 8 }}
        >
          <Text style={{ color: '#fff', fontWeight: '600' }}>
            {recording ? 'Stop & play back' : 'Speak (mic test)'}
          </Text>
        </Pressable>
        {transcript ? (
          <View style={{ width: '100%', backgroundColor: '#fff', padding: 12, borderRadius: 8 }}>
            <Text style={{ color: '#888', fontSize: 12, marginBottom: 4 }}>NPC</Text>
            <Text style={{ color: '#333' }}>{transcript}</Text>
          </View>
        ) : null}

        <View style={{ height: 1, backgroundColor: '#ddd', width: '100%', marginVertical: 8 }} />

        <Text style={{ fontSize: 20, fontWeight: '600' }}>Step 1.4 — full voice loop</Text>
        <Text style={{ color: '#555' }}>{voiceStatusLabel[voiceStatus]}</Text>
        <Pressable
          onPress={handleVoiceConnect}
          style={{ backgroundColor: '#1a4', paddingVertical: 12, paddingHorizontal: 32, borderRadius: 8 }}
        >
          <Text style={{ color: '#fff', fontWeight: '600' }}>Connect</Text>
        </Pressable>
        {(voiceStatus === 'ready' || voiceStatus === 'recording' || voiceStatus === 'waiting') && (
          <Pressable
            onPress={handleVoiceSpeak}
            disabled={voiceStatus === 'waiting'}
            style={{
              backgroundColor: voiceStatus === 'recording' ? '#c00' : voiceStatus === 'waiting' ? '#999' : '#226',
              paddingVertical: 12,
              paddingHorizontal: 32,
              borderRadius: 8,
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '600' }}>
              {voiceStatus === 'recording' ? 'Stop & Send' : 'Speak'}
            </Text>
          </Pressable>
        )}
        {learnerTranscript ? (
          <View style={{ width: '100%', backgroundColor: '#e8f0ff', padding: 12, borderRadius: 8 }}>
            <Text style={{ color: '#888', fontSize: 12, marginBottom: 4 }}>You</Text>
            <Text style={{ color: '#333' }}>{learnerTranscript}</Text>
          </View>
        ) : null}
        {npcTranscript ? (
          <View style={{ width: '100%', backgroundColor: '#fff', padding: 12, borderRadius: 8 }}>
            <Text style={{ color: '#888', fontSize: 12, marginBottom: 4 }}>NPC</Text>
            <Text style={{ color: '#333' }}>{npcTranscript}</Text>
          </View>
        ) : null}

      </View>
    </ScrollView>
  );
}
