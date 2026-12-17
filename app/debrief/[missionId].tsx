import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Text } from 'tamagui';
import { fetchDebrief, logRating } from '../../src/gemini/client';
import type { DebriefResult, DebriefTip } from '../../src/data/types';
import { getDebriefStore, clearDebriefStore, type DebriefStore } from '../../src/state/debriefData';
import { APP_NAME } from '../../constants/app';
import missionsData from '../../src/data/missions.json';
import { addVocabPlurals, getLocations } from '../../src/data/load';
import { defaultSettings, getText } from '../../src/state/settings';
import SpeakerButton, { DEFAULT_TTS_VOICE } from '../../src/components/SpeakerButton';
import SpeechNotice from '../../src/components/SpeechNotice';

function pickNextMission(currentMissionId: string, locationId: string): string {
  const siblings = (missionsData as Array<{ id: string; locationId: string }>)
    .filter(m => m.locationId === locationId && m.id !== currentMissionId);
  if (siblings.length === 0) return currentMissionId;
  return siblings[Math.floor(Math.random() * siblings.length)].id;
}

type Phase = 'loading' | 'done' | 'error';

type AccordionItem =
  | { kind: 'tip'; tip: DebriefTip; index: number }
  | { kind: 'compliment'; youSaid: string; why: string };

function buildAccordions(result: DebriefResult): AccordionItem[] {
  if (result.tips.length >= 2) {
    return [
      { kind: 'tip', tip: result.tips[0], index: 0 },
      { kind: 'tip', tip: result.tips[1], index: 1 },
    ];
  }
  if (result.tips.length === 1) {
    return [
      { kind: 'compliment', youSaid: result.compliment.youSaid, why: result.compliment.why },
      { kind: 'tip', tip: result.tips[0], index: 0 },
    ];
  }
  return [
    { kind: 'compliment', youSaid: result.compliment.youSaid, why: result.compliment.why },
  ];
}

function missionHeading(completed: number, total: number): string {
  if (completed >= total) return 'Mission accomplished!';
  if (completed === 1) return 'Good start!';
  return 'Nice work!';
}

// Per spec: replace em dashes with comma in generated English.
function cleanText(text: string): string {
  return text.replace(/\s*—\s*/g, ', ');
}

const WORDS_SHEET_HEIGHT = 360;

function WordsSheet({
  open,
  onClose,
  words,
}: {
  open: boolean;
  onClose: () => void;
  words: Array<{ learning: string; translation: string }>;
}) {
  const translateY = useRef(new Animated.Value(WORDS_SHEET_HEIGHT)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const sheetOpacity = useRef(new Animated.Value(0)).current;
  const [ttsError, setTtsError] = useState<string | null>(null);
  const ttsErrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function handleTtsError(msg: string) {
    setTtsError(msg);
    if (ttsErrorTimer.current) clearTimeout(ttsErrorTimer.current);
    ttsErrorTimer.current = setTimeout(() => setTtsError(null), 3000);
  }

  useEffect(() => {
    Animated.parallel([
      Animated.timing(translateY, { toValue: open ? 0 : WORDS_SHEET_HEIGHT, duration: 280, useNativeDriver: true }),
      Animated.timing(overlayOpacity, { toValue: open ? 0.5 : 0, duration: 280, useNativeDriver: true }),
      Animated.timing(sheetOpacity, { toValue: open ? 1 : 0, duration: 280, useNativeDriver: true }),
    ]).start();
  }, [open]);

  return (
    <>
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[StyleSheet.absoluteFill, ws.overlay, { opacity: overlayOpacity }]}
        testID={open ? 'words-sheet-overlay' : undefined}
      >
        <TouchableOpacity style={ws.overlayTouch} onPress={onClose} />
      </Animated.View>
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[ws.sheet, { transform: [{ translateY }], opacity: sheetOpacity }]}
        testID="words-sheet"
      >
        <View style={ws.handleBar}><View style={ws.handle} /></View>
        <Text style={ws.sheetTitle}>Words and phrases practised</Text>
        <ScrollView contentContainerStyle={ws.list}>
          {words.map((w, i) => (
            <View key={i} style={[ws.row, i < words.length - 1 && ws.rowBorder]}>
              <View style={ws.textBlock}>
                <Text style={ws.de}>{w.learning}</Text>
                <Text style={ws.en}>{w.translation}</Text>
              </View>
              <SpeakerButton text={w.learning} voice={DEFAULT_TTS_VOICE} onError={handleTtsError} />
            </View>
          ))}
        </ScrollView>
        {ttsError && <SpeechNotice message={ttsError} />}
      </Animated.View>
    </>
  );
}

