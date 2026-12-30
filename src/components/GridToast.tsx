import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/src/context/ThemeContext';

export type GridToastTone = 'info' | 'success' | 'warning' | 'danger';

interface ToastPayload {
  id: number;
  message: string;
  tone: GridToastTone;
  durationMs: number;
}

type ToastListener = (toast: ToastPayload | null) => void;

const DEFAULT_DURATION_MS = 2600;
const MIN_DURATION_MS = 900;

let nextToastId = 1;
let currentToast: ToastPayload | null = null;
const toastListeners = new Set<ToastListener>();

function emitToast(toast: ToastPayload | null) {
  currentToast = toast;
  toastListeners.forEach((listener) => {
    try {
      listener(toast);
    } catch {
      // Ignore stale listener errors
    }
  });
}

/**
 * Show a sleek, non-blocking floating pill toast at the top safe area.
 * Rapid calls smoothly replace the active toast without overlapping.
 */
export function showGridToast(
  message: string,
  tone: GridToastTone = 'info',
  durationMs: number = DEFAULT_DURATION_MS
): void {
  const cleanMessage = message.trim();
  if (!cleanMessage) return;

  const safeDuration = Number.isFinite(durationMs)
    ? Math.max(MIN_DURATION_MS, Math.round(durationMs))
    : DEFAULT_DURATION_MS;

  emitToast({
    id: nextToastId++,
    message: cleanMessage,
    tone,
    durationMs: safeDuration,
  });
}

export const GridToast = {
  show: showGridToast,
};

interface ToastVisual {
  accent: string;
  haloBg: string;
  borderTint: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  iconColor: string;
  shadowColor: string;
}

function resolveToastVisual(tone: GridToastTone, isDark: boolean): ToastVisual {
  if (tone === 'success') {
    return {
      accent: '#059669',
      haloBg: isDark ? 'rgba(16, 185, 129, 0.22)' : 'rgba(5, 150, 105, 0.14)',
      borderTint: isDark ? 'rgba(52, 211, 153, 0.4)' : 'rgba(5, 150, 105, 0.28)',
      icon: 'checkmark',
      iconColor: '#FFFFFF',
      shadowColor: '#059669',
    };
  }

  if (tone === 'warning') {
    return {
      accent: '#D97706',
      haloBg: isDark ? 'rgba(245, 158, 11, 0.22)' : 'rgba(217, 119, 6, 0.14)',
      borderTint: isDark ? 'rgba(251, 191, 36, 0.4)' : 'rgba(217, 119, 6, 0.3)',
      icon: 'warning',
      iconColor: '#FFFFFF',
      shadowColor: '#D97706',
    };
  }

  if (tone === 'danger') {
    return {
      accent: '#EF4444',
      haloBg: isDark ? 'rgba(239, 68, 68, 0.22)' : 'rgba(239, 68, 68, 0.14)',
      borderTint: isDark ? 'rgba(248, 113, 113, 0.42)' : 'rgba(239, 68, 68, 0.3)',
      icon: 'alert',
      iconColor: '#FFFFFF',
      shadowColor: '#EF4444',
    };
  }

  const brandAccent = isDark ? '#38BDF8' : '#0284C7';
  return {
    accent: brandAccent,
    haloBg: isDark ? 'rgba(56, 189, 248, 0.2)' : 'rgba(2, 132, 199, 0.13)',
    borderTint: isDark ? 'rgba(56, 189, 248, 0.38)' : 'rgba(2, 132, 199, 0.28)',
    icon: 'information',
    iconColor: isDark ? '#082F49' : '#FFFFFF',
    shadowColor: brandAccent,
  };
}

/**
 * Mount once at the root layout (e.g. alongside `<GridAlertHost />`).
 * Always uses `pointerEvents="box-none"` so map gestures and buttons stay responsive.
 */
