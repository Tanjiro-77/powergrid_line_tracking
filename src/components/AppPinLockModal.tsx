import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/src/context/ThemeContext';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

export function simpleHashPin(pin: string): string {
  const salted = `gt_pg_salt_${pin}_v1`;
  let h = 2166136261;
  for (let i = 0; i < salted.length; i++) {
    h ^= salted.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

interface AppPinLockOverlayProps {
  expectedHash: string;
  onUnlock: () => void;
}

export function AppPinLockOverlay({ expectedHash, onUnlock }: AppPinLockOverlayProps) {
  const { colors } = useTheme();
  const [entry, setEntry] = useState('');
  const [error, setError] = useState(false);

  const tapKey = (k: string) => {
    if (k === 'del') {
      setError(false);
      setEntry((prev) => prev.slice(0, -1));
      return;
    }
    if (!k || entry.length >= 4) return;
    const next = entry + k;
    setEntry(next);
    setError(false);
    if (next.length === 4) {
      if (simpleHashPin(next) === expectedHash) {
        onUnlock();
      } else {
        setError(true);
        setTimeout(() => setEntry(''), 300);
      }
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={[styles.iconWrap, { backgroundColor: colors.infoSoft }]}>
        <Ionicons name="lock-closed" size={32} color={colors.primary} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>GridTrace Locked</Text>
      <Text style={[styles.sub, { color: error ? colors.danger : colors.textMuted }]}>
        {error ? 'Wrong PIN — try again' : 'Enter 4-digit local PIN'}
      </Text>

      <View style={styles.dots}>
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              styles.dot,
              {
                borderColor: error ? colors.danger : colors.primary,
                backgroundColor: i < entry.length ? (error ? colors.danger : colors.primary) : 'transparent',
              },
            ]}
          />
        ))}
      </View>

      <View style={styles.pad}>
        {DIGITS.map((d, idx) =>
          d === '' ? (
            <View key={idx} style={styles.keyEmpty} />
          ) : (
            <TouchableOpacity
              key={idx}
              onPress={() => tapKey(d)}
              activeOpacity={0.7}
              style={[styles.key, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              {d === 'del' ? (
                <Ionicons name="backspace-outline" size={22} color={colors.text} />
              ) : (
                <Text style={[styles.keyText, { color: colors.text }]}>{d}</Text>
              )}
            </TouchableOpacity>
          )
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  iconWrap: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  sub: { fontSize: 13.5, fontWeight: '600', marginTop: 4, marginBottom: 22 },
  dots: { flexDirection: 'row', gap: 16, marginBottom: 30 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  pad: {
    width: 260,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    justifyContent: 'center',
  },
  keyEmpty: { width: 72, height: 72 },
  key: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: { fontSize: 24, fontWeight: '700' },
});
