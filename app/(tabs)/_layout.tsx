import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getUiStrings } from '@/src/constants/i18n';
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';

type IoniconName = keyof typeof Ionicons.glyphMap;

const TAB_ICONS: Record<string, { active: IoniconName; inactive: IoniconName }> = {
  index: { active: 'map', inactive: 'map-outline' },
  lines: { active: 'git-branch', inactive: 'git-branch-outline' },
  patrol: { active: 'clipboard', inactive: 'clipboard-outline' },
  tools: { active: 'grid', inactive: 'grid-outline' },
  settings: { active: 'settings', inactive: 'settings-outline' },
};

interface TabBarProps {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  descriptors: Record<
    string,
    { options?: { title?: string; tabBarAccessibilityLabel?: string } }
  >;
  emitter?: {
    emit: (e: any) => any;
  };
  navigateToTab?: (routeKey: string) => void;
  insets?: { bottom: number };
}

/**
 * Signature Apple iOS 26 Liquid Glass Capsule Tab Bar with a REAL
 * spring-animated sliding liquid lens (`Animated.spring` translateX) and
 * tactile icon bounce.
 * Stays IN-FLOW so no content can ever go below or behind the dock.
 */
function AppleLiquidTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: TabBarProps) {
  const { colors } = useTheme();
  const hookInsets = useSafeAreaInsets();
  const bottomPad = Math.max(insets?.bottom ?? hookInsets.bottom, 10);

  const [capsuleW, setCapsuleW] = useState(0);
  const slideX = useRef(new Animated.Value(0)).current;
  const bounceAnims = useRef(
    state.routes.map(() => new Animated.Value(1))
  ).current;

  const count = Math.max(1, state.routes.length);
  const innerPad = 4;
  const slotW = capsuleW > innerPad * 2 ? (capsuleW - innerPad * 2) / count : 0;

  useEffect(() => {
    if (slotW > 0) {
      Animated.spring(slideX, {
        toValue: state.index * slotW,
        tension: 230,
        friction: 22,
        useNativeDriver: true,
      }).start();
    }
    const anim = bounceAnims[state.index];
    if (anim) {
      anim.setValue(0.84);
      Animated.spring(anim, {
        toValue: 1,
        tension: 300,
        friction: 14,
        useNativeDriver: true,
      }).start();
    }
  }, [state.index, slotW, slideX, bounceAnims]);

  const onCapsuleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - capsuleW) > 1) {
      setCapsuleW(w);
      const nextSlot = (w - innerPad * 2) / count;
      slideX.setValue(state.index * nextSlot);
    }
  };

  const isDark = colors.isDark;
  const capsuleBg = isDark
    ? 'rgba(28, 28, 30, 0.94)'
    : 'rgba(255, 255, 255, 0.95)';
  const lensBg = isDark
    ? 'rgba(255, 255, 255, 0.13)'
    : 'rgba(0, 122, 255, 0.11)';
  const lensBorder = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(0, 122, 255, 0.18)';
  const lensRimTop = isDark
    ? 'rgba(255, 255, 255, 0.30)'
    : 'rgba(255, 255, 255, 0.95)';
  const inactiveColor = isDark
    ? 'rgba(235, 235, 245, 0.60)'
    : 'rgba(60, 60, 67, 0.64)';

  return (
    <View
      style={[
        styles.dockOuter,
        {
          backgroundColor: colors.bg,
          borderTopColor: isDark
            ? 'rgba(255, 255, 255, 0.06)'
            : 'rgba(60, 60, 67, 0.08)',
          paddingBottom: bottomPad,
        },
      ]}
    >
      <View
        onLayout={onCapsuleLayout}
        style={[
          styles.capsule,
          {
            backgroundColor: capsuleBg,
            borderColor: isDark
              ? 'rgba(255, 255, 255, 0.14)'
              : 'rgba(60, 60, 67, 0.10)',
            borderTopColor: isDark
              ? 'rgba(255, 255, 255, 0.28)'
              : 'rgba(255, 255, 255, 1)',
            shadowColor: '#000000',
            shadowOpacity: isDark ? 0.55 : 0.14,
          },
        ]}
      >
        {/* Sliding Liquid Glass Lens Pill */}
        {slotW > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.slidingLens,
              {
                width: slotW,
                backgroundColor: lensBg,
                borderColor: lensBorder,
                borderTopColor: lensRimTop,
                transform: [{ translateX: slideX }],
              },
            ]}
          />
        )}

        {state.routes.map((route, idx) => {
          const focused = state.index === idx;
          const descriptor = descriptors[route.key];
          const rawLabel = descriptor?.options?.title ?? route.name;
          const label = typeof rawLabel === 'string' ? rawLabel : route.name;
          const iconPair = TAB_ICONS[route.name] ?? {
            active: 'ellipse' as IoniconName,
            inactive: 'ellipse-outline' as IoniconName,
          };
          const tint = focused ? colors.primary : inactiveColor;
          const scaleAnim = bounceAnims[idx] ?? new Animated.Value(1);

          const onPress = () => {
            const event = emitter?.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event?.defaultPrevented) {
              navigateToTab?.(route.key);
            }
          };

          const onLongPress = () => {
            emitter?.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={focused ? { selected: true } : {}}
              accessibilityLabel={
                descriptor?.options?.tabBarAccessibilityLabel ?? label
              }
              onPress={onPress}
              onLongPress={onLongPress}
              style={({ pressed }) => [
                styles.tabSlot,
                pressed && { opacity: 0.72 },
              ]}
            >
              <Animated.View
                style={[styles.tabContent, { transform: [{ scale: scaleAnim }] }]}
              >
                <Ionicons
                  name={focused ? iconPair.active : iconPair.inactive}
                  size={20}
                  color={tint}
                />
                <Text
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={[
                    styles.label,
                    {
                      color: tint,
                      fontWeight: focused ? '700' : '500',
                    },
                  ]}
                >
                  {label}
                </Text>
              </Animated.View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { settings } = useSettings();
  const t = getUiStrings(settings.language);

  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: 'fade' }}
      tabBar={(props) => <AppleLiquidTabBar {...(props as any)} />}
    >
      <Tabs.Screen name="index" options={{ title: t.tabMap }} />
      <Tabs.Screen name="lines" options={{ title: t.tabLines }} />
      <Tabs.Screen name="patrol" options={{ title: t.tabPatrol }} />
      <Tabs.Screen name="tools" options={{ title: t.tabTools }} />
      <Tabs.Screen name="settings" options={{ title: t.tabSettings }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  dockOuter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingTop: 7,
  },
  capsule: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    height: 58,
    paddingHorizontal: 4,
    borderRadius: 29,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    elevation: 10,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    overflow: 'hidden',
  },
  slidingLens: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 25,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
  },
  tabSlot: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    zIndex: 1,
  },
  tabContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  label: {
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: 0.1,
    includeFontPadding: false,
  },
});
