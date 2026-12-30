import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  PanResponder,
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
 * Full Apple iOS 26 Liquid Glass Capsule Tab Bar:
 *  - Real-time finger drag / scrub (`PanResponder`) across the entire capsule
 *  - Mercury droplet stretch-squish (`scaleX` / `scaleY`) when gliding between tabs
 *  - Capsule "floating cushion" press lift (`capsuleScale`)
 *  - Optical refractive highlight glint sweep on settle
 *  - Spring-overshoot icon lift & scale pop (`translateY` + `scale`)
 *  - 100% native driver (60 FPS) & stays IN-FLOW so nothing hides below the dock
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

  const capsuleRef = useRef<any>(null);
  const capsuleLeftRef = useRef(0);
  const [capsuleW, setCapsuleW] = useState(0);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [isPressingDock, setIsPressingDock] = useState(false);

  const count = Math.max(1, state.routes.length);
  const innerPad = 4;
  const slotW = capsuleW > innerPad * 2 ? (capsuleW - innerPad * 2) / count : 0;

  // Keep refs fresh for PanResponder callbacks
  const slotWRef = useRef(slotW);
  const countRef = useRef(count);
  const routesRef = useRef(state.routes);
  const activeIdxRef = useRef(state.index);
  const prevIdxRef = useRef(state.index);
  const emitterRef = useRef(emitter);
  const navigateRef = useRef(navigateToTab);
  slotWRef.current = slotW;
  countRef.current = count;
  routesRef.current = state.routes;
  activeIdxRef.current = state.index;
  emitterRef.current = emitter;
  navigateRef.current = navigateToTab;

  // Core Apple physics animated values (all native driver)
  const slideX = useRef(new Animated.Value(0)).current;
  const lensScaleX = useRef(new Animated.Value(1)).current;
  const lensScaleY = useRef(new Animated.Value(1)).current;
  const lensGlow = useRef(new Animated.Value(0)).current;
  const glintX = useRef(new Animated.Value(-80)).current;
  const glintOpacity = useRef(new Animated.Value(0)).current;
  const capsuleScale = useRef(new Animated.Value(1)).current;

  const iconScaleAnims = useRef(
    state.routes.map((_, i) => new Animated.Value(i === state.index ? 1.06 : 1))
  ).current;
  const iconLiftAnims = useRef(
    state.routes.map((_, i) => new Animated.Value(i === state.index ? -1.5 : 0))
  ).current;

  const triggerGlint = useCallback(() => {
    const w = slotWRef.current || 72;
    glintX.setValue(-w * 0.9);
    glintOpacity.setValue(0.85);
    Animated.parallel([
      Animated.timing(glintX, {
        toValue: w * 1.15,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(140),
        Animated.timing(glintOpacity, {
          toValue: 0,
          duration: 280,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [glintX, glintOpacity]);

  const animateDockCushion = useCallback(
    (active: boolean) => {
      Animated.spring(capsuleScale, {
        toValue: active ? 1.018 : 1,
        stiffness: 340,
        damping: 20,
        mass: 0.7,
        useNativeDriver: true,
      }).start();
      Animated.timing(lensGlow, {
        toValue: active ? 1 : 0,
        duration: active ? 120 : 240,
        useNativeDriver: true,
      }).start();
    },
    [capsuleScale, lensGlow]
  );

  const animateToTab = useCallback(
    (targetIdx: number, distance: number, fromScrub: boolean) => {
      const sw = slotWRef.current;
      if (sw > 0) {
        const stretchPeak = Math.min(1.24, 1.08 + Math.max(0, distance - 1) * 0.055);
        Animated.parallel([
          Animated.spring(slideX, {
            toValue: targetIdx * sw,
            stiffness: fromScrub ? 360 : 290,
            damping: fromScrub ? 25 : 21,
            mass: 0.8,
            useNativeDriver: true,
          }),
          // Droplet stretch-squish physics (iOS 26 mercury pill feel)
          Animated.sequence([
            Animated.timing(lensScaleX, {
              toValue: fromScrub ? 1.14 : stretchPeak,
              duration: 95,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.spring(lensScaleX, {
              toValue: 1,
              stiffness: 260,
              damping: 14,
              mass: 0.75,
              useNativeDriver: true,
            }),
          ]),
          Animated.sequence([
            Animated.timing(lensScaleY, {
              toValue: fromScrub ? 1.1 : 1.09,
              duration: 95,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.spring(lensScaleY, {
              toValue: 1,
              stiffness: 270,
              damping: 15,
              mass: 0.75,
              useNativeDriver: true,
            }),
          ]),
        ]).start();
      }
      triggerGlint();
    },
    [lensScaleX, lensScaleY, slideX, triggerGlint]
  );

  const animateIconsForFocus = useCallback(
    (focusedIdx: number) => {
      iconScaleAnims.forEach((anim, i) => {
        if (i === focusedIdx) {
          anim.setValue(0.8);
          Animated.spring(anim, {
            toValue: 1.06,
            stiffness: 380,
            damping: 13,
            mass: 0.65,
            useNativeDriver: true,
          }).start();
        } else {
          Animated.spring(anim, {
            toValue: 1,
            stiffness: 300,
            damping: 22,
            useNativeDriver: true,
          }).start();
        }
      });
      iconLiftAnims.forEach((anim, i) => {
        if (i === focusedIdx) {
          anim.setValue(2.5);
          Animated.spring(anim, {
            toValue: -1.5,
            stiffness: 380,
            damping: 14,
            mass: 0.65,
            useNativeDriver: true,
          }).start();
        } else {
          Animated.spring(anim, {
            toValue: 0,
            stiffness: 280,
            damping: 22,
            useNativeDriver: true,
          }).start();
        }
      });
    },
    [iconLiftAnims, iconScaleAnims]
  );

  // React to state.index changes (taps, deep links, programmatic router.push)
  useEffect(() => {
    const dist = Math.abs(state.index - prevIdxRef.current);
    const isInitial = prevIdxRef.current === state.index && slotW === 0;
    prevIdxRef.current = state.index;
    if (!isInitial && slotW > 0) {
      animateToTab(state.index, Math.max(1, dist), false);
    }
    animateIconsForFocus(state.index);
  }, [state.index, slotW, animateIconsForFocus, animateToTab]);

  // Magnify whichever tab the finger hovers over while scrubbing
  useEffect(() => {
    if (scrubIndex === null) return;
    iconScaleAnims.forEach((anim, i) => {
      Animated.spring(anim, {
        toValue: i === scrubIndex ? 1.16 : 0.94,
        stiffness: 420,
        damping: 20,
        useNativeDriver: true,
      }).start();
    });
    iconLiftAnims.forEach((anim, i) => {
      Animated.spring(anim, {
        toValue: i === scrubIndex ? -3 : 0,
        stiffness: 420,
        damping: 20,
        useNativeDriver: true,
      }).start();
    });
  }, [scrubIndex, iconLiftAnims, iconScaleAnims]);

  const measureCapsuleLeft = useCallback(() => {
    const node = capsuleRef.current?.getNode ? capsuleRef.current.getNode() : capsuleRef.current;
    node?.measureInWindow?.((x: number) => {
      if (Number.isFinite(x)) capsuleLeftRef.current = x;
    });
  }, []);

  const indexFromPageX = useCallback((pageX: number) => {
    const sw = slotWRef.current;
    const cnt = countRef.current;
    if (sw <= 0) return { x: 0, idx: activeIdxRef.current };
    const localX = pageX - capsuleLeftRef.current - innerPad;
    const maxOffset = Math.max(0, (cnt - 1) * sw);
    // Subtle iOS rubber-band overshoot at the capsule edges
    let x = localX - sw / 2;
    if (x < 0) x = x * 0.22;
    else if (x > maxOffset) x = maxOffset + (x - maxOffset) * 0.22;
    const idx = Math.max(0, Math.min(cnt - 1, Math.floor(localX / sw)));
    return { x, idx };
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gs) =>
          Math.abs(gs.dx) > 6 && Math.abs(gs.dx) > Math.abs(gs.dy),
        onPanResponderGrant: (e) => {
          measureCapsuleLeft();
          setIsPressingDock(true);
          animateDockCushion(true);
          // Inflate the glass droplet immediately on drag start
          Animated.parallel([
            Animated.spring(lensScaleX, {
              toValue: 1.12,
              stiffness: 380,
              damping: 18,
              useNativeDriver: true,
            }),
            Animated.spring(lensScaleY, {
              toValue: 1.16,
              stiffness: 380,
              damping: 18,
              useNativeDriver: true,
            }),
          ]).start();
          const { x, idx } = indexFromPageX(e.nativeEvent.pageX);
          slideX.setValue(x);
          setScrubIndex(idx);
        },
        onPanResponderMove: (e) => {
          const { x, idx } = indexFromPageX(e.nativeEvent.pageX);
          slideX.setValue(x);
          setScrubIndex((prev) => (prev === idx ? prev : idx));
        },
        onPanResponderRelease: (e) => {
          const { idx } = indexFromPageX(e.nativeEvent.pageX);
          setIsPressingDock(false);
          setScrubIndex(null);
          animateDockCushion(false);

          const routes = routesRef.current;
          const targetRoute = routes[idx];
          const prevIdx = activeIdxRef.current;
          const dist = Math.abs(idx - prevIdx);
          animateToTab(idx, Math.max(1, dist), true);
          animateIconsForFocus(idx);

          if (targetRoute && idx !== prevIdx) {
            const event = emitterRef.current?.emit({
              type: 'tabPress',
              target: targetRoute.key,
              canPreventDefault: true,
            });
            if (!event?.defaultPrevented) {
              prevIdxRef.current = idx;
              navigateRef.current?.(targetRoute.key);
            }
          }
        },
        onPanResponderTerminate: () => {
          setIsPressingDock(false);
          setScrubIndex(null);
          animateDockCushion(false);
          animateToTab(activeIdxRef.current, 1, true);
          animateIconsForFocus(activeIdxRef.current);
        },
      }),
    [
      animateDockCushion,
      animateIconsForFocus,
      animateToTab,
      indexFromPageX,
      lensScaleX,
      lensScaleY,
      measureCapsuleLeft,
      slideX,
    ]
  );

  const onCapsuleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - capsuleW) > 1) {
      setCapsuleW(w);
      const nextSlot = (w - innerPad * 2) / count;
      slideX.setValue(state.index * nextSlot);
    }
    measureCapsuleLeft();
  };

  const isDark = colors.isDark;
  const capsuleBg = isDark
    ? 'rgba(28, 28, 30, 0.94)'
    : 'rgba(255, 255, 255, 0.95)';
  const lensBg = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(0, 122, 255, 0.12)';
  const lensGlowBg = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(255, 255, 255, 0.80)';
  const lensBorder = isDark
    ? 'rgba(255, 255, 255, 0.20)'
    : 'rgba(0, 122, 255, 0.20)';
  const lensRimTop = isDark
    ? 'rgba(255, 255, 255, 0.42)'
    : 'rgba(255, 255, 255, 1)';
  const inactiveColor = isDark
    ? 'rgba(235, 235, 245, 0.62)'
    : 'rgba(60, 60, 67, 0.64)';

  const displayedActiveIdx = scrubIndex !== null ? scrubIndex : state.index;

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
      <Animated.View
        ref={capsuleRef}
        onLayout={onCapsuleLayout}
        accessibilityRole="tablist"
        {...panResponder.panHandlers}
        style={[
          styles.capsule,
          {
            backgroundColor: capsuleBg,
            borderColor: isDark
              ? isPressingDock
                ? 'rgba(255, 255, 255, 0.24)'
                : 'rgba(255, 255, 255, 0.14)'
              : isPressingDock
                ? 'rgba(0, 122, 255, 0.18)'
                : 'rgba(60, 60, 67, 0.10)',
            borderTopColor: isDark
              ? 'rgba(255, 255, 255, 0.30)'
              : 'rgba(255, 255, 255, 1)',
            shadowColor: '#000000',
            shadowOpacity: isDark ? 0.56 : 0.15,
            transform: [{ scale: capsuleScale }],
          },
        ]}
      >
        {/* Sliding & Stretching Liquid Glass Lens Droplet */}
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
                transform: [
                  { translateX: slideX },
                  { scaleX: lensScaleX },
                  { scaleY: lensScaleY },
                ],
              },
            ]}
          >
            {/* Extra optical glass brightness while finger presses/scrubs */}
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor: lensGlowBg,
                  opacity: lensGlow.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, 0.32],
                  }),
                },
              ]}
            />
            {/* Optical refractive highlight glint sweep */}
            <Animated.View
              style={[
                styles.glintSweep,
                {
                  opacity: glintOpacity,
                  transform: [{ translateX: glintX }, { rotate: '18deg' }],
                },
              ]}
            />
            {/* Crisp specular top-lip reflection */}
            <View
              style={[
                styles.lensSpecularLip,
                {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.34)'
                    : 'rgba(255, 255, 255, 0.96)',
                },
              ]}
            />
          </Animated.View>
        )}

        {state.routes.map((route, idx) => {
          const focused = displayedActiveIdx === idx;
          const descriptor = descriptors[route.key];
          const rawLabel = descriptor?.options?.title ?? route.name;
          const label = typeof rawLabel === 'string' ? rawLabel : route.name;
          const iconPair = TAB_ICONS[route.name] ?? {
            active: 'ellipse' as IoniconName,
            inactive: 'ellipse-outline' as IoniconName,
          };
          const tint = focused ? colors.primary : inactiveColor;
          const scaleAnim = iconScaleAnims[idx] ?? new Animated.Value(1);
          const liftAnim = iconLiftAnims[idx] ?? new Animated.Value(0);

          const onPressIn = () => {
            setIsPressingDock(true);
            animateDockCushion(true);
            Animated.spring(scaleAnim, {
              toValue: 0.88,
              stiffness: 420,
              damping: 20,
              useNativeDriver: true,
            }).start();
          };

          const onPressOut = () => {
            if (scrubIndex === null) {
              setIsPressingDock(false);
              animateDockCushion(false);
            }
            Animated.spring(scaleAnim, {
              toValue: focused ? 1.06 : 1,
              stiffness: 340,
              damping: 14,
              useNativeDriver: true,
            }).start();
          };

          const onPress = () => {
            const event = emitter?.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (state.index !== idx && !event?.defaultPrevented) {
              navigateToTab?.(route.key);
            } else if (state.index === idx) {
              // Tapping already-active tab gives a subtle Apple confirmation bounce + glint
              animateIconsForFocus(idx);
              triggerGlint();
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
              accessibilityRole="tab"
              accessibilityState={state.index === idx ? { selected: true } : {}}
              accessibilityLabel={
                descriptor?.options?.tabBarAccessibilityLabel ?? label
              }
              onPressIn={onPressIn}
              onPressOut={onPressOut}
              onPress={onPress}
              onLongPress={onLongPress}
              style={styles.tabSlot}
            >
              <Animated.View
                style={[
                  styles.tabContent,
                  {
                    transform: [{ translateY: liftAnim }, { scale: scaleAnim }],
                  },
                ]}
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
      </Animated.View>
    </View>
  );
}

export default function TabsLayout() {
  const { settings } = useSettings();
  const t = getUiStrings(settings.language);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        lazy: true,
        freezeOnBlur: true,
      }}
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
    height: 60,
    paddingHorizontal: 4,
    borderRadius: 30,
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
    borderRadius: 26,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  glintSweep: {
    position: 'absolute',
    top: -12,
    bottom: -12,
    width: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.34)',
  },
  lensSpecularLip: {
    position: 'absolute',
    top: 1,
    left: 14,
    right: 14,
    height: 1.5,
    borderRadius: 1,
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
