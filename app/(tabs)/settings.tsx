import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AboutModal } from '@/src/components/AboutModal';
import {
  AppleLargeHeader,
  GlassIconButton,
  GlassScreenEnter,
  IosIconTile,
} from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { ExportModal } from '@/src/components/ExportModal';
import { showGridToast } from '@/src/components/GridToast';
import { HelpGuideModal } from '@/src/components/HelpGuideModal';
import { WelcomeTourModal } from '@/src/components/WelcomeTourModal';
import { AppLanguage, getUiStrings } from '@/src/constants/i18n';
import { ThemeMode } from '@/src/constants/theme';
import { useGrid } from '@/src/context/GridContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';
import { clearAllAppData, deleteSampleLines } from '@/src/db/database';
import { MapLayerType } from '@/src/types/grid';
import type { ExportFormat, LabelStyle } from '@/src/utils/exporters';
import { pickAndRestoreBackupJson } from '@/src/utils/importer';

const LANG_OPTIONS: { key: AppLanguage; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'hinglish', label: 'Hinglish' },
  { key: 'hi', label: 'हिंदी' },
];
const RADIUS_OPTIONS = [50, 100, 200];

type IoniconName = keyof typeof Ionicons.glyphMap;

const THEME_OPTIONS: { key: ThemeMode; label: string; icon: IoniconName }[] = [
  { key: 'light', label: 'Light', icon: 'sunny' },
  { key: 'dark', label: 'Dark', icon: 'moon' },
  { key: 'system', label: 'System', icon: 'phone-portrait-outline' },
];

const GPS_ZOOM_OPTIONS: { value: number; label: string; sub: string; isDefault?: boolean }[] = [
  { value: 16, label: '16x', sub: 'Area' },
  { value: 17, label: '17x', sub: 'Street' },
  { value: 17.5, label: '17.5x', sub: 'Closer' },
  { value: 18, label: '18x', sub: 'Sharp Max', isDefault: true },
  { value: 19, label: '19x', sub: 'Tower' },
];

const MAP_STYLE_OPTIONS: { key: MapLayerType; label: string; icon: IoniconName }[] = [
  { key: 'HYBRID', label: 'Hybrid', icon: 'layers-outline' },
  { key: 'SATELLITE', label: 'Sat', icon: 'planet-outline' },
  { key: 'TERRAIN', label: 'Terrain', icon: 'triangle-outline' },
  { key: 'NORMAL', label: 'Map', icon: 'map-outline' },
];

const EXPORT_FORMAT_OPTIONS: { key: ExportFormat; label: string }[] = [
  { key: 'kmz', label: '.KMZ' },
  { key: 'kml', label: '.KML' },
  { key: 'geojson', label: '.GeoJSON' },
  { key: 'gpx', label: '.GPX' },
  { key: 'csv_towers', label: '.CSV' },
];

const LABEL_STYLE_OPTIONS: { key: LabelStyle; label: string; example: string }[] = [
  { key: 'full', label: 'Full', example: 'Loc 10/0 (DA +6 m)' },
  { key: 'loc_type', label: 'Loc + Type', example: 'Loc 10/0 (DA)' },
  { key: 'loc_only', label: 'Loc Only', example: 'Loc 10/0' },
];

interface SectionCardProps {
  number: string;
  title: string;
  icon: IoniconName;
  tint: string;
  children: React.ReactNode;
}

function SectionCard({ number, title, icon, tint, children }: SectionCardProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionWrap}>
      <View style={styles.sectionHeader}>
        <IosIconTile icon={icon} bg={tint} size={24} iconSize={13} />
        <Text style={[styles.sectionTitle, { color: colors.textMuted }]} numberOfLines={1}>
          {number} {title.toUpperCase()}
        </Text>
      </View>
      <View
        style={[
          styles.sectionCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
            borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
          },
        ]}
      >
        <View style={styles.sectionBody}>{children}</View>
      </View>
    </View>
  );
}

interface ToggleRowProps {
  icon: IoniconName;
  tint: string;
  label: string;
  description: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
  showDivider?: boolean;
}