function AccordionPanel({
  title,
  isOpen,
  onToggle,
  children,
  testID,
}: {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  testID?: string;
}) {
  return (
    <View style={s.accordion} testID={testID}>
      <TouchableOpacity style={s.accordionHeader} onPress={onToggle} accessibilityRole="button">
        <Text style={s.accordionTitle}>{title}</Text>
        <Text style={s.chevron}>{isOpen ? '▲' : '▼'}</Text>
      </TouchableOpacity>
      {isOpen && <View style={s.accordionBody}>{children}</View>}
    </View>
  );
}

export default function DebriefScreen() {
  const { missionId } = useLocalSearchParams<{ missionId: string }>();
  const [phase, setPhase] = useState<Phase>('loading');
  const [result, setResult] = useState<DebriefResult | null>(null);
  const [store, setStore] = useState<DebriefStore | null>(null);
  const [openIndex, setOpenIndex] = useState(0);
  const [wordsSheetOpen, setWordsSheetOpen] = useState(false);
  const [wordsSheetMounted, setWordsSheetMounted] = useState(false);
  const [rating, setRating] = useState<'up' | 'down' | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const calledRef = useRef(false);
  const ttsErrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function handleTtsError(msg: string) {
    setTtsError(msg);
    if (ttsErrorTimer.current) clearTimeout(ttsErrorTimer.current);
    ttsErrorTimer.current = setTimeout(() => setTtsError(null), 3000);
  }

  function call(s: DebriefStore) {
    fetchDebrief(s.params)
      .then(res => {
        clearDebriefStore();
        setResult(res);
        setPhase('done');
      })
      .catch(() => setPhase('error'));
  }

  useEffect(() => {
    if (calledRef.current) return;
    calledRef.current = true;
    const s = getDebriefStore();
    if (!s) { router.replace('/' as any); return; }
    setStore(s);
    call(s);
  }, []);

  function retry() {
    const s = getDebriefStore();
    if (!s) { router.replace('/' as any); return; }
    calledRef.current = true;
    setPhase('loading');
    call(s);
  }

  if (phase === 'loading') {
    const locationId = (missionsData as Array<{ id: string; locationId: string }>)
      .find(m => m.id === missionId)?.locationId;
    const location = getLocations().find(l => l.id === locationId);
    const locationName = location ? getText(location.name, defaultSettings, 'translation') : '';
    return (
      <View style={[s.flex, s.center]} testID="debrief-loading">
        <Text style={s.loadingText}>{locationName ? `Leaving the ${locationName}…` : 'Leaving…'}</Text>
        <ActivityIndicator size="large" style={{ marginTop: 32 }} />
      </View>
    );
  }

  if (phase === 'error') {
    return (
      <View style={[s.flex, s.center]} testID="debrief-error">
        <Text style={s.errorText}>Something went wrong</Text>
        <TouchableOpacity style={s.retryBtn} onPress={retry} testID="debrief-retry">
          <Text style={s.retryLabel}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!result || !store) return null;

  const { completedTaskCount, totalTaskCount, locationId, locationDe, locationEn, missionTitleDe, missionTitleEn } = store;
  const accordions = buildAccordions(result);
  const heading = missionHeading(completedTaskCount, totalTaskCount);

  return (
    <View style={s.flex} testID="debrief-screen">
      {/* App bar */}
      <View style={s.appBar}>
        <TouchableOpacity
          onPress={() => router.navigate(`/location/${locationId}` as any)}
          style={s.appBarBtn}
          testID="debrief-close"
        >
          <Text style={s.appBarBtnText}>✕</Text>
        </TouchableOpacity>
        <View style={s.appBarTitles}>
          <Text style={s.appBarTitleDe} numberOfLines={1}>
            {locationDe}: {missionTitleDe}
          </Text>
          <Text style={s.appBarTitleEn} numberOfLines={1}>
            {locationEn}: {missionTitleEn}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => router.navigate(`/mission/${missionId}` as any)}
          style={s.appBarBtn}
          testID="debrief-retry-nav"
        >
          <Text style={s.retryLink}>Retry</Text>
        </TouchableOpacity>
      </View>
      <View style={s.divider} />

      <ScrollView style={s.flex} contentContainerStyle={s.scroll}>
        {/* Avatar + heading */}
        <View style={s.heroArea}>
          <Text style={s.emoji}>🎉</Text>
          <Text style={s.heading} testID="debrief-heading">{heading}</Text>
        </View>

        {/* Data grid */}
        <View style={s.grid}>
          <View style={[s.gridCell, s.gridCellBorder]}>
            <Text style={s.gridValue} testID="debrief-tasks">{completedTaskCount}/{totalTaskCount}</Text>
            <Text style={s.gridLabel}>Tasks completed</Text>
          </View>
          <TouchableOpacity
            style={s.gridCell}
            onPress={result.wordsPractised.length > 0 ? () => { setWordsSheetMounted(true); setWordsSheetOpen(true); } : undefined}
            disabled={result.wordsPractised.length === 0}
            testID="debrief-words-cell"
          >
            <Text style={s.gridValue} testID="debrief-words">{result.wordsPractised.length}</Text>
            <Text style={s.gridLabel}>
              Words practised{result.wordsPractised.length > 0 ? '  ›' : ''}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Accordions */}
        <View style={s.accordions}>
          {accordions.map((item, i) => {
            const isOpen = openIndex === i;
            if (item.kind === 'compliment') {
              return (
                <AccordionPanel
                  key={`compliment-${i}`}
                  title="Compliment"
                  isOpen={isOpen}
                  onToggle={() => setOpenIndex(isOpen ? -1 : i)}
                  testID={`accordion-compliment`}
                >
                  <View style={s.feedbackRow}>
                    <Text style={s.feedbackLabel}>You said</Text>
                    <Text style={s.feedbackQuote}>"{item.youSaid}"</Text>
                    <SpeakerButton text={item.youSaid} voice={DEFAULT_TTS_VOICE} onError={handleTtsError} />
                  </View>
                  <Text style={s.feedbackWhy}>{cleanText(item.why)}</Text>
                </AccordionPanel>
              );
            }
            return (
              <AccordionPanel
                key={`tip-${item.index}`}
                title="Tip"
                isOpen={isOpen}
                onToggle={() => setOpenIndex(isOpen ? -1 : i)}
                testID={`accordion-tip-${item.index}`}
              >
                <View style={s.feedbackRow}>
                  <Text style={s.feedbackLabel}>You said</Text>
                  <Text style={s.feedbackQuote}>"{item.tip.youSaid}"</Text>
                  <SpeakerButton text={item.tip.youSaid} voice={DEFAULT_TTS_VOICE} onError={handleTtsError} />
                </View>
                <View style={s.feedbackRow}>
                  <Text style={s.feedbackLabel}>Suggestion</Text>
                  <Text style={s.feedbackQuote}>"{item.tip.suggestion}"</Text>
                  <SpeakerButton text={item.tip.suggestion} voice={DEFAULT_TTS_VOICE} onError={handleTtsError} />
                </View>
                <Text style={s.feedbackWhy}>{cleanText(item.tip.why)}</Text>
              </AccordionPanel>
            );
          })}
        </View>

        {ttsError && <SpeechNotice message={ttsError} />}

        {/* Session rating */}
        <View style={s.ratingSection}>
          <Text style={s.ratingHeading}>How was the session?</Text>
          <View style={s.ratingRow}>
            <TouchableOpacity
              style={[s.thumbBtn, rating === 'up' && s.thumbBtnActive]}
              onPress={() => {
                setRating('up');
                logRating({ missionId, rating: 'up' });
              }}
              testID="thumb-up"
            >
              <Text style={s.thumbIcon}>👍</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.thumbBtn, rating === 'down' && s.thumbBtnActive]}
              onPress={() => {
                setRating('down');
                logRating({ missionId, rating: 'down' });
              }}
              testID="thumb-down"
            >
              <Text style={s.thumbIcon}>👎</Text>
            </TouchableOpacity>
          </View>
          {rating !== null && (
            <Text style={s.ratingConfirm}>Thank you. Your feedback helps improve {APP_NAME}.</Text>
          )}
        </View>

        {/* Practise more — picks a random sibling mission; falls back to current if only one in location */}
        <View style={s.footer}>
          <TouchableOpacity
            style={s.practiseBtn}
            onPress={() => {
              const nextId = pickNextMission(missionId, locationId);
              router.navigate(`/location/${locationId}` as any);
              router.push(`/mission/${nextId}` as any);
            }}
            testID="debrief-practise-more"
          >
            <Text style={s.practiseBtnLabel}>Practise more</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Words sheet — lazy mount: only added to DOM once first opened */}
      {wordsSheetMounted && (
        <WordsSheet
          open={wordsSheetOpen}
          onClose={() => setWordsSheetOpen(false)}
          words={addVocabPlurals(missionId ?? '', result.wordsPractised)}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingBottom: 40 },
  // Loading / error
  loadingText: { fontSize: 18, color: '#666' },
  errorText: { fontSize: 16, color: '#666', marginBottom: 20 },
  retryBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
  },
  retryLabel: { color: '#fff', fontSize: 16, fontWeight: '600' },
  // App bar
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    height: 64,
    gap: 8,
    backgroundColor: '#fff',
    zIndex: 1,
  },
  appBarBtn: { padding: 8, minWidth: 48, alignItems: 'center' },
  appBarBtnText: { fontSize: 18, color: '#1a1a1a' },
  retryLink: { fontSize: 15, color: '#1a1a1a', fontWeight: '500' },
  appBarTitles: { flex: 1, alignItems: 'center' },
  appBarTitleDe: { fontSize: 14, fontWeight: '600', color: '#1a1a1a' },
  appBarTitleEn: { fontSize: 12, color: '#666' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#ccc' },
  // Hero
  heroArea: { alignItems: 'center', paddingTop: 16, paddingBottom: 12, paddingHorizontal: 24 },
  emoji: { fontSize: 48 },
  heading: { fontSize: 22, fontWeight: '700', color: '#1a1a1a', marginTop: 8, textAlign: 'center' },
  // Grid
  grid: {
    flexDirection: 'row',
    marginHorizontal: 16,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 24,
  },
  gridCell: { flex: 1, alignItems: 'center', paddingVertical: 16 },
  gridCellBorder: { borderRightWidth: 1, borderRightColor: '#e0e0e0' },
  gridValue: { fontSize: 24, fontWeight: '700', color: '#1a1a1a' },
  gridLabel: { fontSize: 12, color: '#666', marginTop: 2 },
  // Accordions
  accordions: { paddingHorizontal: 16, gap: 8 },
  accordion: {
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 12,
    overflow: 'hidden',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#fafafa',
  },
  accordionTitle: { fontSize: 15, fontWeight: '600', color: '#1a1a1a' },
  chevron: { fontSize: 11, color: '#999' },
  accordionBody: { padding: 16, gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e0e0e0' },
  feedbackRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, flexWrap: 'wrap' },
  feedbackLabel: { fontSize: 12, color: '#888', fontWeight: '600', minWidth: 72, paddingTop: 2 },
  feedbackQuote: { fontSize: 13, color: '#1a1a1a', flex: 1 },
  speakerDisabled: { fontSize: 14, opacity: 0.3, paddingTop: 1 },
  feedbackWhy: { fontSize: 13, color: '#555', marginTop: 2 },
  // Rating
  ratingSection: {
    alignItems: 'center', paddingTop: 28, paddingBottom: 4,
  },
  ratingHeading: { fontSize: 15, fontWeight: '600', color: '#1a1a1a', marginBottom: 16 },
  ratingRow: {
    flexDirection: 'row', justifyContent: 'center', gap: 24,
  },
  ratingConfirm: { fontSize: 13, color: '#888', marginTop: 12, textAlign: 'center', paddingHorizontal: 16 },
  thumbBtn: {
    width: 56, height: 56, borderRadius: 28,
    borderWidth: 1, borderColor: '#e0e0e0',
    alignItems: 'center', justifyContent: 'center',
  },
  thumbBtnActive: { borderColor: '#1a1a1a', backgroundColor: '#f5f5f5' },
  thumbIcon: { fontSize: 24 },
  // Footer
  footer: { paddingHorizontal: 16, paddingTop: 16 },
  practiseBtn: {
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  practiseBtnLabel: { fontSize: 16, fontWeight: '500', color: '#1a1a1a' },
});

const ws = StyleSheet.create({
  overlay: { backgroundColor: '#000' },
  overlayTouch: { flex: 1 },
  sheet: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    height: WORDS_SHEET_HEIGHT,
    backgroundColor: '#fff',
    borderTopLeftRadius: 16, borderTopRightRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.12, shadowRadius: 8,
    elevation: 8,
  },
  handleBar: { alignItems: 'center', paddingTop: 8, paddingBottom: 4 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#ccc' },
  sheetTitle: { fontSize: 15, fontWeight: '600', color: '#1a1a1a', paddingHorizontal: 16, paddingBottom: 12 },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e0e0e0' },
  textBlock: { flex: 1, gap: 2 },
  de: { fontSize: 15, fontWeight: '600', color: '#1a1a1a' },
  en: { fontSize: 13, color: '#666' },
  speaker: { fontSize: 18, opacity: 0.3, marginLeft: 8 },
});