export const GridToastHost: React.FC = () => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [displayed, setDisplayed] = useState<ToastPayload | null>(currentToast);

  const activeIdRef = useRef<number | null>(currentToast?.id ?? null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  const translateY = useRef(new Animated.Value(-28)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.88)).current;

  const clearScheduledDismiss = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const stopAnimation = useCallback(() => {
    if (animRef.current) {
      animRef.current.stop();
      animRef.current = null;
    }
  }, []);

  const hideToast = useCallback(
    (targetId: number) => {
      clearScheduledDismiss();
      stopAnimation();

      const exitAnim = Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: 170,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: -20,
          duration: 170,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.92,
          duration: 170,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);

      animRef.current = exitAnim;
      exitAnim.start(({ finished }) => {
        if (animRef.current === exitAnim) {
          animRef.current = null;
        }
        if (finished && activeIdRef.current === targetId) {
          activeIdRef.current = null;
          if (currentToast?.id === targetId) {
            currentToast = null;
          }
          setDisplayed(null);
        }
      });
    },
    [clearScheduledDismiss, opacity, scale, stopAnimation, translateY]
  );

  const playEnter = useCallback(
    (toast: ToastPayload, isReplacing: boolean) => {
      clearScheduledDismiss();
      stopAnimation();

      if (isReplacing) {
        // Quick tactile bump when replacing an active toast on rapid taps
        translateY.setValue(-10);
        scale.setValue(0.91);
        opacity.setValue(1);
      } else {
        translateY.setValue(-28);
        scale.setValue(0.86);
        opacity.setValue(0);
      }

      const enterAnim = Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: isReplacing ? 120 : 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          tension: isReplacing ? 130 : 92,
          friction: isReplacing ? 8 : 7.5,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          tension: isReplacing ? 140 : 100,
          friction: 7.5,
          useNativeDriver: true,
        }),
      ]);

      animRef.current = enterAnim;
      enterAnim.start(({ finished }) => {
        if (animRef.current === enterAnim) {
          animRef.current = null;
        }
        if (!finished || activeIdRef.current !== toast.id) return;
      });

      dismissTimerRef.current = setTimeout(() => {
        hideToast(toast.id);
      }, toast.durationMs);
    },
    [clearScheduledDismiss, hideToast, opacity, scale, stopAnimation, translateY]
  );

  useEffect(() => {
    const handleIncoming = (incoming: ToastPayload | null) => {
      if (!incoming) {
        const id = activeIdRef.current;
        if (id !== null) {
          hideToast(id);
        }
        return;
      }

      const wasVisible = activeIdRef.current !== null;
      activeIdRef.current = incoming.id;
      setDisplayed(incoming);
      playEnter(incoming, wasVisible);
    };

    toastListeners.add(handleIncoming);

    if (currentToast && activeIdRef.current !== currentToast.id) {
      handleIncoming(currentToast);
    }

    return () => {
      toastListeners.delete(handleIncoming);
      clearScheduledDismiss();
      stopAnimation();
    };
  }, [clearScheduledDismiss, hideToast, playEnter, stopAnimation]);

  if (!displayed) return null;

  const isDark = colors.isDark;
  const visual = resolveToastVisual(displayed.tone, isDark);
  const pillBg = isDark ? 'rgba(17, 28, 48, 0.96)' : 'rgba(255, 255, 255, 0.98)';
  const textColor = isDark ? '#F8FAFC' : '#0F172A';
  const closeBg = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.06)';
  const closeColor = isDark ? '#CBD5E1' : '#64748B';
  const topOffset = Math.max(insets.top, 10) + 10;

  return (
    <View pointerEvents="box-none" style={[styles.overlay, { top: topOffset }]}>
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.animatedWrap,
          {
            opacity,
            transform: [{ translateY }, { scale }],
          },
        ]}
      >
        <Pressable
          onPress={() => hideToast(displayed.id)}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={({ pressed }) => [
            styles.pill,
            {
              backgroundColor: pillBg,
              borderColor: visual.borderTint,
              shadowColor: isDark ? '#000000' : visual.shadowColor,
              opacity: pressed ? 0.92 : 1,
            },
          ]}
        >
          <View style={[styles.iconHalo, { backgroundColor: visual.haloBg }]}>
            <View style={[styles.iconCore, { backgroundColor: visual.accent }]}>
              <Ionicons name={visual.icon} size={13} color={visual.iconColor} />
            </View>
          </View>

          <Text style={[styles.message, { color: textColor }]} numberOfLines={3}>
            {displayed.message}
          </Text>

          <View style={[styles.dismissHint, { backgroundColor: closeBg }]}>
            <Ionicons name="close" size={12} color={closeColor} />
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
};

export default GridToast;

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center',
  },
  animatedWrap: {
    maxWidth: 400,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 8,
    paddingRight: 10,
    paddingVertical: 8,
    borderRadius: 999,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 18,
    elevation: 12,
  },
  iconHalo: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconCore: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: {
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 18,
    letterSpacing: -0.1,
  },
  dismissHint: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginLeft: 2,
  },
});
