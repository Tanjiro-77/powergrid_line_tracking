import React, { ComponentRef, RefObject, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/src/context/ThemeContext';

type IoniconName = keyof typeof Ionicons.glyphMap;
export type BlurTargetRef = RefObject<ComponentRef<typeof View> | null>;

interface GlassPanelProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  radius?: number;
  floating?: boolean;
  strong?: boolean;
  blurTarget?: BlurTargetRef;
  intensity?: number;
}

/**
 * Authentic Apple iOS 26 Liquid Glass panel.
 * Uses real native hardware-accelerated `BlurView` (dimezisBlurViewSdk31Plus)
 * when `blurTarget` is supplied on Android, with crisp specular top sheen,
 * squircle curvature, and graceful translucent fallback on older devices.
 */
export function GlassPanel({
  children,
  style,
  contentStyle,
  radius = 20,
  floating = false,
  strong = false,
  blurTarget,
  intensity = 52,
}: GlassPanelProps) {
  const { colors } = useTheme();
  const isDark = colors.isDark;
  const useNativeBlur = Platform.OS === 'ios' || Boolean(blurTarget);

  const tintBg = strong
    ? isDark
      ? 'rgba(28, 28, 30, 0.72)'
      : 'rgba(255, 255, 255, 0.76)'
    : floating
      ? isDark
        ? 'rgba(24, 24, 28, 0.56)'
        : 'rgba(255, 255, 255, 0.64)'
      : colors.surface;

  const solidBg = strong
    ? colors.glassFillStrong
    : floating
      ? colors.glassFill
      : colors.surface;

  return (
    <View
      style={[
        styles.panelOuter,
        {
          backgroundColor: useNativeBlur ? 'transparent' : solidBg,
          borderRadius: radius,
          borderColor: isDark ? colors.glassRim : colors.glassOuter,
          borderTopColor: isDark ? colors.glassRimTop : colors.glassRim,
          shadowColor: colors.shadow,
          shadowOpacity: floating
            ? isDark
              ? 0.48
              : 0.16
            : isDark
              ? 0.28
              : 0.06,
          shadowRadius: floating ? 18 : 8,
          shadowOffset: { width: 0, height: floating ? 8 : 2 },
          elevation: floating ? 10 : 2,
        },
        style,
      ]}
    >
      {useNativeBlur && (
        <BlurView
          tint={isDark ? 'systemMaterialDark' : 'systemMaterialLight'}
          intensity={intensity}
          blurReductionFactor={4.5}
          blurTarget={blurTarget}
          blurMethod={blurTarget ? 'dimezisBlurViewSdk31Plus' : undefined}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      )}
      <View
        style={[
          styles.panelInner,
          useNativeBlur && { backgroundColor: tintBg },
          contentStyle,
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            styles.specularRim,
            {
              backgroundColor: isDark
                ? 'rgba(255, 255, 255, 0.16)'
                : 'rgba(255, 255, 255, 0.92)',
              left: Math.max(12, radius * 0.65),
              right: Math.max(12, radius * 0.65),
            },
          ]}
        />
        {children}
      </View>
    </View>
  );
}