function ToggleRow({
  icon,
  tint,
  label,
  description,
  value,
  onValueChange,
  showDivider = false,
}: ToggleRowProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.toggleRow,
        showDivider && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          paddingTop: 12,
          marginTop: 4,
        },
      ]}
    >
      <View style={[styles.rowIconBadge, { backgroundColor: `${tint}18` }]}>
        <Ionicons name={icon} size={16} color={tint} />
      </View>
      <View style={styles.rowTextWrap}>
        <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.rowDesc, { color: colors.textMuted }]}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{
          false: colors.isDark ? '#334155' : '#CBD5E1',
          true: colors.primary,
        }}
        thumbColor="#FFFFFF"
        ios_backgroundColor={colors.isDark ? '#334155' : '#CBD5E1'}
      />
    </View>
  );
}

interface ActionRowProps {
  icon: IoniconName;
  tint: string;
  label: string;
  description: string;
  onPress: () => void;
  danger?: boolean;
  busy?: boolean;
  showDivider?: boolean;
}

function ActionRow({
  icon,
  tint,
  label,
  description,
  onPress,
  danger = false,
  busy = false,
  showDivider = false,
}: ActionRowProps) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={busy}
      activeOpacity={0.75}
      style={[
        styles.actionRow,
        showDivider && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          paddingTop: 12,
          marginTop: 4,
        },
        danger && {
          backgroundColor: colors.dangerSoft,
          borderColor: `${colors.danger}55`,
          borderWidth: 1,
          borderRadius: 16,
          paddingHorizontal: 11,
          paddingVertical: 10,
          marginTop: showDivider ? 8 : 2,
          borderTopWidth: 1,
          borderTopColor: `${colors.danger}55`,
        },
      ]}
    >
      <View
        style={[
          styles.rowIconBadge,
          { backgroundColor: danger ? `${colors.danger}24` : `${tint}1A` },
        ]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={danger ? colors.danger : tint} />
        ) : (
          <Ionicons name={icon} size={17} color={danger ? colors.danger : tint} />
        )}
      </View>
      <View style={styles.rowTextWrap}>
        <Text
          style={[styles.rowLabel, { color: danger ? colors.danger : colors.text }]}
          numberOfLines={1}
        >
          {label}
        </Text>
        <Text
          style={[
            styles.rowDesc,
            { color: danger ? colors.textSecondary : colors.textMuted },
          ]}
        >
          {description}
        </Text>
      </View>
      <Ionicons
        name="chevron-forward"
        size={17}
        color={danger ? colors.danger : colors.textMuted}
      />
    </TouchableOpacity>
  );
}

