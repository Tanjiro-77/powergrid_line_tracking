import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  AlertButton,
  AlertOptions,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/src/context/ThemeContext';

export type GridAlertTone = 'info' | 'success' | 'warning' | 'danger';

export interface GridAlertOptions extends AlertOptions {
  tone?: GridAlertTone;
}

interface QueuedAlert {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: GridAlertOptions;
}

type Listener = () => void;

const GRIDTRACE_LOGO = require('../../assets/icon.png');

const queue: QueuedAlert[] = [];
const listeners = new Set<Listener>();
let nextId = 1;

function notify() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore stale listener errors
    }
  });
}

/**
 * Queue-based custom alert API for GridTrace with automatic tone detection,
 * crisp medallion branding, light/dark theming, and smooth spring entrance.
 */
export function showGridAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: GridAlertOptions
): void {
  const resolvedButtons: AlertButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: 'Got it', style: 'default' }];

  queue.push({
    id: nextId++,
    title,
    message,
    buttons: resolvedButtons,
    options,
  });
  notify();
}

export const GridAlert = {
  alert: showGridAlert,
};

interface AlertAppearance {
  tone: GridAlertTone;
  accent: string;
  haloBg: string;
  borderTint: string;
  badgeBg: string;
  badgeText: string;
  tag: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  primaryBg: string;
  primaryText: string;
  shadowColor: string;
}

const DANGER_RE =
  /\b(error|failed|fail|denied|unable|invalid|missing|delete|remove|clear|reset|warning|cannot)\b/;
const DESTRUCTIVE_ICON_RE = /\b(delete|remove|clear|reset)\b/;
const WARNING_RE = /\b(caution|sample|overwrite|reverse|clamped)\b/;
const SUCCESS_RE =
  /\b(success|saved|updated|exported|ready|copied|done|restored|added|shared)\b/;

function resolveAppearance(item: QueuedAlert, isDark: boolean): AlertAppearance {
  const combined = `${item.title || ''} ${item.message || ''}`.toLowerCase();
  const hasDestructive = item.buttons.some((b) => b.style === 'destructive');

  let tone: GridAlertTone = item.options?.tone ?? 'info';
  if (!item.options?.tone) {
    if (hasDestructive || DANGER_RE.test(combined)) {
      tone = 'danger';
    } else if (WARNING_RE.test(combined)) {
      tone = 'warning';
    } else if (SUCCESS_RE.test(combined)) {
      tone = 'success';
    } else {
      tone = 'info';
    }
  }

  if (tone === 'danger') {
    const useTrash = hasDestructive || DESTRUCTIVE_ICON_RE.test(combined);
    return {
      tone,
      accent: '#FF3B30',
      haloBg: isDark ? 'rgba(239, 68, 68, 0.18)' : 'rgba(239, 68, 68, 0.12)',
      borderTint: isDark ? 'rgba(248, 113, 113, 0.34)' : 'rgba(239, 68, 68, 0.28)',
      badgeBg: isDark ? 'rgba(239, 68, 68, 0.2)' : '#FEF2F2',
      badgeText: isDark ? '#FCA5A5' : '#FF3B30',
      tag: hasDestructive ? 'CONFIRM ACTION' : 'ATTENTION',
      icon: useTrash ? 'trash' : 'warning',
      primaryBg: '#FF3B30',
      primaryText: '#FFFFFF',
      shadowColor: '#FF3B30',
    };
  }

  if (tone === 'success') {
    return {
      tone,
      accent: '#34C759',
      haloBg: isDark ? 'rgba(16, 185, 129, 0.18)' : 'rgba(5, 150, 105, 0.12)',
      borderTint: isDark ? 'rgba(52, 211, 153, 0.34)' : 'rgba(5, 150, 105, 0.26)',
      badgeBg: isDark ? 'rgba(16, 185, 129, 0.2)' : '#ECFDF5',
      badgeText: isDark ? '#6EE7B7' : '#34C759',
      tag: 'SUCCESS',
      icon: 'checkmark',
      primaryBg: '#34C759',
      primaryText: '#FFFFFF',
      shadowColor: '#34C759',
    };
  }

  if (tone === 'warning') {
    return {
      tone,
      accent: '#FF9500',
      haloBg: isDark ? 'rgba(245, 158, 11, 0.18)' : 'rgba(217, 119, 6, 0.12)',
      borderTint: isDark ? 'rgba(251, 191, 36, 0.34)' : 'rgba(217, 119, 6, 0.28)',
      badgeBg: isDark ? 'rgba(245, 158, 11, 0.2)' : '#FFFBEB',
      badgeText: isDark ? '#FCD34D' : '#B45309',
      tag: 'HEADS UP',
      icon: 'warning',
      primaryBg: '#FF9500',
      primaryText: '#FFFFFF',
      shadowColor: '#FF9500',
    };
  }

  const brandAccent = isDark ? '#0A84FF' : '#007AFF';
  return {
    tone: 'info',
    accent: brandAccent,
    haloBg: isDark ? 'rgba(56, 189, 248, 0.18)' : 'rgba(2, 132, 199, 0.12)',
    borderTint: isDark ? 'rgba(56, 189, 248, 0.34)' : 'rgba(2, 132, 199, 0.26)',
    badgeBg: isDark ? 'rgba(56, 189, 248, 0.18)' : '#E0F2FE',
    badgeText: isDark ? '#7DD3FC' : '#007AFF',
    tag: 'GRIDTRACE',
    icon: 'information',
    primaryBg: brandAccent,
    primaryText: isDark ? '#082F49' : '#FFFFFF',
    shadowColor: brandAccent,
  };
}