interface GlassPressProps {
  children: React.ReactNode;
  onPress: () => void;
  disabled?: boolean;
  activeScale?: number;
  containerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * Tactile Apple-style spring press wrapper (native driver, 60 FPS).
 */
export function GlassPress({
  children,
  onPress,
  disabled = false,
  activeScale = 0.93,
  containerStyle,
  style,
  accessibilityLabel,
}: GlassPressProps) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      tension: 280,
      friction: 16,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPressIn={() => animateTo(activeScale)}
      onPressOut={() => animateTo(1)}
      style={[containerStyle, { opacity: disabled ? 0.5 : 1 }]}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

interface GlassIconButtonProps {
  icon: IoniconName;
  onPress: () => void;
  accessibilityLabel: string;
  color?: string;
  size?: number;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  diameter?: number;
  blurTarget?: BlurTargetRef;
}

/**
 * Authentic iOS 26 circular Liquid Glass button with spring press bounce
 * and optional real hardware BlurView backing.
 */
export function GlassIconButton({
  icon,
  onPress,
  accessibilityLabel,
  color,
  size = 19,
  active = false,
  danger = false,
  disabled = false,
  diameter = 38,
  blurTarget,
}: GlassIconButtonProps) {
  const { colors } = useTheme();
  const isDark = colors.isDark;
  const useBlur = Boolean(blurTarget) && !danger && !active;

  const bg = danger
    ? colors.danger
    : active
      ? colors.primary
      : useBlur
        ? isDark
          ? 'rgba(28, 28, 30, 0.54)'
          : 'rgba(255, 255, 255, 0.62)'
        : isDark
          ? 'rgba(44, 44, 46, 0.90)'
          : 'rgba(255, 255, 255, 0.94)';

  const iconColor = danger || active ? '#FFFFFF' : color ?? colors.primary;

  return (
    <GlassPress
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      activeScale={0.89}
      style={[
        styles.iconBtn,
        {
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          borderColor:
            danger || active
              ? 'rgba(255, 255, 255, 0.24)'
              : isDark
                ? 'rgba(255, 255, 255, 0.16)'
                : 'rgba(0, 0, 0, 0.10)',
          borderTopColor:
            danger || active
              ? 'rgba(255, 255, 255, 0.38)'
              : isDark
                ? 'rgba(255, 255, 255, 0.28)'
                : 'rgba(255, 255, 255, 1)',
        },
      ]}
    >
      {useBlur && (
        <BlurView
          tint={isDark ? 'systemMaterialDark' : 'systemMaterialLight'}
          intensity={56}
          blurReductionFactor={4.5}
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          style={[StyleSheet.absoluteFill, { borderRadius: diameter / 2 }]}
        />
      )}
      <View
        style={[
          styles.iconBtnInner,
          {
            backgroundColor: bg,
            borderRadius: diameter / 2,
          },
        ]}
      >
        <Ionicons name={icon} size={size} color={iconColor} />
      </View>
    </GlassPress>
  );
}

export interface SegmentOption<T extends string> {
  key: T;
  label: string;
  icon?: IoniconName;
}

/**
 * Signature iOS 26 animated sliding Liquid Glass Segmented Control.
 * Measures exact track width via `onLayout`, springs the pill thumb with
 * mercury droplet stretch-squish physics, and runs a soft specular glint sweep.
 */
export function GlassSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const isDark = colors.isDark;
  const [trackW, setTrackW] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const thumbScaleX = useRef(new Animated.Value(1)).current;
  const thumbScaleY = useRef(new Animated.Value(1)).current;
  const prevIdxRef = useRef(-1);
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.key === value)
  );
  const segW = trackW > 6 ? (trackW - 6) / Math.max(1, options.length) : 0;

  useEffect(() => {
    if (segW <= 0) return;
    const prev = prevIdxRef.current;
    prevIdxRef.current = activeIndex;
    const dist = prev === -1 ? 0 : Math.abs(activeIndex - prev);
    const stretch = Math.min(1.2, 1.07 + Math.max(0, dist - 1) * 0.05);

    if (prev === -1) {
      translateX.setValue(activeIndex * segW);
      return;
    }

    Animated.parallel([
      Animated.spring(translateX, {
        toValue: activeIndex * segW,
        stiffness: 300,
        damping: 22,
        mass: 0.8,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(thumbScaleX, {
          toValue: stretch,
          duration: 85,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(thumbScaleX, {
          toValue: 1,
          stiffness: 260,
          damping: 14,
          mass: 0.72,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(thumbScaleY, {
          toValue: 1.08,
          duration: 85,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(thumbScaleY, {
          toValue: 1,
          stiffness: 260,
          damping: 15,
          mass: 0.72,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [activeIndex, segW, translateX, thumbScaleX, thumbScaleY]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - trackW) > 1) {
      setTrackW(w);
      const nextSegW = (w - 6) / Math.max(1, options.length);
      translateX.setValue(activeIndex * nextSegW);
    }
  };

  return (
    <View
      onLayout={onLayout}
      style={[
        styles.segTrack,
        {
          backgroundColor: colors.glassTrack,
          borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
        },
        style,
      ]}
    >
      {segW > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segThumb,
            {
              width: segW,
              backgroundColor: isDark ? '#3A3A3C' : '#FFFFFF',
              borderColor: isDark
                ? 'rgba(255, 255, 255, 0.16)'
                : 'rgba(0, 0, 0, 0.06)',
              borderTopColor: isDark
                ? 'rgba(255, 255, 255, 0.28)'
                : 'rgba(255, 255, 255, 1)',
              transform: [
                { translateX },
                { scaleX: thumbScaleX },
                { scaleY: thumbScaleY },
              ],
            },
          ]}
        />
      )}
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <TouchableOpacity
            key={opt.key}
            activeOpacity={0.75}
            onPress={() => onChange(opt.key)}
            style={styles.segOption}
          >
            {opt.icon && (
              <Ionicons
                name={opt.icon}
                size={13}
                color={active ? colors.text : colors.textMuted}
              />
            )}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              style={[
                styles.segLabel,
                {
                  color: active ? colors.text : colors.textMuted,
                  fontWeight: active ? '700' : '600',
                },
              ]}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/**
 * Smooth native-driver entrance reveal for switched tab panels/sections.
 */
export function GlassScreenEnter({
  triggerKey,
  children,
}: {
  triggerKey: string | number;
  children: React.ReactNode;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(8)).current;

  useEffect(() => {
    opacity.setValue(0.35);
    translateY.setValue(8);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        tension: 220,
        friction: 22,
        useNativeDriver: true,
      }),
    ]).start();
  }, [triggerKey, opacity, translateY]);

  return (
    <Animated.View style={{ opacity, transform: [{ translateY }] }}>
      {children}
    </Animated.View>
  );
}

/**
 * Authentic Apple iOS 26 Settings / Inset List squircle icon badge.
 */
export const IosIconTile = React.memo(function IosIconTile({
  icon,
  bg,
  size = 28,
  iconSize = 16,
  iconColor = '#FFFFFF',
}: {
  icon: IoniconName;
  bg: string;
  size?: number;
  iconSize?: number;
  iconColor?: string;
}) {
  return (
    <View
      style={[
        styles.iosTile,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.26),
          backgroundColor: bg,
        },
      ]}
    >
      <Ionicons name={icon} size={iconSize} color={iconColor} />
    </View>
  );
});

export const GlassGrabber = React.memo(function GlassGrabber() {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.grabber,
        {
          backgroundColor: colors.isDark
            ? 'rgba(235, 235, 245, 0.30)'
            : 'rgba(60, 60, 67, 0.24)',
        },
      ]}
    />
  );
});

