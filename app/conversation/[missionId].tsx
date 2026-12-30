import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, Check, Languages, Lightbulb, Mic, Pause, Pencil, RotateCcw, Square, Volume2, X } from 'lucide-react-native';
import { Button, Text } from 'tamagui';
import { getMissions, getLocations, getKeyPhrasesForTasks, getVocabString, getPluralLookup } from '../../src/data/load';
import { setDebriefStore } from '../../src/state/debriefData';
import { trimSilence } from '../../src/audio/trim';
import { checkSpeech } from '../../src/audio/speechCheck';
import { createTracker } from '../../src/live/topicTracker';
import { buildTurnNote } from '../../src/live/turnNote';
import type { Tracker } from '../../src/live/topicTracker';
import type { Npc } from '../../src/data/types';
import { selectNpc } from '../../src/live/selectNpc';
import { checkTurn, fetchHint, fetchTranslation } from '../../src/gemini/client';
import { createMissionState, applyTurnCheck, computeBadge, type MissionState } from '../../src/state/missionState';
import TasksSheet from '../../src/components/TasksSheet';
import ConnectionDialog from '../../src/components/ConnectionDialog';
import { LiveSession, type LiveSessionCallbacks, type LiveSessionConfig } from '../../src/live/session';
import { MicRecorder } from '../../src/audio/recorder.web';
import MicPermissionScreen from '../../src/components/MicPermissionScreen';
import { sharedPlayer } from '../../src/audio/sharedPlayer.web';
import { getSettings, isTermsAgreed, languageName, speechLanguageCode, cityName } from '../../src/state/settings';
import { uiText } from '../../src/state/uiText';


type Phase = 'checking' | 'permission' | 'connecting' | 'failed' | 'active';
type SpeakPhase = 'idle' | 'recording' | 'transcribing';
type SpeechNoticeKey = 'speechSilent' | 'speechTooShort' | 'speechInaudible';

// After sending, how long to wait for Gemini's transcript of the learner before giving up.
const TRANSCRIPT_TIMEOUT_MS = 10000;
// A line held until the NPC's reply ends goes out after this long anyway.
const HELD_LINE_TIMEOUT_MS = 10000;
// After resuming, how long to wait for the rest of a cut-off reply to start. After about 8 s away,
// Google resends nothing of it, not even its end (tested 30 Dec 2026).
const REST_WAIT_MS = 2000;
const BOOKMARK_LIFETIME_MS = 2 * 60 * 60 * 1000;
const BUSY_RETRY_MS = 3000;
const BUSY_GIVE_UP_MS = 130000; // Google can count the old connection as open for two minutes
const RATE_RETRY_MS = 3000; // a rate-limited start is retried once, after this long
const QUIET_LIMIT_MS = 10000; // a silent reconnect taking longer than this shows the dialog

// What the dialog says after a drop.
type Drop = { kind: 'restart' } | { kind: 'resume'; note?: 'stillOffline' | 'rateLimited' } | { kind: 'reconnecting' };
type ReconnectResult = 'ok' | 'busy' | 'gone' | 'rateLimited' | 'failed';

type Bubble = {
  id: string;
  speaker: 'npc' | 'learner';
  text: string;
  audioBytes?: Uint8Array[]; // NPC bubbles only
  translation?: string;
};

const missions = getMissions();
const locations = getLocations();

