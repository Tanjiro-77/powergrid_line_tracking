import { StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/src/context/ThemeContext';

type IoniconName = keyof typeof Ionicons.glyphMap;

function TabBarPillIcon({
  name,
  color,
  size,
  focused,
  activeBg,
}: {
  name: IoniconName;
  color: string;
  size: number;
  focused: boolean;
  activeBg: string;
}) {
  return (
    <View
      style={[
        styles.iconPill,
        focused ? { backgroundColor: activeBg } : undefined,
      ]}
    >
      <Ionicons name={name} size={Math.min(size, 22)} color={color} />
    </View>
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.isDark ? 'rgba(148, 163, 184, 0.16)' : colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 62 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 7,
          elevation: 12,
          shadowColor: colors.shadow,
          shadowOpacity: colors.isDark ? 0.4 : 0.1,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: -3 },
        },
        tabBarItemStyle: {
          paddingVertical: 1,
          paddingHorizontal: 0,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          letterSpacing: 0.1,
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Map',
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarPillIcon
              name={focused ? 'map' : 'map-outline'}
              size={size}
              color={typeof color === 'string' ? color : colors.textMuted}
              focused={focused}
              activeBg={colors.infoSoft}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="lines"
        options={{
          title: 'Lines',
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarPillIcon
              name={focused ? 'git-branch' : 'git-branch-outline'}
              size={size}
              color={typeof color === 'string' ? color : colors.textMuted}
              focused={focused}
              activeBg={colors.infoSoft}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="patrol"
        options={{
          title: 'Patrol',
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarPillIcon
              name={focused ? 'clipboard' : 'clipboard-outline'}
              size={size}
              color={typeof color === 'string' ? color : colors.textMuted}
              focused={focused}
              activeBg={colors.infoSoft}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="tools"
        options={{
          title: 'Tools',
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarPillIcon
              name={focused ? 'construct' : 'construct-outline'}
              size={size}
              color={typeof color === 'string' ? color : colors.textMuted}
              focused={focused}
              activeBg={colors.infoSoft}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarPillIcon
              name={focused ? 'settings' : 'settings-outline'}
              size={size}
              color={typeof color === 'string' ? color : colors.textMuted}
              focused={focused}
              activeBg={colors.infoSoft}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconPill: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    minWidth: 42,
  },
});