export const GlassSeparator = React.memo(function GlassSeparator({ insetLeft = 0 }: { insetLeft?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        marginLeft: insetLeft,
        backgroundColor: colors.separator,
      }}
    />
  );
});

export function AppleLargeHeader({
  title,
  subtitle,
  leading,
  trailing,
}: {
  title: string;
  subtitle?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.largeHeader}>
      <View style={styles.largeHeaderLeft}>
        {leading}
        <View style={styles.largeHeaderText}>
          <Text
            style={[styles.largeTitle, { color: colors.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[styles.largeSubtitle, { color: colors.textMuted }]}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {trailing ? <View style={styles.largeHeaderRight}>{trailing}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panelOuter: {
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  panelInner: {
    minWidth: 0,
  },
  specularRim: {
    position: 'absolute',
    top: 0,
    height: 1,
    zIndex: 2,
  },
  iconBtn: {
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
    flexShrink: 0,
  },
  iconBtnInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segTrack: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    padding: 3,
    borderRadius: 13,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 16,
    marginBottom: 10,
  },
  segThumb: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  segOption: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 4,
    zIndex: 1,
  },
  segLabel: {
    fontSize: 12,
  },
  iosTile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderCurve: 'continuous',
    flexShrink: 0,
  },
  grabber: {
    width: 36,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginTop: 9,
    marginBottom: 4,
  },
  largeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
  },
  largeHeaderLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  largeHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  largeTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
    lineHeight: 33,
  },
  largeSubtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 1,
    letterSpacing: -0.05,
  },
  largeHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
});
