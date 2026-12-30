import { Pressable, StyleSheet, Text, View } from 'react-native';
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
  tools: { active: 'construct', inactive: 'construct-outline' },
  settings: { active: 'settings', inactive: 'settings-outline' },
};

interface TabBarProps {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  descriptors: Record<string, { options?: { title?: string; tabBarAccessibilityLabel?: string } }>;
  emitter?: {
    emit: (e: any) => { defaultPrevented?: boolean };
  };
  navigateToTab?: (routeKey: string) => void;
  insets?: { bottom: number };
}

function GridTabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  const { colors } = useTheme();
  const hookInsets = useSafeAreaInsets();
  const bottomPad = Math.max(insets?.bottom ?? hookInsets.bottom, 10);

  const barBg = colors.tabBar;
  const borderColor = colors.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(11, 15, 23, 0.10)';
  const inactiveColor = colors.isDark ? '#9BA6B8' : '#5C6676';
  const activeBg = colors.isDark ? 'rgba(10, 132, 255, 0.20)' : 'rgba(0, 122, 255, 0.12)';

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: barBg,
          borderTopColor: borderColor,
          paddingBottom: bottomPad,
        },
      ]}
    >
      {state.routes.map((route: { key: string; name: string }, idx: number) => {
        const focused = state.index === idx;
        const descriptor = descriptors[route.key];
        const rawLabel = descriptor?.options?.title ?? route.name;
        const label = typeof rawLabel === 'string' ? rawLabel : route.name;
        const iconPair = TAB_ICONS[route.name] ?? {
          active: 'ellipse' as IoniconName,
          inactive: 'ellipse-outline' as IoniconName,
        };
        const iconColor = focused ? colors.primary : inactiveColor;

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
            accessibilityLabel={descriptor?.options?.tabBarAccessibilityLabel ?? label}
            onPress={onPress}
            onLongPress={onLongPress}
            style={({ pressed }) => [styles.tabItem, pressed && { opacity: 0.72 }]}
          >
            <View
              style={[
                styles.activeIndicator,
                { backgroundColor: focused ? colors.primary : 'transparent' },
              ]}
            />
            <View
              style={[
                styles.iconWrap,
                focused && { backgroundColor: activeBg },
              ]}
            >
              <Ionicons
                name={focused ? iconPair.active : iconPair.inactive}
                size={21}
                color={iconColor}
              />
            </View>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[
                styles.label,
                {
                  color: iconColor,
                  fontWeight: focused ? '800' : '600',
                },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const { settings } = useSettings();
  const t = getUiStrings(settings.language);

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <GridTabBar {...props} />}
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
  bar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderTopWidth: 1,
    paddingTop: 0,
    elevation: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingBottom: 6,
    minWidth: 0,
  },
  activeIndicator: {
    width: 28,
    height: 3,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    marginBottom: 5,
  },
  iconWrap: {
    width: 48,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 10.5,
    lineHeight: 13,
    letterSpacing: 0.15,
    marginTop: 2,
    includeFontPadding: false,
  },
});
