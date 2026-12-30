import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/src/context/ThemeContext';
import { Tower } from '@/src/types/grid';

interface QuickWalkBarProps {
  tower: Tower;
  index: number;
  total: number;
  busy?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onMarkOk: () => void;
  onMarkIssue: () => void;
  onExit: () => void;
}

export function QuickWalkBar({
  tower,
  index,
  total,
  busy = false,
  onPrev,
  onNext,
  onMarkOk,
  onMarkIssue,
  onExit,
}: QuickWalkBarProps) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.isDark ? 'rgba(28,28,30,0.94)' : 'rgba(255,255,255,0.96)',
          borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
        },
      ]}
    >
      <TouchableOpacity
        onPress={onPrev}
        disabled={busy || index <= 0}
        style={[
          styles.navBtn,
          { backgroundColor: colors.surfaceAlt, opacity: index <= 0 ? 0.4 : 1 },
        ]}
        activeOpacity={0.75}
      >
        <Ionicons name="chevron-back" size={20} color={colors.text} />
      </TouchableOpacity>

      <View style={styles.center}>
        <Text style={[styles.loc, { color: colors.text }]} numberOfLines={1}>
          Loc {tower.locNo || tower.name}
        </Text>
        <Text style={[styles.sub, { color: colors.textMuted }]} numberOfLines={1}>
          {index + 1}/{total} · {tower.voltageLabel || ''}
        </Text>
      </View>

      <TouchableOpacity
        onPress={onMarkOk}
        disabled={busy}
        style={[styles.actBtn, { backgroundColor: '#34C759' }]}
        activeOpacity={0.8}
      >
        <Ionicons name="checkmark" size={18} color="#FFFFFF" />
        <Text style={styles.actText}>OK</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={onMarkIssue}
        disabled={busy}
        style={[styles.actBtn, { backgroundColor: '#FF3B30' }]}
        activeOpacity={0.8}
      >
        <Ionicons name="warning" size={16} color="#FFFFFF" />
        <Text style={styles.actText}>Issue</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={onNext}
        disabled={busy || index >= total - 1}
        style={[
          styles.navBtn,
          { backgroundColor: colors.surfaceAlt, opacity: index >= total - 1 ? 0.4 : 1 },
        ]}
        activeOpacity={0.75}
      >
        <Ionicons name="chevron-forward" size={20} color={colors.text} />
      </TouchableOpacity>

      <TouchableOpacity onPress={onExit} style={styles.exitBtn} hitSlop={8}>
        <Ionicons name="close" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 24,
    borderWidth: 1,
    borderCurve: 'continuous',
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  navBtn: {
    width: 34,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    minWidth: 58,
    alignItems: 'center',
  },
  loc: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  sub: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  actBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    height: 36,
    borderRadius: 14,
  },
  actText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  exitBtn: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