export default function SettingsScreen() {
  const { colors, mode, setMode } = useTheme();
  const { settings, updateSetting, resetSettings } = useSettings();
  const { lines, refreshLines } = useGrid();

  const [tourVisible, setTourVisible] = useState(false);
  const [helpVisible, setHelpVisible] = useState(false);
  const [aboutVisible, setAboutVisible] = useState(false);
  const [exportVisible, setExportVisible] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const t = getUiStrings(settings.language);

  const stats = useMemo(() => {
    let totalTowers = 0;
    let sampleCount = 0;
    for (const line of lines) {
      totalTowers += line.towerCount || 0;
      if (line.isSample) sampleCount += 1;
    }
    return {
      lineCount: lines.length,
      towerCount: totalTowers,
      sampleCount,
    };
  }, [lines]);

  const activeLabelExample =
    LABEL_STYLE_OPTIONS.find((o) => o.key === settings.defaultLabelStyle)?.example ??
    'Loc 10/0 (DA +6 m)';

  const handleMergeBackup = async () => {
    setRestoring(true);
    try {
      const res = await pickAndRestoreBackupJson('merge');
      if (!res) return;
      await refreshLines();
      showGridToast(
        `Merged ${res.linesRestored} lines & ${res.towersRestored} towers`,
        'success'
      );
    } catch (err: any) {
      Alert.alert('Restore Failed', err?.message || 'Could not read that JSON backup file.');
    } finally {
      setRestoring(false);
    }
  };

  const handleResetSettings = () => {
    Alert.alert(
      'Reset Settings to Default?',
      'GPS zoom (18x sharp max), Hybrid map, Simple Field Mode, and export defaults will be restored. Your saved lines and towers are NOT affected.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset Settings',
          onPress: () => {
            resetSettings();
            showGridToast('Settings reset to defaults', 'info');
          },
        },
      ]
    );
  };

  const handleRemoveSamples = () => {
    if (stats.sampleCount === 0) {
      showGridToast('No sample lines found', 'info');
      return;
    }
    Alert.alert(
      'Remove Sample Lines?',
      `Delete ${stats.sampleCount} built-in sample ${stats.sampleCount === 1 ? 'line' : 'lines'}? Your imported and field-created lines will stay safe.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove Samples',
          style: 'destructive',
          onPress: async () => {
            try {
              const removed = await deleteSampleLines();
              await refreshLines();
              showGridToast(
                removed > 0
                  ? `Removed ${removed} sample ${removed === 1 ? 'line' : 'lines'}`
                  : 'No sample lines found',
                removed > 0 ? 'success' : 'info'
              );
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Could not remove sample lines.');
            }
          },
        },
      ]
    );
  };

  const handleClearAllData = () => {
    Alert.alert(
      'Clear All App Data?',
      'This permanently deletes every line, tower, patrol log, saved place, and earth resistance reading stored on this device. Export a JSON backup first if you need a copy.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Everything',
          style: 'destructive',
          onPress: async () => {
            try {
              await clearAllAppData();
              await refreshLines();
              showGridToast('All offline app data cleared', 'warning');
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Could not clear app data.');
            }
          },
        },
      ]
    );
  };

  const pillBorder = colors.isDark ? 'rgba(148, 163, 184, 0.24)' : colors.border;

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.bg }]}
    >
      <AppleLargeHeader
        title="Settings"
        subtitle="Maps, GPS & offline preferences"
        leading={<BrandLogo size={36} />}
        trailing={
          <GlassIconButton
            icon="information-circle-outline"
            onPress={() => setAboutVisible(true)}
            accessibilityLabel="About GridTrace"
          />
        }
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <GlassScreenEnter triggerKey="settings-body">
        {/* Compact Branded Hero Card */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.isDark ? 'rgba(56, 189, 248, 0.34)' : '#BAE6FD',
            },
          ]}
        >
          <BrandLogo size={42} halo />
          <View style={styles.heroInfo}>
            <Text style={[styles.heroTitle, { color: colors.text }]} numberOfLines={1}>
              GridTrace Offline GIS
            </Text>
            <Text style={[styles.heroStats, { color: colors.textSecondary }]} numberOfLines={1}>
              {stats.lineCount} {stats.lineCount === 1 ? 'line' : 'lines'} ·{' '}
              {stats.towerCount.toLocaleString()} {stats.towerCount === 1 ? 'tower' : 'towers'}
            </Text>
            <View style={[styles.heroBadge, { backgroundColor: colors.successSoft }]}>
              <Ionicons name="shield-checkmark" size={11} color={colors.success} />
              <Text style={[styles.heroBadgeText, { color: colors.success }]}>
                100% Free · Zero Ads
              </Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={() => setAboutVisible(true)}
            activeOpacity={0.8}
            style={[
              styles.heroAboutBtn,
              { backgroundColor: colors.infoSoft, borderColor: `${colors.primary}44` },
            ]}
          >
            <Ionicons name="information-circle-outline" size={16} color={colors.primary} />
            <Text style={[styles.heroAboutText, { color: colors.primary }]}>About</Text>
          </TouchableOpacity>
        </View>

        {/* 1. Appearance */}
        <SectionCard number="1." title="Appearance" icon="color-palette-outline" tint={colors.primary}>
          <Text style={[styles.fieldHint, { color: colors.textMuted }]}>
            Choose a bright screen for sunny field work or dark mode for night patrols.
          </Text>
          <View style={styles.pillRow}>
            {THEME_OPTIONS.map((opt) => {
              const active = mode === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => {
                    setMode(opt.key);
                    showGridToast(`Theme set to ${opt.label}`, 'info', 1600);
                  }}
                  activeOpacity={0.8}
                  style={[
                    styles.equalPill,
                    {
                      backgroundColor: active ? colors.primary : colors.bg,
                      borderColor: active ? colors.primary : pillBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={15}
                    color={active ? colors.primaryText : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.pillText,
                      { color: active ? colors.primaryText : colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </SectionCard>

        {/* 2. GPS & Map Zoom */}
        <SectionCard
          number="2."
          title="GPS & Map Zoom"
          icon="locate-outline"
          tint={colors.isDark ? '#34D399' : '#059669'}
        >
          <View style={styles.subLabelRow}>
            <Text style={[styles.subLabel, { color: colors.text }]}>My GPS Zoom Level</Text>
            <View style={[styles.valueChip, { backgroundColor: colors.infoSoft }]}>
              <Text style={[styles.valueChipText, { color: colors.primary }]}>
                {settings.gpsZoomLevel}x
              </Text>
            </View>
          </View>
          <Text style={[styles.fieldHint, { color: colors.textMuted }]}>
            How close the map zooms when you tap My GPS.
          </Text>
          <View style={styles.zoomGrid}>
            {GPS_ZOOM_OPTIONS.map((opt) => {
              const active = Math.abs(settings.gpsZoomLevel - opt.value) < 0.05;
              return (
                <TouchableOpacity
                  key={opt.label}
                  onPress={() => {
                    updateSetting('gpsZoomLevel', opt.value);
                    showGridToast(`My GPS zoom: ${opt.label} (${opt.sub})`, 'success', 1700);
                  }}
                  activeOpacity={0.8}
                  style={[
                    styles.zoomPill,
                    {
                      backgroundColor: active ? colors.primary : colors.bg,
                      borderColor: active ? colors.primary : pillBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.zoomValue,
                      { color: active ? colors.primaryText : colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {opt.label}
                  </Text>
                  <Text
                    style={[
                      styles.zoomSub,
                      { color: active ? colors.primaryText : colors.textMuted },
                    ]}
                    numberOfLines={1}
                  >
                    {opt.sub}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <Text style={[styles.subLabel, { color: colors.text }]}>Default Map Style</Text>
          <View style={styles.pillRow}>
            {MAP_STYLE_OPTIONS.map((opt) => {
              const active = settings.defaultMapType === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => {
                    updateSetting('defaultMapType', opt.key);
                    showGridToast(`Default map: ${opt.label}`, 'info', 1600);
                  }}
                  activeOpacity={0.8}
                  style={[
                    styles.equalPill,
                    styles.compactPill,
                    {
                      backgroundColor: active ? colors.primary : colors.bg,
                      borderColor: active ? colors.primary : pillBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={13}
                    color={active ? colors.primaryText : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.pillTextCompact,
                      { color: active ? colors.primaryText : colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <ToggleRow
            icon="speedometer-outline"
            tint={colors.isDark ? '#34D399' : '#059669'}
            label="Smooth 60-FPS Lite Mode"
            description="Limits simultaneous pins & segments for zero lag on mid-range phones."
            value={settings.liteMapMode}
            onValueChange={(v) => updateSetting('liteMapMode', v)}
          />
          <ToggleRow
            icon="pricetag-outline"
            tint={colors.primary}
            label="Show Tower Labels"
            description="Display Loc numbers over tower pins on the map."
            value={settings.showTowerLabels}
            onValueChange={(v) => updateSetting('showTowerLabels', v)}
            showDivider
          />
          <ToggleRow
            icon="add-circle-outline"
            tint={colors.isDark ? '#A78BFA' : '#7C3AED'}
            label="Show Crosshair on Start"
            description="Show the center DD/DMS target automatically when the app launches."
            value={settings.showCrosshairDefault}
            onValueChange={(v) => updateSetting('showCrosshairDefault', v)}
            showDivider
          />
        </SectionCard>

        {/* 3. Simple Field Mode */}
        <SectionCard
          number="3."
          title="Simple Field Mode"
          icon="sparkles-outline"
          tint={colors.isDark ? '#A78BFA' : '#7C3AED'}
        >
          <ToggleRow
            icon="flash-outline"
            tint={colors.isDark ? '#A78BFA' : '#7C3AED'}
            label="Simple Add-Tower Form"
            description="Fast 3-tap Add Tower screen. Turn OFF to always show all engineering fields."
            value={settings.simpleAddTower}
            onValueChange={(v) => updateSetting('simpleAddTower', v)}
          />
          <ToggleRow
            icon="bulb-outline"
            tint={colors.isDark ? '#FBBF24' : '#D97706'}
            label="Ultra-Simple Mode Tips"
            description="Keep button labels and on-screen guidance plain and easy to read."
            value={settings.keepScreenSimple}
            onValueChange={(v) => updateSetting('keepScreenSimple', v)}
            showDivider
          />

          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <Text style={[styles.subLabel, { color: colors.text }]}>
            App Language ({t.settingsTitle})
          </Text>
          <View style={styles.pillRow}>
            {LANG_OPTIONS.map((opt) => {
              const active = settings.language === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => {
                    updateSetting('language', opt.key);
                    showGridToast(`Language: ${opt.label}`, 'success', 1500);
                  }}
                  style={[
                    styles.equalPill,
                    {
                      backgroundColor: active ? colors.primary : colors.bg,
                      borderColor: active ? colors.primary : pillBorder,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '800',
                      color: active ? colors.primaryText : colors.text,
                    }}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <ToggleRow
            icon="radio-outline"
            tint={colors.isDark ? '#34D399' : '#059669'}
            label="Live Proximity Radar"
            description="Vibrate & show toast when you walk/drive near a tower or crossing."
            value={settings.proximityRadarEnabled}
            onValueChange={(v) => updateSetting('proximityRadarEnabled', v)}
          />
          {settings.proximityRadarEnabled && (
            <View style={[styles.pillRow, { marginTop: 8 }]}>
              {RADIUS_OPTIONS.map((r) => {
                const active = settings.proximityRadiusM === r;
                return (
                  <TouchableOpacity
                    key={r}
                    onPress={() => updateSetting('proximityRadiusM', r)}
                    style={[
                      styles.equalPill,
                      {
                        backgroundColor: active ? '#059669' : colors.bg,
                        borderColor: active ? '#059669' : pillBorder,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: '800',
                        color: active ? '#FFFFFF' : colors.text,
                      }}
                    >
                      {r} m
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

        </SectionCard>

        {/* 4. Default Export Preferences */}
        <SectionCard
          number="4."
          title="Default Export Preferences"
          icon="download-outline"
          tint={colors.isDark ? '#60A5FA' : '#2563EB'}
        >
          <Text style={[styles.subLabel, { color: colors.text }]}>Default File Format</Text>
          <View style={styles.wrapPillRow}>
            {EXPORT_FORMAT_OPTIONS.map((opt) => {
              const active = settings.defaultExportFormat === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => {
                    updateSetting('defaultExportFormat', opt.key);
                    showGridToast(`Default export: ${opt.label}`, 'info', 1600);
                  }}
                  activeOpacity={0.8}
                  style={[
                    styles.formatPill,
                    {
                      backgroundColor: active ? colors.primary : colors.bg,
                      borderColor: active ? colors.primary : pillBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillTextCompact,
                      { color: active ? colors.primaryText : colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <Text style={[styles.subLabel, { color: colors.text }]}>Default Tower Label Style</Text>
          <View style={styles.pillRow}>
            {LABEL_STYLE_OPTIONS.map((opt) => {
              const active = settings.defaultLabelStyle === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => updateSetting('defaultLabelStyle', opt.key)}
                  activeOpacity={0.8}
                  style={[
                    styles.equalPill,
                    styles.compactPill,
                    {
                      backgroundColor: active ? colors.primary : colors.bg,
                      borderColor: active ? colors.primary : pillBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillTextCompact,
                      { color: active ? colors.primaryText : colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View
            style={[
              styles.previewStrip,
              { backgroundColor: colors.bg, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.previewTag, { color: colors.textMuted }]}>Preview:</Text>
            <Text style={[styles.previewText, { color: colors.primary }]} numberOfLines={1}>
              {activeLabelExample}
            </Text>
          </View>
        </SectionCard>

        {/* 5. Help, Tour & About */}
        <SectionCard
          number="5."
          title="Help, Tour & About"
          icon="help-circle-outline"
          tint={colors.isDark ? '#FBBF24' : '#D97706'}
        >
          <ActionRow
            icon="compass-outline"
            tint={colors.primary}
            label="Welcome Tour"
            description="Quick 4-slide walkthrough of GridTrace features."
            onPress={() => setTourVisible(true)}
          />
          <ActionRow
            icon="book-outline"
            tint={colors.isDark ? '#34D399' : '#059669'}
            label="Button Guide & Map Signs"
            description="Plain reference for every pin shape, symbol & control."
            onPress={() => setHelpVisible(true)}
            showDivider
          />
          <ActionRow
            icon="share-outline"
            tint={colors.isDark ? '#60A5FA' : '#2563EB'}
            label="Open Export Studio"
            description={`Export as ${settings.defaultExportFormat === 'csv_towers' ? '.CSV' : `.${settings.defaultExportFormat.toUpperCase()}`} or full backup.`}
            onPress={() => setExportVisible(true)}
            showDivider
          />
          <ActionRow
            icon="information-circle-outline"
            tint={colors.isDark ? '#A78BFA' : '#7C3AED'}
            label="About GridTrace"
            description="App info, creator profile, tech stack & feedback."
            onPress={() => setAboutVisible(true)}
            showDivider
          />
        </SectionCard>

        {/* 6. Backup & Data Safety */}
        <SectionCard
          number="6."
          title="Backup & Data Safety"
          icon="shield-checkmark-outline"
          tint={colors.isDark ? '#F87171' : '#DC2626'}
        >
          <ActionRow
            icon="cloud-upload-outline"
            tint={colors.isDark ? '#34D399' : '#059669'}
            label="Merge JSON Backup"
            description="Add lines, towers & logs from a .json backup without losing existing data."
            onPress={handleMergeBackup}
            busy={restoring}
          />
          <ActionRow
            icon="refresh-outline"
            tint={colors.isDark ? '#FBBF24' : '#D97706'}
            label="Reset Settings to Default"
            description="Restores zoom, map & mode toggles. Keeps all saved data safe."
            onPress={handleResetSettings}
            showDivider
          />
          <ActionRow
            icon="trash-bin-outline"
            tint={colors.isDark ? '#F87171' : '#DC2626'}
            label="Remove Sample Lines Only"
            description={
              stats.sampleCount > 0
                ? `Delete ${stats.sampleCount} demo ${stats.sampleCount === 1 ? 'line' : 'lines'} while keeping your own records.`
                : 'No sample lines are currently loaded.'
            }
            onPress={handleRemoveSamples}
            showDivider
          />
          <ActionRow
            icon="warning-outline"
            tint={colors.danger}
            label="Clear All App Data"
            description="Permanently erase all lines, towers, patrol logs & saved places."
            onPress={handleClearAllData}
            danger
            showDivider
          />
        </SectionCard>

        <Text style={[styles.footerNote, { color: colors.textMuted }]}>
          All settings save automatically offline on this device.
        </Text>
        </GlassScreenEnter>
      </ScrollView>

      {/* Modals */}
      <WelcomeTourModal visible={tourVisible} onClose={() => setTourVisible(false)} />
      <HelpGuideModal visible={helpVisible} onClose={() => setHelpVisible(false)} />
      <AboutModal
        visible={aboutVisible}
        onClose={() => setAboutVisible(false)}
        onOpenTour={() => {
          setAboutVisible(false);
          setTourVisible(true);
        }}
        onOpenGuide={() => {
          setAboutVisible(false);
          setHelpVisible(true);
        }}
      />
      <ExportModal
        visible={exportVisible}
        onClose={() => setExportVisible(false)}
        lines={lines}
        initialFormat={settings.defaultExportFormat}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 28,
    gap: 12,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  heroInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  heroTitle: {
    fontSize: 15.5,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  heroStats: {
    fontSize: 12,
    fontWeight: '700',
  },
  heroBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    marginTop: 4,
  },
  heroBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  heroAboutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
  },
  heroAboutText: {
    fontSize: 12,
    fontWeight: '800',
  },
  sectionWrap: {
    gap: 6,
  },
  sectionCard: {
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    padding: 14,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 6,
  },
  sectionIconBox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionNumber: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  sectionBody: {
    gap: 8,
  },
  subLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '800',
  },
  valueChip: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  valueChipText: {
    fontSize: 11,
    fontWeight: '900',
  },
  fieldHint: {
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 2,
  },
  wrapPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 2,
  },
  equalPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  compactPill: {
    height: 36,
    paddingHorizontal: 6,
    gap: 4,
  },
  formatPill: {
    paddingHorizontal: 11,
    height: 36,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  pillTextCompact: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  zoomGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  zoomPill: {
    flexGrow: 1,
    flexBasis: '17%',
    minWidth: 56,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  zoomValue: {
    fontSize: 12.5,
    fontWeight: '900',
  },
  zoomSub: {
    fontSize: 9.5,
    fontWeight: '700',
    marginTop: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 2,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 3,
  },
  rowIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  rowLabel: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  rowDesc: {
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 15.5,
    marginTop: 1,
  },
  previewStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 2,
  },
  previewTag: {
    fontSize: 11,
    fontWeight: '700',
  },
  previewText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '800',
  },
  footerNote: {
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
});