function orderButtons(buttons: AlertButton[]): AlertButton[] {
  if (buttons.length === 2) {
    // 2 buttons: Cancel ALWAYS on left, primary/destructive on right
    if (buttons[1]?.style === 'cancel' && buttons[0]?.style !== 'cancel') {
      return [buttons[1], buttons[0]];
    }
    return buttons;
  }

  if (buttons.length >= 4) {
    // 4+ buttons: move Cancel button(s) to bottom with spacer
    const nonCancel = buttons.filter((b) => b.style !== 'cancel');
    const cancel = buttons.filter((b) => b.style === 'cancel');
    return [...nonCancel, ...cancel];
  }

  return buttons;
}

export const GridAlertHost: React.FC = () => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [, setTick] = useState(0);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.88)).current;
  const translateAnim = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    const update = () => setTick((t) => t + 1);
    listeners.add(update);

    const originalAlert = Alert.alert;
    Alert.alert = (
      title: string,
      message?: string,
      buttons?: AlertButton[],
      options?: AlertOptions
    ) => {
      showGridAlert(title, message, buttons, options);
    };

    return () => {
      listeners.delete(update);
      Alert.alert = originalAlert;
    };
  }, []);

  const current = queue[0] ?? null;

  useEffect(() => {
    if (!current) return;
    fadeAnim.setValue(0);
    scaleAnim.setValue(0.88);
    translateAnim.setValue(12);

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        tension: 95,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.timing(translateAnim, {
        toValue: 0,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [current?.id, fadeAnim, scaleAnim, translateAnim]);

  const dismissWithCallback = (cb?: () => void) => {
    if (!current) return;
    if (queue[0]?.id !== current.id) return;
    queue.shift();
    notify();
    if (cb) {
      requestAnimationFrame(() => {
        try {
          cb();
        } catch {
          // Ignore callback exceptions so alert queue stays healthy
        }
      });
    }
  };

  const handleBackdropOrBack = () => {
    if (!current) return;
    if (current.options?.cancelable === false) return;
    const cancelBtn = current.buttons.find((b) => b.style === 'cancel');
    const onDismiss = current.options?.onDismiss;
    dismissWithCallback(() => {
      cancelBtn?.onPress?.();
      onDismiss?.();
    });
  };

  if (!current) return null;

  const isDark = colors.isDark;
  const appearance = resolveAppearance(current, isDark);
  const buttons = orderButtons(current.buttons);
  const isRowLayout = buttons.length === 2;
  const isMenuLayout = buttons.length >= 4;

  const cardBg = isDark ? 'rgba(28, 28, 30, 0.94)' : 'rgba(255, 255, 255, 0.95)';
  const backdropBg = isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(0, 0, 0, 0.34)';
  const titleColor = isDark ? '#FFFFFF' : '#000000';
  const messageColor = isDark ? 'rgba(235, 235, 245, 0.78)' : '#3C3C43';

  const cancelBg = isDark ? 'rgba(118, 118, 128, 0.24)' : 'rgba(118, 118, 128, 0.12)';
  const cancelBorder = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(60, 60, 67, 0.12)';
  const cancelText = isDark ? '#FFFFFF' : '#000000';

  const menuOptionBg = isDark ? 'rgba(56, 189, 248, 0.12)' : '#F0F9FF';
  const menuOptionBorder = isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(2, 132, 199, 0.24)';
  const menuOptionText = isDark ? '#F2F2F7' : '#1C1C1E';

  const menuDangerBg = isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEF2F2';
  const menuDangerBorder = isDark ? 'rgba(248, 113, 113, 0.32)' : 'rgba(239, 68, 68, 0.25)';
  const menuDangerText = isDark ? '#F87171' : '#FF3B30';

  const renderStandardButton = (btn: AlertButton, idx: number) => {
    const isCancel = btn.style === 'cancel';
    const isDestructive = btn.style === 'destructive';
    const label = btn.text || (isCancel ? 'Cancel' : 'OK');

    if (isCancel) {
      return (
        <TouchableOpacity
          key={`${idx}-${label}`}
          activeOpacity={0.78}
          onPress={() => dismissWithCallback(() => btn.onPress?.())}
          style={[
            styles.btnBase,
            styles.btnCancel,
            { backgroundColor: cancelBg, borderColor: cancelBorder },
            isRowLayout && styles.btnFlex,
          ]}
        >
          <Text style={[styles.btnLabelMedium, { color: cancelText }]} numberOfLines={1}>
            {label}
          </Text>
        </TouchableOpacity>
      );
    }

    const bg = isDestructive ? '#FF3B30' : appearance.primaryBg;
    const fg = isDestructive ? '#FFFFFF' : appearance.primaryText;
    const shadow = isDestructive ? '#FF3B30' : appearance.shadowColor;

    return (
      <TouchableOpacity
        key={`${idx}-${label}`}
        activeOpacity={0.84}
        onPress={() => dismissWithCallback(() => btn.onPress?.())}
        style={[
          styles.btnBase,
          styles.btnPrimary,
          { backgroundColor: bg, shadowColor: shadow },
          isRowLayout && styles.btnFlex,
        ]}
      >
        <Text style={[styles.btnLabelBold, { color: fg }]} numberOfLines={1}>
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  const renderMenuButton = (btn: AlertButton, idx: number) => {
    const isCancel = btn.style === 'cancel';
    const isDestructive = btn.style === 'destructive';
    const isFirstCancel =
      isCancel && buttons.findIndex((b) => b.style === 'cancel') === idx;
    const label = btn.text || (isCancel ? 'Cancel' : 'OK');

    if (isCancel) {
      return (
        <TouchableOpacity
          key={`${idx}-${label}`}
          activeOpacity={0.78}
          onPress={() => dismissWithCallback(() => btn.onPress?.())}
          style={[
            styles.btnBase,
            styles.btnCancel,
            { backgroundColor: cancelBg, borderColor: cancelBorder },
            isFirstCancel && styles.menuCancelSpacer,
          ]}
        >
          <Text style={[styles.btnLabelMedium, { color: cancelText }]} numberOfLines={1}>
            {label}
          </Text>
        </TouchableOpacity>
      );
    }

    if (isDestructive) {
      return (
        <TouchableOpacity
          key={`${idx}-${label}`}
          activeOpacity={0.82}
          onPress={() => dismissWithCallback(() => btn.onPress?.())}
          style={[
            styles.btnBase,
            styles.btnMenuOption,
            { backgroundColor: menuDangerBg, borderColor: menuDangerBorder },
          ]}
        >
          <Text style={[styles.btnLabelMedium, { color: menuDangerText }]} numberOfLines={1}>
            {label}
          </Text>
        </TouchableOpacity>
      );
    }

    return (
      <TouchableOpacity
        key={`${idx}-${label}`}
        activeOpacity={0.8}
        onPress={() => dismissWithCallback(() => btn.onPress?.())}
        style={[
          styles.btnBase,
          styles.btnMenuOption,
          { backgroundColor: menuOptionBg, borderColor: menuOptionBorder },
        ]}
      >
        <Text style={[styles.btnLabelMedium, { color: menuOptionText }]} numberOfLines={1}>
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleBackdropOrBack}
    >
      <Animated.View
        style={[
          styles.backdrop,
          {
            backgroundColor: backdropBg,
            opacity: fadeAnim,
            paddingTop: Math.max(insets.top, 20),
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={handleBackdropOrBack} />

        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: cardBg,
              borderColor: appearance.borderTint,
              shadowColor: isDark ? '#000000' : '#1C1C1E',
              opacity: fadeAnim,
              transform: [{ scale: scaleAnim }, { translateY: translateAnim }],
            },
          ]}
        >
          {/* Top Accent Strip */}
          <View style={[styles.topStrip, { backgroundColor: appearance.accent }]} />

          {/* App Logo Medallion with Corner Tone Badge */}
          <View style={styles.medallionWrap}>
            <View
              style={[
                styles.medallionHalo,
                {
                  backgroundColor: appearance.haloBg,
                  borderColor: appearance.borderTint,
                },
              ]}
            >
              <View style={[styles.medallionCore, { borderColor: appearance.borderTint }]}>
                <Image source={GRIDTRACE_LOGO} style={styles.medallionLogo} resizeMode="cover" />
              </View>
              <View
                style={[
                  styles.cornerBadge,
                  {
                    backgroundColor: appearance.accent,
                    borderColor: cardBg,
                  },
                ]}
              >
                <Ionicons name={appearance.icon} size={11} color="#FFFFFF" />
              </View>
            </View>
          </View>

          {/* Micro Tag Pill */}
          <View style={[styles.tagPill, { backgroundColor: appearance.badgeBg }]}>
            <Text style={[styles.tagText, { color: appearance.badgeText }]}>
              {appearance.tag}
            </Text>
          </View>

          {/* Title */}
          <Text style={[styles.title, { color: titleColor }]}>{current.title}</Text>

          {/* Scrollable Message */}
          {!!current.message && (
            <ScrollView
              style={styles.messageScroll}
              contentContainerStyle={styles.messageContainer}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              <Text style={[styles.message, { color: messageColor }]}>{current.message}</Text>
            </ScrollView>
          )}

          {/* Action Buttons */}
          {isMenuLayout ? (
            <ScrollView
              style={styles.actionsScroll}
              contentContainerStyle={styles.actionsStack}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              {buttons.map(renderMenuButton)}
            </ScrollView>
          ) : (
            <View
              style={[
                styles.actionsWrap,
                isRowLayout ? styles.actionsRow : styles.actionsStack,
              ]}
            >
              {buttons.map(renderStandardButton)}
            </View>
          )}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
};

export default GridAlert;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  card: {
    width: '100%',
    maxWidth: 344,
    maxHeight: '86%',
    borderRadius: 28,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    paddingTop: 22,
    paddingBottom: 20,
    paddingHorizontal: 20,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.28,
    shadowRadius: 30,
    elevation: 22,
  },
  topStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 4,
  },
  medallionWrap: {
    marginBottom: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medallionHalo: {
    width: 74,
    height: 74,
    borderRadius: 24,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medallionCore: {
    width: 56,
    height: 56,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: '#06182C',
  },
  medallionLogo: {
    width: '100%',
    height: '100%',
  },
  cornerBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 8,
  },
  tagText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: -0.2,
  },
  messageScroll: {
    maxHeight: 190,
    width: '100%',
  },
  messageContainer: {
    paddingHorizontal: 4,
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  actionsWrap: {
    width: '100%',
    marginTop: 20,
    gap: 10,
  },
  actionsScroll: {
    width: '100%',
    maxHeight: 280,
    marginTop: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionsStack: {
    flexDirection: 'column',
    gap: 10,
  },
  menuCancelSpacer: {
    marginTop: 6,
  },
  btnFlex: {
    flex: 1,
  },
  btnBase: {
    height: 48,
    borderRadius: 999,
    borderCurve: 'continuous',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  btnCancel: {
    borderWidth: 1,
  },
  btnMenuOption: {
    borderWidth: 1,
  },
  btnPrimary: {
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 5,
  },
  btnLabelMedium: {
    fontSize: 14,
    fontWeight: '700',
  },
  btnLabelBold: {
    fontSize: 14,
    fontWeight: '800',
  },
});
