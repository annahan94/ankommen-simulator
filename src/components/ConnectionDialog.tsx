import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

type Props = {
  title: string;
  body: string;
  primaryLabel: string;
  cancelLabel: string;
  note?: string; // why the last try didn't work
  busy?: boolean; // primaryLabel says what is happening; it can't be tapped
  onPrimary: () => void;
  onCancel: () => void;
};

// Covers the whole screen (wireframe convo-14). Plain React Native views: Tamagui's overlay
// layer has blocked taps on Speak before.
export default function ConnectionDialog({ title, body, primaryLabel, cancelLabel, note, busy, onPrimary, onCancel }: Props) {
  return (
    <View style={s.overlay} testID="connection-dialog" role="dialog" aria-label={title}>
      <View style={s.card}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.body}>{body}</Text>
        {note && <Text style={s.note}>{note}</Text>}
        <TouchableOpacity style={s.primary} onPress={onPrimary} disabled={busy} accessibilityRole="button">
          {busy && <ActivityIndicator size="small" color="#fff" />}
          <Text style={s.primaryText}>{primaryLabel}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.cancel} onPress={onCancel} accessibilityRole="button">
          <Text style={s.cancelText}>{cancelLabel}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  overlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 20, padding: 24,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(38,38,38,0.5)',
  },
  card: { width: '100%', maxWidth: 320, backgroundColor: '#fff', borderRadius: 16, padding: 20, gap: 12 },
  title: { fontSize: 18, fontWeight: '600', color: '#1A1A1A' },
  body: { fontSize: 15, lineHeight: 21, color: '#666' },
  note: { fontSize: 14, lineHeight: 20, color: '#1A1A1A' },
  primary: { flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: '#1A1A1A', borderRadius: 24, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  cancel: { alignItems: 'center', paddingVertical: 8 },
  cancelText: { fontSize: 15, color: '#666', textDecorationLine: 'underline' },
});