function AppBar({
  titleDe, titleEn, showFinish, finishEmphasis, onClose, onFinish,
}: {
  titleDe: string; titleEn: string;
  showFinish?: boolean; finishEmphasis?: boolean;
  onClose?: () => void; onFinish?: () => void;
}) {
  return (
    <View style={s.appBar}>
      <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityLabel="Close">
        <X size={18} color="#1A1A1A" />
      </TouchableOpacity>
      <View style={s.appBarTitles}>
        <Text style={s.appBarDe}>{titleDe}</Text>
        <Text style={s.appBarEn}>{titleEn}</Text>
      </View>
      {showFinish && (
        <TouchableOpacity onPress={onFinish} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Text style={[s.finishBtn, finishEmphasis && s.finishBtnEmphasis]}>Finish</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// Restart after a dropped connection gives the conversation a new key, so React builds it from
// nothing: anything still running for the old one (a task check, a hint) can't reach the new one.
export default function ConversationScreen() {
  const [restarts, setRestarts] = useState(0);
  return (
    <Conversation
      key={restarts}
      isRestart={restarts > 0}
      onRestart={() => {
        void sharedPlayer.unlock(); // inside the tap, so the opening line can play
        setRestarts(n => n + 1);
      }}
    />
  );
}

function Conversation({ isRestart, onRestart }: { isRestart: boolean; onRestart: () => void }) {
  // Read when the screen opens, so choices saved by welcome in this visit are used.
  const [settings] = useState(getSettings);
  const LEARNING_LANGUAGE_NAME = languageName(settings.learningLanguage);
  const TRANSLATION_LANGUAGE_NAME = languageName(settings.translationLanguage);
  const CITY_NAME = cityName(settings);
  const { missionId } = useLocalSearchParams<{ missionId: string }>();
  const [phase, setPhase] = useState<Phase>(isRestart ? 'connecting' : 'checking');
  // Google refused the start with "too many requests": retrying by itself, or waiting for a tap
  const [rateLimit, setRateLimit] = useState<'retrying' | 'manual' | null>(null);
  const [connectTry, setConnectTry] = useState(0); // bumped by the banner's "Try again"
  const [drop, setDrop] = useState<Drop | null>(null); // the connection was lost mid-conversation
  const dropRef = useRef(drop); // the dialog as last shown, for listeners set up earlier
  dropRef.current = drop;
  const [npc, setNpc] = useState<Npc | null>(null);

  // Bubble state
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [pendingNpcText, setPendingNpcText] = useState('');
  const [isNpcPlaying, setIsNpcPlaying] = useState(false);
  const [playingBubbleId, setPlayingBubbleId] = useState<string | null>(null);
  const [learnerTranscript, setLearnerTranscript] = useState('');
  const [speakPhase, setSpeakPhase] = useState<SpeakPhase>('idle');
  const [completedTaskIds, setCompletedTaskIds] = useState<Set<string>>(new Set());
  const [showTick, setShowTick] = useState(false);
  const [taskSheetOpen, setTaskSheetOpen] = useState(false);

  const [npcSaidGoodbye, setNpcSaidGoodbye] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<SpeechNoticeKey | null>(null);

  // Hint (3.4)
  const [hintLoading, setHintLoading] = useState(false);
  const [hintText, setHintText] = useState<string | null>(null);

  // Edit a misheard line (4.3)
  const [editingBubbleId, setEditingBubbleId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  // Bubble translation (3.5)
  const [translationCache, setTranslationCache] = useState<Record<string, string>>({});
  const [translationVisible, setTranslationVisible] = useState<Set<string>>(new Set());
  const [translationLoading, setTranslationLoading] = useState<Set<string>>(new Set());
  const [translationFailed, setTranslationFailed] = useState<Set<string>>(new Set()); // shows ↻

  // Refs
  const pendingNpcTextRef = useRef('');
  const npcAudioBytesRef = useRef<Uint8Array[]>([]);
  const learnerTranscriptRef = useRef('');
  const learnerFinalizedRef = useRef(true);
  const replayTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRef = useRef<LiveSession | null>(null);
  const languageReminderRef = useRef('');
  const languageReminderDueRef = useRef(false); // sent with the learner's next recording
  const cutNoteRef = useRef(''); // note template: tells the NPC what the learner heard of a cut-off reply
  const cutReplyRef = useRef(false); // the reply now arriving or ending was cut off by a drop
  const cutLineRef = useRef<string | null>(null); // what the learner saw of it, for their next line
  const npcSaidGoodbyeRef = useRef(false);
  const micRef = useRef<MicRecorder | null>(null);
  const connectAttempt = useRef(0);
  const challengeTextRef = useRef<string>('none');
  const trackerRef = useRef<Tracker | null>(null);
  const trackerLearnerRef = useRef('');
  const interruptedRef = useRef(false);
  const liveReplyRef = useRef(false); // the barista's live reply is still arriving
  const mutedRef = useRef(false); // learner paused the live reply: keep its audio, don't play it
  const pendingAudioRef = useRef<{ bytes: Uint8Array; note?: string } | null>(null);
  const pendingEditRef = useRef<string | null>(null); // corrected line held until an interrupted reply ends
  const awaitingEditReplyRef = useRef(false); // corrected line sent, NPC's reply not finished yet
  const editReplyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reconnecting
  const lineLostRef = useRef(false); // a sent line went down with the connection
  const bookmarkRef = useRef(''); // Google's latest handle for continuing this conversation
  const connectionRef = useRef<{ config: LiveSessionConfig; callbacks: LiveSessionCallbacks } | null>(null);
  const droppedAtRef = useRef(0); // 0 while connected
  const reconnectFailuresRef = useRef(0);
  const reconnectingRef = useRef(false); // one attempt at a time
  const reconnectSessionRef = useRef<LiveSession | null>(null); // not yet set up
  const aliveRef = useRef(true);
  const heldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lateReplyRef = useRef(false); // a held line went out before the reply ahead of it ended
  const restTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null); // see REST_WAIT_MS

  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView> | null>(null);
  const missionStateRef = useRef<MissionState>(createMissionState());
  const transcriptRef = useRef('');
  const npcRoleEnRef = useRef('');
  const tickTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevCompletedCountRef = useRef(0);
  const learnerTurnCountRef = useRef(0); // a hint asked for before the latest learner turn is stale
  const awaitingTranscriptRef = useRef(false); // audio sent, learner's transcript not back yet
  const transcriptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mission = missions.find(m => m.id === missionId);
  const location = mission ? locations.find(l => l.id === mission.locationId) : null;

  // The hidden note for the next recording. Call once per recording: it uses up the reminder
  // and moves the tracker on.
  function nextNote(): string | undefined {
    const reminder = languageReminderDueRef.current ? languageReminderRef.current : '';
    languageReminderDueRef.current = false;
    // Once, after a cut-off reply: if the learner asks what was said, the NPC says it all again.
    const heard = cutLineRef.current?.replace(/—$/, '').trim();
    const cut = heard && cutNoteRef.current ? cutNoteRef.current.replace('{heard}', heard) : '';
    cutLineRef.current = null;
    return buildTurnNote(trackerRef.current?.note(), [reminder, cut].filter(Boolean).join('\n'));
  }

  // A short message above the footer (no speech heard). Hides itself after 5 seconds.
  function showSpeechNotice(key: SpeechNoticeKey) {
    setSpeechNotice(key);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setSpeechNotice(null), 5000);
  }

  function stopAwaitingTranscript() {
    awaitingTranscriptRef.current = false;
    if (transcriptTimerRef.current) {
      clearTimeout(transcriptTimerRef.current);
      transcriptTimerRef.current = null;
    }
  }

  // Call right after the learner's audio goes to Gemini. If no transcript of it comes back,
  // Speak returns to normal and the learner sees why, instead of a spinner that never ends.
  function startAwaitingTranscript() {
    stopAwaitingTranscript();
    awaitingTranscriptRef.current = true;
    transcriptTimerRef.current = setTimeout(() => {
      if (!awaitingTranscriptRef.current) return;
      stopAwaitingTranscript();
      setSpeakPhase('idle');
      showSpeechNotice('speechInaudible');
    }, TRANSCRIPT_TIMEOUT_MS);
  }

  // A corrected line goes as text, so no transcript comes back: wait for the NPC's reply to end
  // instead. Speak shows a spinner meanwhile; if no reply comes, it returns quietly.
  function stopAwaitingEditReply() {
    awaitingEditReplyRef.current = false;
    if (editReplyTimerRef.current) {
      clearTimeout(editReplyTimerRef.current);
      editReplyTimerRef.current = null;
    }
  }

  function sendEditedLine(text: string) {
    if (!sessionRef.current?.isOpen) {
      // Disconnected: hold the line and reconnect; it goes out once the connection is back.
      handleDrop();
      pendingEditRef.current = text;
      setSpeakPhase('transcribing');
      void reconnect(true);
      return;
    }
    sessionRef.current.sendText(text, nextNote());
    trackerLearnerRef.current = text; // the topic tracker reads it when the reply ends
    stopAwaitingEditReply();
    awaitingEditReplyRef.current = true;
    setSpeakPhase('transcribing');
    editReplyTimerRef.current = setTimeout(() => {
      if (!awaitingEditReplyRef.current) return;
      stopAwaitingEditReply();
      setSpeakPhase('idle');
    }, TRANSCRIPT_TIMEOUT_MS);
  }

  // Turn check for a corrected learner line (spec convo-11: an edit can complete a task).
  function runEditTurnCheck(transcript: string) {
    if (!mission) return;
    const state = missionStateRef.current;
    const openTasks = mission.tasks.filter(t => !state.completedTaskIds.has(t.id));
    if (openTasks.length === 0) return;
    const keyPhraseMap = getKeyPhrasesForTasks(missionId ?? '');
    const openTasksStr = openTasks.map(t => `${t.id}: ${t.text.en ?? ''}`).join('\n');
    const keyPhrasesStr = openTasks
      .map(t => {
        const pos = parseInt(t.id.split('-').pop() ?? '0', 10);
        const phrases = keyPhraseMap.get(pos) ?? [];
        return phrases.length ? `${t.id}: ${phrases.join(' / ')}` : null;
      })
      .filter((x): x is string => x !== null)
      .join('\n');
    void (async () => {
      const result = await checkTurn({
        learningLanguageName: LEARNING_LANGUAGE_NAME,
        npcRoleEn: npcRoleEnRef.current,
        transcript,
        openTasks: openTasksStr,
        keyPhrases: keyPhrasesStr,
      });
      if (result) {
        applyTurnCheck(missionStateRef.current, result);
        setCompletedTaskIds(new Set(missionStateRef.current.completedTaskIds));
      }
    })();
  }

  // The connection is gone mid-conversation. After a silence, with the learner online and a
  // bookmark to resume from, show nothing and reconnect when it is next needed. Otherwise say so.
  // Uses only refs and state setters, so the session callbacks can call it at any time.
  function handleDrop() {
    if (droppedAtRef.current) return; // already disconnected
    droppedAtRef.current = Date.now();
    // An NPC reply cut off mid-sentence ends in a dash, so the learner sees that words are missing.
    if (liveReplyRef.current && pendingNpcTextRef.current.trim()) {
      pendingNpcTextRef.current = pendingNpcTextRef.current.trimEnd() + '—';
      setPendingNpcText(pendingNpcTextRef.current);
      cutReplyRef.current = true;
    }
    // A line sent but not yet answered is lost, spoken or typed. Say so once reconnected.
    if (awaitingTranscriptRef.current || awaitingEditReplyRef.current) lineLostRef.current = true;
    // A cut-off reply, or a learner waiting for one, can't wait for the next tap.
    const waiting = liveReplyRef.current || awaitingTranscriptRef.current || awaitingEditReplyRef.current;
    // Nothing more comes from this connection, so stop waiting for it here.
    stopAwaitingTranscript();
    stopAwaitingEditReply();
    setSpeakPhase(p => (p === 'transcribing' ? 'idle' : p));
    sessionRef.current?.close();
    sessionRef.current = null;
    stopHoldTimer();
    stopRestWait();
    if (navigator.onLine && bookmarkRef.current) {
      if (waiting || pendingAudioRef.current || pendingEditRef.current) void reconnect(true);
      return;
    }
    // A held line is gone: the learner says it again.
    pendingAudioRef.current = null;
    pendingEditRef.current = null;
    showDropDialog({ kind: bookmarkRef.current ? 'resume' : 'restart' });
  }

  // Stops the microphone and the NPC, and puts the dialog up.
  function showDropDialog(next: Drop) {
    micRef.current?.stop();
    micRef.current = null;
    sharedPlayer.clear();
    if (replayTimeoutRef.current) clearTimeout(replayTimeoutRef.current);
    stopAwaitingTranscript();
    stopAwaitingEditReply();
    stopHoldTimer();
    stopRestWait();
    liveReplyRef.current = false;
    interruptedRef.current = false;
    mutedRef.current = false;
    lateReplyRef.current = false;
    setSpeakPhase('idle');
    setIsNpcPlaying(false);
    setPlayingBubbleId(null);
    setDrop(next);
  }

  function stopHoldTimer() {
    if (heldTimerRef.current) clearTimeout(heldTimerRef.current);
    heldTimerRef.current = null;
  }

  function stopRestWait() {
    if (restTimerRef.current) clearTimeout(restTimerRef.current);
    restTimerRef.current = null;
  }

  // Sends the line that was waiting for the NPC's reply to end.
  function sendHeldLine() {
    stopHoldTimer();
    if (!sessionRef.current?.isOpen) return; // stays held until the connection is back
    const audio = pendingAudioRef.current;
    const text = pendingEditRef.current;
    interruptedRef.current = false;
    pendingAudioRef.current = null;
    pendingEditRef.current = null;
    if (audio) {
      // nextNote() here, not earlier: the tracker has now seen the NPC's interrupted turn.
      sessionRef.current.sendAudio(audio.bytes, nextNote());
      startAwaitingTranscript();
    } else if (text) {
      sendEditedLine(text);
    }
  }

  function startHoldTimer() {
    stopHoldTimer();
    heldTimerRef.current = setTimeout(() => {
      lateReplyRef.current = true;
      sendHeldLine();
    }, HELD_LINE_TIMEOUT_MS);
  }

  // A reply cut off by a drop whose rest never came back has nothing to end it, so the NPC's next
  // reply would be added onto it. Ends it as it stands, as if Google had.
  function endCutReply() {
    if (liveReplyRef.current || npcAudioBytesRef.current.length === 0) return;
    connectionRef.current?.callbacks.onTurnComplete?.();
  }

  // One try at continuing the conversation from the last bookmark.
  async function resumeSession(): Promise<ReconnectResult> {
    const connection = connectionRef.current!;
    let tokenName: string | undefined;
    try {
      const res = await fetch(`/api/live-token?voiceName=${encodeURIComponent(connection.config.voiceName)}`, { method: 'POST' });
      if (res.status === 429) return 'rateLimited';
      if (!res.ok) return 'failed';
      tokenName = ((await res.json()) as { name?: string }).name;
    } catch {
      return 'failed';
    }
    if (!tokenName || !aliveRef.current) return 'failed';

    return new Promise<ReconnectResult>(resolve => {
      let ready = false;
      const timer = setTimeout(() => {
        session.close();
        resolve('failed');
      }, 15000);
      const session: LiveSession = new LiveSession(
        tokenName,
        { ...connection.config, resumeHandle: bookmarkRef.current },
        {
          ...connection.callbacks,
          onSetupComplete() {
            clearTimeout(timer);
            if (!aliveRef.current) return session.close();
            ready = true;
            reconnectSessionRef.current = null;
            sessionRef.current = session;
            resolve('ok');
          },
          onClose(closedByApp, reason, code) {
            if (ready) return connection.callbacks.onClose(closedByApp, reason, code);
            clearTimeout(timer);
            if (reason.includes('already connected')) resolve('busy');
            else if (reason.includes('session not found')) resolve('gone');
            else resolve('failed');
          },
          onError() {
            if (ready) handleDrop(); // before that, onClose follows and says why
          },
        },
      );
      reconnectSessionRef.current = session;
    });
  }

  // quiet: after a silence, with no dialog unless it fails or takes too long.
  async function reconnect(quiet = false) {
    if (reconnectingRef.current) return;
    void sharedPlayer.unlock(); // inside the tap, so the NPC can be heard again
    // Without a bookmark Google would start a blank conversation: only Restart is honest.
    if (!bookmarkRef.current) return showDropDialog({ kind: 'restart' });
    if (Date.now() - droppedAtRef.current > BOOKMARK_LIFETIME_MS) return showDropDialog({ kind: 'restart' });
    if (!navigator.onLine) return showDropDialog({ kind: 'resume', note: 'stillOffline' });
    reconnectingRef.current = true;
    let slowTimer: ReturnType<typeof setTimeout> | undefined;
    if (quiet) {
      const slow = () => {
        // Never cut off a recording: wait until it has been sent.
        if (micRef.current) slowTimer = setTimeout(slow, 1000);
        else setDrop({ kind: 'reconnecting' });
      };
      slowTimer = setTimeout(slow, QUIET_LIMIT_MS);
    } else {
      setDrop({ kind: 'reconnecting' });
    }
    const started = Date.now();
    let result = await resumeSession();
    while (result === 'busy' && aliveRef.current && Date.now() - started < BUSY_GIVE_UP_MS) {
      await new Promise(r => setTimeout(r, BUSY_RETRY_MS));
      if (!aliveRef.current) break;
      result = await resumeSession();
    }
    clearTimeout(slowTimer);
    reconnectingRef.current = false;
    if (!aliveRef.current) return;
    if (result === 'ok') return resumed();
    if (result === 'gone' || result === 'busy') return showDropDialog({ kind: 'restart' });
    let note: 'rateLimited' | 'stillOffline' | undefined;
    if (result === 'rateLimited') note = 'rateLimited';
    else if (!navigator.onLine) note = 'stillOffline';
    else if (++reconnectFailuresRef.current >= 2) return showDropDialog({ kind: 'restart' });
    // While the learner is recording, say nothing yet: sending tries again.
    if (quiet && micRef.current) return;
    showDropDialog({ kind: 'resume', note });
  }

  function resumed() {
    droppedAtRef.current = 0;
    reconnectFailuresRef.current = 0;
    setDrop(null);
    // A new line held during the reconnect means the learner already said it again.
    if (lineLostRef.current && !pendingAudioRef.current && !pendingEditRef.current) {
      showSpeechNotice('speechInaudible');
    }
    lineLostRef.current = false;
    if (pendingAudioRef.current || pendingEditRef.current) {
      setSpeakPhase('transcribing');
      if (liveReplyRef.current) {
        // The rest of a cut-off reply is on its way: send after it, as after an interrupt.
        interruptedRef.current = true;
        startHoldTimer();
        // If none of it comes, end the cut-off reply as it stands, which sends the held line.
        restTimerRef.current = setTimeout(() => {
          restTimerRef.current = null;
          connectionRef.current?.callbacks.onTurnComplete?.();
        }, REST_WAIT_MS);
      } else {
        sendHeldLine();
      }
    } else {
      // The rest of a cut-off reply sets this again when it arrives. If it never does, the next
      // silence must not count as a cut-off reply.
      liveReplyRef.current = false;
    }
  }

  // Going offline does not reliably close an open connection, so listen for it too.
  useEffect(() => {
    if (phase !== 'active') return;
    function offline() {
      if (!droppedAtRef.current) handleDrop();
      // Was reconnecting quietly. A Restart dialog stays: Reconnect can't work from there.
      else if (bookmarkRef.current && dropRef.current?.kind !== 'restart') showDropDialog({ kind: 'resume' });
    }
    window.addEventListener('offline', offline);
    return () => window.removeEventListener('offline', offline);
  }, [phase]);

  // --- Phase 1: check mic permission ---
  useEffect(() => {
    if (phase !== 'checking') return;
    async function check() {
      // Main gate: the learner must have agreed to the data terms in this app, whatever the
      // browser already allows. The browser's mic permission is only the second check.
      if (!isTermsAgreed()) {
        setPhase('permission');
        return;
      }
      try {
        const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        setPhase(result.state === 'granted' ? 'connecting' : 'permission');
      } catch {
        setPhase('permission');
      }
    }
    check();
  }, [phase]);

  // --- Phase 2: fetch token + npc-prompt, open LiveSession ---
  useEffect(() => {
    if (phase !== 'connecting') return;
    const attempt = ++connectAttempt.current;
    let cancelled = false;
    let handedOff = false;
    let session: LiveSession | null = null;

    let timer: ReturnType<typeof setTimeout>;
    // Gives the connection 10 seconds. A retry after "too many requests" starts them again.
    function startTimer() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!cancelled) {
          session?.close();
          setRateLimit(null);
          setPhase('failed');
        }
      }, 10000);
    }
    startTimer();

    async function connect() {
      try {
        const npcPick = selectNpc(missionId ?? '');
        // Fetch NPC data first so we can embed the voice in the token (constrained endpoint
        // ignores voice config sent in the WebSocket setup message; it must be in the token).
        const promptRes = await fetch(`/api/npc-prompt?missionId=${encodeURIComponent(missionId ?? '')}`);
        if (!promptRes.ok) throw new Error('fetch failed');
        const promptData: {
          systemInstruction?: string;
          voiceName?: string;
          openingLine?: string;
          npcRoleDe?: string;
          topics?: string[];
          register?: string;
          challenge?: { slot: string; text: string } | null;
          challengeText?: string | null;
          languageReminder?: string;
          cutNote?: string;
        } = await promptRes.json();
        const voiceParam = promptData.voiceName ? `?voiceName=${encodeURIComponent(promptData.voiceName)}` : '';
        const mintToken = () => fetch(`/api/live-token${voiceParam}`, { method: 'POST' });
        let tokenRes = await mintToken();
        if (tokenRes.status === 429 && !cancelled) {
          setRateLimit('retrying');
          startTimer();
          await new Promise(r => setTimeout(r, RATE_RETRY_MS));
          if (cancelled) return;
          startTimer();
          tokenRes = await mintToken();
          if (tokenRes.status === 429 && !cancelled) {
            clearTimeout(timer);
            setRateLimit('manual');
            return;
          }
        }
        if (!cancelled) setRateLimit(null);
        if (!tokenRes.ok) throw new Error('fetch failed');
        const tokenData: { name?: string } = await tokenRes.json();
        if (!tokenData.name || !promptData.systemInstruction) throw new Error('data missing');
        if (cancelled || attempt !== connectAttempt.current) return;

        challengeTextRef.current = promptData.challengeText ?? promptData.challenge?.text ?? 'none';
        pendingNpcTextRef.current = '';
        npcAudioBytesRef.current = [];
        learnerTranscriptRef.current = '';
        learnerFinalizedRef.current = true;
        trackerRef.current = null;
        trackerLearnerRef.current = '';
        interruptedRef.current = false;
        liveReplyRef.current = false;
        mutedRef.current = false;
        pendingAudioRef.current = null;
        pendingEditRef.current = null;
        stopAwaitingEditReply();
        missionStateRef.current = createMissionState();
        languageReminderRef.current = promptData.languageReminder ?? '';
        cutNoteRef.current = promptData.cutNote ?? '';
        cutReplyRef.current = false;
        cutLineRef.current = null;
        languageReminderDueRef.current = false;
        npcSaidGoodbyeRef.current = false;
        transcriptRef.current = '';
        npcRoleEnRef.current = '';
        setCompletedTaskIds(new Set());
        setShowTick(false);
        setNpcSaidGoodbye(false);
        prevCompletedCountRef.current = 0;
        if (tickTimeoutRef.current) clearTimeout(tickTimeoutRef.current);

        const keyPhraseMap = getKeyPhrasesForTasks(missionId ?? '');

        const missionData = missions.find(m => m.id === (missionId ?? ''));
        const pluralLookup = getPluralLookup();
        const customVocabulary = (missionData?.regionalisms ?? [])
          .map(expr =>
            expr
              .replace(/^(der|die|das|ein|eine)\s+/i, '')
              .replace(/\s*\([^)]*\)/g, '')
              .replace(/[!?.,;:]+$/, '')
              .replace(/^[^a-zA-ZäöüÄÖÜß]+/, '')
              .trim()
          )
          // Learners often say the plural ("zwei Schrippen"): add it from the catalogue.
          .flatMap(v => {
            const plural = pluralLookup.get(v);
            return plural && plural !== v ? [v, plural] : [v];
          })
          .filter((v, i, arr) => v.length >= 3 && arr.indexOf(v) === i);

        const config: LiveSessionConfig = {
            systemInstruction: promptData.systemInstruction,
            voiceName: promptData.voiceName ?? 'Puck',
            customVocabulary,
            languageCodes: [speechLanguageCode(settings.learningLanguage)],
        };
        const callbacks: LiveSessionCallbacks = {
            onBookmark(handle) {
              bookmarkRef.current = handle;
            },
            onSetupComplete() {
              if (cancelled || attempt !== connectAttempt.current) return;
              clearTimeout(timer);
              handedOff = true;
              sessionRef.current = session;
              npcRoleEnRef.current = npcPick.role.en ?? '';
              if (promptData.topics && promptData.topics.length > 0) {
                trackerRef.current = createTracker(
                  promptData.topics,
                  promptData.register ?? 'du',
                  promptData.challenge ?? null,
                );
              }
              session?.triggerGreeting(promptData.openingLine ?? '');
              // Use server-picked role (matches the voice selected server-side)
              const npcForDisplay = promptData.npcRoleDe
                ? { ...npcPick, role: { ...npcPick.role, de: promptData.npcRoleDe } }
                : npcPick;
              setNpc(npcForDisplay);
              setPhase('active');
            },
            onTranscript(text) {
              if (cancelled && !handedOff) return;
              if (pendingEditRef.current !== null) return; // reply to a misheard line, being replaced
              pendingNpcTextRef.current += text;
              setPendingNpcText(pendingNpcTextRef.current);
            },
            onAudioChunk(bytes) {
              if (cancelled && !handedOff) return;
              stopRestWait(); // the rest of a cut-off reply is coming
              liveReplyRef.current = true;
              // Drop NPC audio while we're waiting for turnComplete after an interrupt
              if (interruptedRef.current) return;
              // Finalize learner bubble before first NPC audio chunk
              if (!learnerFinalizedRef.current) {
                const lText = learnerTranscriptRef.current.trim();
                learnerTranscriptRef.current = '';
                setLearnerTranscript('');
                learnerFinalizedRef.current = true;
                if (lText) {
                  transcriptRef.current += `L: ${lText}\n`;
                  setBubbles(prev => [
                    ...prev,
                    { id: `l-${Date.now()}`, speaker: 'learner', text: lText },
                  ]);
                  setTaskSheetOpen(false);
                  learnerTurnCountRef.current += 1;
                  setHintText(null);
                  // Fire turn check immediately after learner line — faster than waiting for NPC
                  const checkTranscript = transcriptRef.current;
                  void (async () => {
                    const state = missionStateRef.current;
                    const openTasks = mission!.tasks.filter(t => !state.completedTaskIds.has(t.id));
                    if (openTasks.length === 0) return;
                    const openTasksStr = openTasks
                      .map(t => `${t.id}: ${t.text.en ?? ''}`)
                      .join('\n');
                    const keyPhrasesStr = openTasks
                      .map(t => {
                        const pos = parseInt(t.id.split('-').pop() ?? '0', 10);
                        const phrases = keyPhraseMap.get(pos) ?? [];
                        return phrases.length ? `${t.id}: ${phrases.join(' / ')}` : null;
                      })
                      .filter((s): s is string => s !== null)
                      .join('\n');
                    const result = await checkTurn({
                      learningLanguageName: LEARNING_LANGUAGE_NAME,
                      npcRoleEn: npcRoleEnRef.current,
                      transcript: checkTranscript,
                      openTasks: openTasksStr,
                      keyPhrases: keyPhrasesStr,
                    });
                    if (result) {
                      applyTurnCheck(missionStateRef.current, result);
                      setCompletedTaskIds(new Set(missionStateRef.current.completedTaskIds));
                      // Don't fire goodbye or language reminder here: this check runs on the
                      // learner's line and can judge the barista's *previous* line a second time.
                      // Both are handled in onTurnComplete after the full NPC turn completes.
                    }
                  })();
                }
              }
              npcAudioBytesRef.current.push(bytes);
              if (mutedRef.current) return;
              sharedPlayer.queue(bytes);
              setIsNpcPlaying(true);
            },
            onLearnerTranscript(text) {
              if (cancelled && !handedOff) return;
              stopAwaitingTranscript();
              setSpeakPhase('idle');
              learnerFinalizedRef.current = false;
              learnerTranscriptRef.current += text;
              trackerLearnerRef.current += text;
              setLearnerTranscript(learnerTranscriptRef.current);
            },
            onTurnComplete() {
              if (cancelled && !handedOff) return;
              stopRestWait();
              // The end of a reply that a held line stopped waiting for says nothing about that line.
              const late = lateReplyRef.current;
              lateReplyRef.current = false;
              // The NPC finished answering a corrected line: Speak comes back.
              if (!late && awaitingEditReplyRef.current) {
                stopAwaitingEditReply();
                setSpeakPhase('idle');
              }
              // Gemini finished a turn without ever sending the learner's words: unclear audio.
              if (!late && awaitingTranscriptRef.current) {
                stopAwaitingTranscript();
                setSpeakPhase('idle');
                showSpeechNotice('speechInaudible');
              }
              liveReplyRef.current = false;
              mutedRef.current = false;
              // A reply interrupted by an edit answered the misheard line: throw it away, so the
              // NPC's answer to the edited line replaces it (one bubble per side).
              const replyReplacedByEdit = interruptedRef.current && pendingEditRef.current !== null;
              const finalText = replyReplacedByEdit ? '' : pendingNpcTextRef.current;
              if (cutReplyRef.current) {
                cutReplyRef.current = false;
                cutLineRef.current = finalText.trim() || null; // nothing when an edit replaced it
              }
              const audioBytes = [...npcAudioBytesRef.current]; // snapshot for this bubble
              pendingNpcTextRef.current = '';
              npcAudioBytesRef.current = []; // reset accumulator for next turn
              setPendingNpcText('');
              // Update topic tracker: skip the opening turn (no learner text yet)
              const learnerText = trackerLearnerRef.current;
              trackerLearnerRef.current = '';
              if (trackerRef.current && learnerText) {
                trackerRef.current.onLearner(learnerText);
                trackerRef.current.onNpc(finalText.trim());
              }
              if (finalText.trim()) {
                const npcText = finalText.trim();
                transcriptRef.current += `N: ${npcText}\n`;
                setBubbles(prev => [
                  ...prev,
                  { id: `n-${Date.now()}`, speaker: 'npc', text: npcText, audioBytes },
                ]);
                // Check for goodbye and language after every NPC line (transcript now includes it)
                if (!npcSaidGoodbyeRef.current) {
                  const checkTranscript = transcriptRef.current;
                  const state = missionStateRef.current;
                  const openTasks = mission!.tasks.filter(t => !state.completedTaskIds.has(t.id));
                  const openTasksStr = openTasks.map(t => `${t.id}: ${t.text.en ?? ''}`).join('\n');
                  const keyPhrasesStr = openTasks.map(t => {
                    const pos = parseInt(t.id.split('-').pop() ?? '0', 10);
                    const phrases = keyPhraseMap.get(pos) ?? [];
                    return phrases.length ? `${t.id}: ${phrases.join(' / ')}` : null;
                  }).filter((s): s is string => s !== null).join('\n');
                  void (async () => {
                    const result = await checkTurn({
                      learningLanguageName: LEARNING_LANGUAGE_NAME,
                      npcRoleEn: npcRoleEnRef.current,
                      transcript: checkTranscript,
                      openTasks: openTasksStr || 'none',
                      keyPhrases: keyPhrasesStr || 'none',
                    });
                    if (result) {
                      applyTurnCheck(missionStateRef.current, result);
                      setCompletedTaskIds(new Set(missionStateRef.current.completedTaskIds));
                      if (result.npcSaidGoodbye) {
                        npcSaidGoodbyeRef.current = true;
                        setNpcSaidGoodbye(true);
                      }

                      // Never send the reminder on its own: Gemini answers it out loud or breaks
                      // off mid-sentence. It goes out with the learner's next recording instead.
                      languageReminderDueRef.current = !result.npcLanguageOk;
                    }
                  })();
                }
              }
              setIsNpcPlaying(false);
              setPlayingBubbleId(null);
              // Send a line that was held during an interrupt, or saved while the NPC was replying.
              if (interruptedRef.current) sendHeldLine();
            },
            onClose(closedByApp) {
              // The app closes a connection itself before replacing it, and that close event can
              // arrive long after the next one is up. It must not touch what is waiting there.
              if (!closedByApp && handedOff) handleDrop();
            },
            onError() {
              if (handedOff) {
                handleDrop(); // mid-conversation: the dialog, not the "Connection failed" screen
              } else if (!cancelled && attempt === connectAttempt.current) {
                clearTimeout(timer);
                setPhase('failed');
              }
            },
        };
        connectionRef.current = { config, callbacks };
        session = new LiveSession(tokenData.name, config, callbacks);
      } catch {
        if (!cancelled && attempt === connectAttempt.current) {
          clearTimeout(timer);
          setPhase('failed');
        }
      }
    }
    connect();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (!handedOff) {
        session?.close();
        sessionRef.current = null;
      }
    };
  }, [phase, missionId, connectTry]);

  // Auto-scroll to latest bubble whenever content changes (including hint)
  useEffect(() => {
    scrollViewRef.current?.scrollToEnd({ animated: true });
  }, [bubbles, learnerTranscript, pendingNpcText, hintText]);

  // Tick animation: flash green tick for 1.5s when a new task completes
  useEffect(() => {
    const count = completedTaskIds.size;
    if (count > prevCompletedCountRef.current) {
      prevCompletedCountRef.current = count;
      setShowTick(true);
      if (tickTimeoutRef.current) clearTimeout(tickTimeoutRef.current);
      tickTimeoutRef.current = setTimeout(() => setShowTick(false), 1500);
    }
  }, [completedTaskIds]);

  // Cleanup on unmount
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      reconnectSessionRef.current?.close();
      if (heldTimerRef.current) clearTimeout(heldTimerRef.current);
      if (restTimerRef.current) clearTimeout(restTimerRef.current);
      sharedPlayer.clear();
      sessionRef.current?.close();
      micRef.current?.stop();
      if (replayTimeoutRef.current) clearTimeout(replayTimeoutRef.current);
      if (tickTimeoutRef.current) clearTimeout(tickTimeoutRef.current);
      if (transcriptTimerRef.current) clearTimeout(transcriptTimerRef.current);
      if (editReplyTimerRef.current) clearTimeout(editReplyTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const stopNpcAudio = useCallback(() => {
    sharedPlayer.clear();
    if (replayTimeoutRef.current) {
      clearTimeout(replayTimeoutRef.current);
      replayTimeoutRef.current = null;
    }
    setIsNpcPlaying(false);
    setPlayingBubbleId(null);
  }, []);

  const handleSpeak = useCallback(() => {
    void sharedPlayer.unlock(); // unlock AudioContext on first user gesture
    if (speakPhase === 'idle') {
      if (micRef.current) return; // microphone still starting: ignore extra taps
      setSpeechNotice(null);
      setEditingBubbleId(null); // speaking again cancels an open edit
      endCutReply();
      // Block incoming audio only while a live reply is arriving. A replay has no turnComplete,
      // so treating it as an interrupt would hold every later recording forever.
      if (liveReplyRef.current) interruptedRef.current = true;
      if (isNpcPlaying) stopNpcAudio();
      learnerTranscriptRef.current = '';
      learnerFinalizedRef.current = true;
      setLearnerTranscript('');
      const mic = new MicRecorder();
      micRef.current = mic;
      mic.start().then(() => setSpeakPhase('recording')).catch(() => {
        if (micRef.current === mic) micRef.current = null;
      });
      // Disconnected after a silence: reconnect while the learner speaks.
      if (!sessionRef.current?.isOpen) {
        handleDrop();
        void reconnect(true);
      }
    } else {
      const rawBytes = micRef.current?.stop() ?? new Uint8Array(0);
      micRef.current = null;
      if (rawBytes.length > 0) {
        // Silent or too short: don't send it, say why, and let the learner try again.
        const verdict = checkSpeech(new Int16Array(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength / 2));
        if (verdict !== 'ok') {
          setSpeakPhase('idle');
          showSpeechNotice(verdict === 'silent' ? 'speechSilent' : 'speechTooShort');
          return;
        }
        setSpeakPhase('transcribing');
        const trimmed = trimSilence(new Int16Array(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength / 2));
        const bytes = trimmed.length > 0 ? new Uint8Array(trimmed.buffer) : rawBytes;
        if (!sessionRef.current?.isOpen) {
          // Disconnected: hold the recording; it goes out once the connection is back.
          handleDrop();
          pendingAudioRef.current = { bytes };
          setSpeakPhase('transcribing'); // again: handleDrop stops the spinner of a lost line
          void reconnect(true);
        } else if (interruptedRef.current) {
          // NPC turn not finished yet — hold bytes until turnComplete.
          // Don't call note() here: the tracker hasn't processed the NPC's interrupted turn yet.
          // note() is called in onTurnComplete after the tracker is up to date.
          pendingAudioRef.current = { bytes };
          startHoldTimer();
        } else {
          sessionRef.current.sendAudio(bytes, nextNote());
          startAwaitingTranscript();
        }
      } else {
        setSpeakPhase('idle');
      }
    }
  }, [speakPhase, isNpcPlaying, stopNpcAudio]);

  // Pause button. On a live reply the rest keeps arriving silently, so ▶ replays the whole line.
  const pauseNpcAudio = useCallback(() => {
    if (liveReplyRef.current && playingBubbleId === null) mutedRef.current = true;
    stopNpcAudio();
  }, [playingBubbleId, stopNpcAudio]);

  const replayBubble = useCallback(async (bubbleId: string, audioBytes: Uint8Array[]) => {
    if (isNpcPlaying || audioBytes.length === 0) return;
    setIsNpcPlaying(true);
    setPlayingBubbleId(bubbleId);
    try {
      await sharedPlayer.unlock();
    } catch {
      // AudioContext failed to resume — reset UI and bail.
      setIsNpcPlaying(false);
      setPlayingBubbleId(null);
      return;
    }
    // Reset scheduling clock so replay audio starts from now, not from wherever
    // live NPC audio left nextStartTime (which could be seconds in the future).
    sharedPlayer.resetTime();
    const totalBytes = audioBytes.reduce((n, c) => n + c.length, 0);
    const durationMs = Math.max(500, (totalBytes / 2 / 24000) * 1000);
    for (const chunk of audioBytes) {
      sharedPlayer.queue(chunk); // empty chunks are silently skipped inside queue()
    }
    replayTimeoutRef.current = setTimeout(() => {
      setIsNpcPlaying(false);
      setPlayingBubbleId(null);
    }, durationMs);
  }, [isNpcPlaying]);

  const handleClose = useCallback(() => {
    sessionRef.current?.close();
    router.back();
  }, []);

  if (!mission || !location) {
    return (
      <View style={[s.flex, s.center]}>
        <Text>Mission not found</Text>
      </View>
    );
  }

  if (phase === 'checking') return <View style={s.flex} />;

  if (phase === 'permission') {
    return (
      <MicPermissionScreen
        onGranted={() => setPhase('connecting')}
        onDecline={() => router.back()}
      />
    );
  }

  if (phase === 'connecting') {
    return (
      <View style={s.flex}>
        <AppBar titleDe={location.name.de ?? ''} titleEn={location.name.en ?? ''} onClose={handleClose} />
        <View style={s.divider} />
        <View style={[s.flex, s.center]}>
          <Text style={s.missionDe}>{mission.title.de}</Text>
          <Text style={s.missionEn}>{mission.title.en}</Text>
          {!rateLimit && <ActivityIndicator size="large" style={{ marginTop: 32 }} />}
        </View>
        {rateLimit && (
          <View style={s.rateBanner} testID="rate-limit-banner">
            {rateLimit === 'retrying' && <ActivityIndicator size="small" color="#fff" />}
            <Text style={s.rateBannerText}>{uiText(rateLimit === 'retrying' ? 'rateRetrying' : 'rateLimited', settings)}</Text>
            {rateLimit === 'manual' && (
              <TouchableOpacity
                style={s.rateRetryBtn}
                accessibilityRole="button"
                onPress={() => { setRateLimit(null); setConnectTry(n => n + 1); }}
              >
                <Text style={s.rateRetryText}>{uiText('tryAgain', settings)}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    );
  }

  if (phase === 'failed') {
    return (
      <View style={s.flex}>
        <AppBar titleDe={location.name.de ?? ''} titleEn={location.name.en ?? ''} onClose={handleClose} />
        <View style={s.divider} />
        <View style={[s.flex, s.center]}>
          <AlertTriangle size={40} color="#1A1A1A" style={s.warningIcon} />
          <Text style={s.failedLabel}>Connection failed</Text>
          <View style={s.ctaRow}>
            <Button
              onPress={() => {
                setBubbles([]);
                setPendingNpcText('');
                setLearnerTranscript('');
                setIsNpcPlaying(false);
                setPlayingBubbleId(null);
                micRef.current?.stop();
                micRef.current = null;
                stopAwaitingTranscript();
                setSpeechNotice(null);
                setSpeakPhase('idle');
                setPhase('connecting');
              }}
            >
              Try again
            </Button>
          </View>
        </View>
      </View>
    );
  }

  // --- Hint (3.4) ---
  async function handleHint() {
    if (hintLoading || !mission || !location) return;
    setHintLoading(true);
    const askedAtTurn = learnerTurnCountRef.current;
    const state = missionStateRef.current;
    const openTasks = mission.tasks.filter(t => !state.completedTaskIds.has(t.id));
    const openTasksStr = openTasks.map(t => `${t.id}: ${t.text.en ?? ''}`).join('\n');
    const addressForm = location.register === 'du' ? 'the informal "du"' : 'the formal "Sie"';
    const text = await fetchHint({
      learningLanguageName: LEARNING_LANGUAGE_NAME,
      npcRoleEn: npcRoleEnRef.current,
      locationEn: location.name.en ?? '',
      city: CITY_NAME,
      addressForm,
      transcript: transcriptRef.current,
      openTasks: openTasksStr,
      vocab: getVocabString(missionId),
    });
    setHintLoading(false);
    // The learner spoke while the hint was loading: it answers an old line, so drop it.
    if (learnerTurnCountRef.current !== askedAtTurn) return;
    if (text) {
      setHintText(text);
      setTaskSheetOpen(false);
    }
  }

  // --- Translation toggle (3.5) ---
  async function handleTranslationToggle(bubbleId: string, npcLine: string) {
    if (translationVisible.has(bubbleId)) {
      setTranslationVisible(prev => { const s = new Set(prev); s.delete(bubbleId); return s; });
      return;
    }
    setTranslationVisible(prev => new Set(prev).add(bubbleId));
    if (translationCache[bubbleId]) return; // already fetched
    if (!mission || !location) return;
    setTranslationFailed(prev => { const s = new Set(prev); s.delete(bubbleId); return s; });
    setTranslationLoading(prev => new Set(prev).add(bubbleId));
    const text = await fetchTranslation({
      translationLanguageName: TRANSLATION_LANGUAGE_NAME,
      npcRoleEn: npcRoleEnRef.current,
      locationEn: location.name.en ?? '',
      city: CITY_NAME,
      npcLine,
      regionalisms: mission.regionalisms.join(', '),
    });
    setTranslationLoading(prev => { const s = new Set(prev); s.delete(bubbleId); return s; });
    if (text) {
      setTranslationCache(prev => ({ ...prev, [bubbleId]: text }));
    } else {
      // Failed: switch the globe off and show ↻ in its place; tapping ↻ tries again.
      setTranslationVisible(prev => { const s = new Set(prev); s.delete(bubbleId); return s; });
      setTranslationFailed(prev => new Set(prev).add(bubbleId));
    }
  }

  // phase === 'active'
  const lastLearnerBubbleId = [...bubbles].reverse().find(b => b.speaker === 'learner')?.id ?? null;

  const allBubbles: Bubble[] = [
    ...bubbles,
    ...(learnerTranscript
      ? [{ id: 'learner-pending', speaker: 'learner' as const, text: learnerTranscript }]
      : []),
    ...(pendingNpcText
      ? [{ id: 'npc-pending', speaker: 'npc' as const, text: pendingNpcText }]
      : []),
  ];


  return (
    <View style={s.flex}>
      <AppBar
        titleDe={`${location.name.de ?? ''}: ${mission.title.de}`}
        titleEn={`${location.name.en ?? ''}: ${mission.title.en}`}
        showFinish={completedTaskIds.size > 0}
        finishEmphasis={npcSaidGoodbye}
        onClose={handleClose}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onFinish={() => {
          // Stop NPC audio and terminate the session before navigating.
          stopNpcAudio();
          sessionRef.current?.close();
          sessionRef.current = null;
          micRef.current?.stop();
          const addressForm = location.register === 'du' ? 'the informal "du"' : 'the formal "Sie"';
          setDebriefStore({
            params: {
              learningLanguageName: LEARNING_LANGUAGE_NAME,
              translationLanguageName: TRANSLATION_LANGUAGE_NAME,
              locationEn: location.name.en ?? 'location',
              city: CITY_NAME,
              npcRoleEn: npcRoleEnRef.current,
              addressForm,
              missionTitle: mission.title.en ?? '',
              transcript: transcriptRef.current,
              vocab: getVocabString(missionId),
              challengeOrNone: challengeTextRef.current,
            },
            completedTaskCount: completedTaskIds.size,
            totalTaskCount: mission.tasks.length,
            locationId: mission.locationId,
            locationDe: location.name.de ?? '',
            locationEn: location.name.en ?? '',
            missionTitleDe: mission.title.de ?? '',
            missionTitleEn: mission.title.en ?? '',
          });
          router.back();
          router.replace(`/debrief/${missionId}` as any);
        }}
      />
      <View style={s.divider} />

      {npc && (
        <View style={s.npcBanner}>
          <Text style={s.npcRoleDe}>{npc.role.de}</Text>
          <Text style={s.npcRoleEn}>{npc.role.en}</Text>
        </View>
      )}

      <View style={s.contentArea}>
        <ScrollView ref={scrollViewRef} style={s.flex} contentContainerStyle={s.bubbleList}>
          {allBubbles.map(b => {
            const isNpc = b.speaker === 'npc';
            if (isNpc) {
              // This bubble is currently playing if it matches playingBubbleId (replay),
              // or if isNpcPlaying and no replay is tracked (live Gemini audio on pending bubble)
              const isThisPlaying =
                isNpcPlaying &&
                (b.id === playingBubbleId || (playingBubbleId === null && b.id === 'npc-pending'));
              const hasAudio = !!(b.audioBytes && b.audioBytes.length > 0);
              const isPending = b.id === 'npc-pending';
              const translationText = translationCache[b.id];
              const translationShown = translationVisible.has(b.id);
              const translationFetching = translationLoading.has(b.id);
              return (
                <View key={b.id} style={s.npcBubbleWrap}>
                  <View style={s.npcBubble}>
                    <Text style={s.bubbleText}>{b.text}</Text>
                  </View>
                  {translationShown && translationText && (
                    <Text style={s.translationText}>{translationText}</Text>
                  )}
                  <View style={s.npcIconRow}>
                    <TouchableOpacity
                      onPress={
                        isThisPlaying
                          ? pauseNpcAudio
                          : hasAudio
                          ? () => replayBubble(b.id, b.audioBytes!)
                          : undefined
                      }
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      style={s.speakerBtn}
                      testID={`npc-replay-${b.id}`}
                      accessibilityLabel={isThisPlaying ? 'Pause' : 'Play'}
                    >
                      {isThisPlaying ? <Pause size={16} color="#555" /> : <Volume2 size={16} color="#555" />}
                    </TouchableOpacity>
                    {!isPending && (
                      translationFetching
                        ? <ActivityIndicator size="small" color="#bbb" style={s.globeSpinner} />
                        : translationFailed.has(b.id)
                        ? <TouchableOpacity
                            onPress={() => void handleTranslationToggle(b.id, b.text)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            testID={`retry-btn-${b.id}`}
                            accessibilityLabel={uiText('translationRetry', settings)}
                          >
                            <RotateCcw size={16} color="#555" />
                          </TouchableOpacity>
                        : <TouchableOpacity
                            onPress={() => void handleTranslationToggle(b.id, b.text)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            testID={`globe-btn-${b.id}`}
                          >
                            <Languages size={14} color={translationShown ? '#1A1A1A' : '#555'} />
                          </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            }
            const isPendingLearner = b.id === 'learner-pending';
            const isEditing = editingBubbleId === b.id;

            function saveEdit() {
              if (!editingBubbleId) return;
              const newText = editText.trim();
              if (!newText) { setEditingBubbleId(null); return; }
              const oldText = b.text;
              if (newText !== oldText) {
                const oldLine = `L: ${oldText}\n`;
                const newLine = `L: ${newText}\n`;
                // Only the latest learner line can be edited, so find the last copy of it (the
                // learner may have said the same thing earlier), drop everything after it, and
                // put the edited line in its place.
                const cutAt = transcriptRef.current.lastIndexOf(oldLine);
                if (cutAt !== -1) transcriptRef.current = transcriptRef.current.slice(0, cutAt) + newLine;
                // Remove all bubbles after the edited one — the NPC will reply fresh.
                setBubbles(prev => {
                  const idx = prev.findIndex(x => x.id === editingBubbleId);
                  const updated = prev.map(x => x.id === editingBubbleId ? { ...x, text: newText } : x);
                  return idx === -1 ? updated : updated.slice(0, idx + 1);
                });
                // The NPC answers the corrected line as the learner's next turn (spec convo-11).
                learnerTurnCountRef.current += 1;
                setHintText(null);
                runEditTurnCheck(transcriptRef.current);
                // The NPC's replies after the edited line are gone, a cut-off one too: no note about it.
                cutReplyRef.current = false;
                cutLineRef.current = null;
                if (liveReplyRef.current) {
                  // NPC still replying: stop its voice and send once its turn ends, as Speak does.
                  // Its reply was to the misheard line, so it is thrown away when it ends.
                  interruptedRef.current = true;
                  pendingNpcTextRef.current = '';
                  setPendingNpcText('');
                  stopNpcAudio();
                  pendingEditRef.current = newText;
                  startHoldTimer();
                  setSpeakPhase('transcribing');
                } else {
                  if (isNpcPlaying) stopNpcAudio();
                  // A reply cut off by a drop was to the misheard line too: throw it away.
                  pendingNpcTextRef.current = '';
                  npcAudioBytesRef.current = [];
                  setPendingNpcText('');
                  sendEditedLine(newText);
                }
              }
              setEditingBubbleId(null);
            }

            return (
              <View key={b.id} style={s.learnerBubbleRow}>
                {isEditing ? (
                  <View style={s.editBubble}>
                    <TextInput
                      style={s.editInput}
                      value={editText}
                      onChangeText={setEditText}
                      autoFocus
                      multiline
                    />
                    <View style={s.editActions}>
                      <TouchableOpacity onPress={saveEdit} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel="Save edit">
                        <Check size={16} color="#fff" strokeWidth={3} />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => setEditingBubbleId(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel="Cancel edit">
                        <X size={16} color="#aaa" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <View style={s.learnerBubble}>
                    <Text style={[s.bubbleText, s.learnerBubbleText]}>{b.text}</Text>
                  </View>
                )}
                {!isPendingLearner && !isEditing && speakPhase === 'idle' && b.id === lastLearnerBubbleId && (
                  <TouchableOpacity
                    onPress={() => { setEditingBubbleId(b.id); setEditText(b.text); }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Edit line"
                    style={s.editPencil}
                  >
                    <Pencil size={13} color="#555" />
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
          {hintText !== null && (
            <View style={s.hintBubbleWrap} testID="hint-bubble">
              <View style={s.hintSuggestionLabelRow}>
                <Lightbulb size={11} color="#888" />
                <Text style={s.hintSuggestionLabel}>{uiText('hintLabel', settings)}</Text>
              </View>
              <View style={s.hintBubble}>
                <Text style={s.hintBubbleText}>{hintText}</Text>
              </View>
            </View>
          )}
        </ScrollView>
        <TasksSheet
          open={taskSheetOpen}
          onOpenChange={setTaskSheetOpen}
          tasks={mission.tasks}
          completedTaskIds={completedTaskIds}
          vocab={mission.vocab}
        />
      </View>

      {speechNotice && (
        <View style={s.speechNotice} testID="speech-notice">
          <Text style={s.speechNoticeText}>{uiText(speechNotice, settings)}</Text>
        </View>
      )}
      <View style={s.footer}>
        <View style={s.footerRow}>
          <TouchableOpacity style={s.missionBtn} onPress={() => setTaskSheetOpen(o => !o)}>
            {(() => {
              const allDone = mission.tasks.length > 0 && completedTaskIds.size >= mission.tasks.length;
              const green = allDone || showTick;
              const filled = taskSheetOpen || green;
              return (
                <View style={[s.missionBadge, taskSheetOpen && !green && s.missionBadgeActive, green && s.missionBadgeTick]}>
                  {green
                    ? <Check size={14} color={filled ? '#fff' : '#1A1A1A'} strokeWidth={3} />
                    : <Text style={[s.missionBadgeSymbol, filled && s.missionBadgeSymbolFilled]}>
                        {String(mission.tasks.length - completedTaskIds.size)}
                      </Text>
                  }
                </View>
              );
            })()}
            <Text style={s.missionLabel}>Mission</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={s.hintBtn}
            onPress={() => void handleHint()}
            disabled={hintLoading}
            testID="hint-btn"
          >
            <View style={s.hintBadge}>
              {hintLoading
                ? <ActivityIndicator size="small" color="#555" />
                : <Lightbulb size={16} color="#555" />
              }
            </View>
            <Text style={s.hintLabel}>Hint</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={s.speakBtn}
            onPress={speakPhase !== 'transcribing' ? handleSpeak : undefined}
            disabled={speakPhase === 'transcribing'}
          >
            {speakPhase === 'transcribing'
              ? <ActivityIndicator size="small" color="#fff" />
              : <View style={s.speakBtnInner}>
                  {speakPhase === 'recording'
                    ? <Square size={14} color="#fff" fill="#fff" />
                    : <Mic size={14} color="#fff" />
                  }
                  <Text style={s.speakBtnText}>{speakPhase === 'recording' ? 'Stop' : 'Speak'}</Text>
                </View>
            }
          </TouchableOpacity>
        </View>
      </View>

      {drop && (
        <ConnectionDialog
          title={uiText(drop.kind === 'restart' ? 'restartTitle' : 'lostTitle', settings)}
          body={uiText(drop.kind === 'restart' ? 'restartBody' : 'lostBody', settings)}
          primaryLabel={uiText(drop.kind === 'restart' ? 'restart' : drop.kind === 'resume' ? 'reconnect' : 'reconnecting', settings)}
          cancelLabel={uiText('cancelAndLeave', settings)}
          note={drop.kind === 'resume' && drop.note ? uiText(drop.note, settings) : undefined}
          busy={drop.kind === 'reconnecting'}
          onPrimary={drop.kind === 'restart' ? onRestart : () => void reconnect()}
          onCancel={handleClose}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#fff' },
  center: { alignItems: 'center', justifyContent: 'center' },
  appBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, height: 64, gap: 12,
    zIndex: 10, backgroundColor: '#fff',
  },
  appBarTitles: { flex: 1 },
  appBarDe: { fontSize: 16, fontWeight: '600' },
  appBarEn: { fontSize: 12, color: '#666' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#ccc' },
  missionDe: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  missionEn: { fontSize: 15, color: '#666', marginTop: 4, textAlign: 'center' },
  warningIcon: { marginBottom: 16 },
  failedLabel: { fontSize: 18, fontWeight: '600', marginBottom: 24 },
  ctaRow: { width: 200 },
  npcBanner: {
    paddingHorizontal: 16, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ccc',
  },
  npcRoleDe: { fontSize: 14, fontWeight: '600' },
  npcRoleEn: { fontSize: 12, color: '#666' },
  bubbleList: { padding: 16, gap: 12 },
  npcBubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, maxWidth: '85%' },
  npcBubbleWrap: { maxWidth: '85%', alignSelf: 'flex-start' },
  npcBubble: {
    backgroundColor: '#F0F0F0', borderRadius: 16,
    paddingHorizontal: 14, paddingVertical: 10,
  },
  npcIconRow: { flexDirection: 'row', gap: 12, marginTop: 4, paddingHorizontal: 2 },
  translationText: { fontSize: 13, color: '#555', marginTop: 4, paddingHorizontal: 2 },
  globeSpinner: { width: 20, height: 20 },
  rateBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginBottom: 32, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#C62828' },
  rateBannerText: { flex: 1, fontSize: 14, color: '#fff' },
  rateRetryBtn: { backgroundColor: '#fff', borderRadius: 16, paddingVertical: 8, paddingHorizontal: 14 },
  rateRetryText: { fontSize: 14, fontWeight: '600', color: '#C62828' },
  speechNotice: { marginHorizontal: 16, marginBottom: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#F0F0F0' },
  speechNoticeText: { fontSize: 14, color: '#1A1A1A', textAlign: 'center' },
  hintBubbleWrap: { alignSelf: 'flex-end', maxWidth: '85%' },
  hintSuggestionLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  hintSuggestionLabel: { fontSize: 11, color: '#888' },
  hintBubble: {
    borderWidth: 1.5, borderColor: '#ccc', borderStyle: 'dashed', borderRadius: 16,
    paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#fafafa',
  },
  hintBubbleText: { fontSize: 15, color: '#555' },
  hintBtn: { alignItems: 'center', width: 56 },
  hintBadge: {
    width: 32, height: 32, borderRadius: 16,
    borderWidth: 1.5, borderColor: '#1A1A1A',
    alignItems: 'center', justifyContent: 'center',
  },
  hintBadgeActive: { backgroundColor: '#1A1A1A' },
  hintLabel: { fontSize: 10, color: '#555', marginTop: 3 },
  learnerBubbleRow: { alignSelf: 'flex-end', maxWidth: '85%', alignItems: 'flex-end' },
  learnerBubble: {
    backgroundColor: '#1A1A1A', borderRadius: 16,
    paddingHorizontal: 14, paddingVertical: 10,
  },
  editBubble: {
    backgroundColor: '#1A1A1A', borderRadius: 16,
    paddingHorizontal: 14, paddingVertical: 10,
    minWidth: 120,
  },
  editInput: { color: '#fff', fontSize: 15, padding: 0, minWidth: 120 },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 8 },
  editPencil: { marginTop: 4 },
  bubbleText: { fontSize: 15 },
  learnerBubbleText: { color: '#fff' },
  speakerBtn: { paddingBottom: 2 },
  footer: {
    paddingHorizontal: 16, paddingBottom: 32, paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#ccc',
    backgroundColor: '#fff',
    zIndex: 10,
  },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footerSideBtn: { flex: 1 },
  speakBtn: {
    flex: 1, backgroundColor: '#1A1A1A', borderRadius: 24,
    paddingVertical: 14, alignItems: 'center',
  },
  speakBtnInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  speakBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  missionBtn: { alignItems: 'center', width: 56 },
  missionBadge: {
    width: 32, height: 32, borderRadius: 16,
    borderWidth: 1.5, borderColor: '#1A1A1A',
    alignItems: 'center', justifyContent: 'center',
  },
  missionBadgeActive: { backgroundColor: '#1A1A1A' },
  missionBadgeTick: { backgroundColor: '#2e7d32', borderColor: '#2e7d32' },
  missionBadgeSymbol: { fontSize: 14, fontWeight: '700', color: '#1A1A1A' },
  missionBadgeSymbolFilled: { color: '#fff' },
  missionLabel: { fontSize: 10, color: '#555', marginTop: 3 },
  contentArea: { flex: 1, position: 'relative', overflow: 'hidden' },
  finishBtn: { fontSize: 15, fontWeight: '600', color: '#555' },
  finishBtnEmphasis: { color: '#C62828' },
});
