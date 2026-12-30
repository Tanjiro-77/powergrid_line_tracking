import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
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
  GlassSegmentedControl,
  GlassSeparator,
  IosIconTile,
} from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { ExportModal } from '@/src/components/ExportModal';
import { showGridToast } from '@/src/components/GridToast';
import { HelpGuideModal } from '@/src/components/HelpGuideModal';
import { WelcomeTourModal } from '@/src/components/WelcomeTourModal';
import { AppLanguage } from '@/src/constants/i18n';
import { ThemeMode } from '@/src/constants/theme';
import { useGrid } from '@/src/context/GridContext';
import { getUiStrings } from '@/src/constants/i18n';
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';
import { simpleHashPin } from '@/src/components/AppPinLockModal';
import { clearAllAppData, deleteSampleLines, getSetting, setSetting } from '@/src/db/database';
import { MapLayerType } from '@/src/types/grid';
import type { ExportFormat, LabelStyle } from '@/src/utils/exporters';
import { pickAndRestoreBackupJson } from '@/src/utils/importer';

type IoniconName = keyof typeof Ionicons.glyphMap;

const GPS_ZOOM_OPTIONS = [
  { value: 16, label: '16x' },
  { value: 17, label: '17x' },
  { value: 17.5, label: '17.5x' },
  { value: 18, label: '18x' },
  { value: 19, label: '19x' },
];

const EXPORT_FORMAT_OPTIONS: { key: ExportFormat; label: string }[] = [
  { key: 'kmz', label: '.KMZ' },
  { key: 'kml', label: '.KML' },
  { key: 'geojson', label: '.GeoJSON' },
  { key: 'gpx', label: '.GPX' },
  { key: 'csv_towers', label: '.CSV' },
];

const LABEL_EXAMPLES: Record<LabelStyle, string> = {
  full: 'Loc 10/0 (DA +6 m)',
  loc_type: 'Loc 10/0 (DA)',
  loc_only: 'Loc 10/0',
};

function IosGroup({
  header,
  footer,
  children,
}: {
  header: string;
  footer?: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.group}>
      <Text style={[styles.groupHeader, { color: colors.textMuted }]}>{header}</Text>
      <View
        style={[
          styles.groupCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
            borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
          },
        ]}
      >
        {children}
      </View>
      {footer ? (
        <Text style={[styles.groupFooter, { color: colors.textMuted }]}>{footer}</Text>
      ) : null}
    </View>
  );
}

function IosToggleRow({
  icon,
  iconBg,
  label,
  value,
  onValueChange,
}: {
  icon: IoniconName;
  iconBg: string;
  label: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <IosIconTile icon={icon} bg={iconBg} size={29} iconSize={16} />
      <Text style={[styles.rowLabel, { color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{
          false: colors.isDark ? 'rgba(120, 120, 128, 0.36)' : 'rgba(120, 120, 128, 0.22)',
          true: '#34C759',
        }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

function IosNavRow({
  icon,
  iconBg,
  label,
  valueText,
  onPress,
  danger = false,
  busy = false,
}: {
  icon: IoniconName;
  iconBg: string;
  label: string;
  valueText?: string;
  onPress: () => void;
  danger?: boolean;
  busy?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [
        styles.row,
        pressed && {
          backgroundColor: colors.isDark
            ? 'rgba(255, 255, 255, 0.06)'
            : 'rgba(0, 0, 0, 0.04)',
        },
      ]}
    >
      <IosIconTile icon={icon} bg={iconBg} size={29} iconSize={16} />
      <Text
        style={[
          styles.rowLabel,
          { color: danger ? colors.danger : colors.text },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {valueText ? (
        <Text style={[styles.rowValue, { color: colors.textMuted }]} numberOfLines={1}>
          {valueText}
        </Text>
      ) : null}
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Ionicons
          name="chevron-forward"
          size={17}
          color={danger ? colors.danger : colors.textMuted}
          style={{ opacity: 0.7 }}
        />
      )}
    </Pressable>
  );
}

export default function SettingsScreen() {
  const { colors, mode, setMode } = useTheme();
  const { settings, updateSetting, resetSettings } = useSettings();
  const t = getUiStrings(settings.language);
  const { lines, refreshLines } = useGrid();

  const [tourVisible, setTourVisible] = useState(false);
  const [helpVisible, setHelpVisible] = useState(false);
  const [aboutVisible, setAboutVisible] = useState(false);
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [hasPin, setHasPin] = useState(false);

  useEffect(() => {
    getSetting('gridtrace_app_pin_v1')
      .then((v) => setHasPin(Boolean(v && v.trim())))
      .catch(() => {});
  }, []);
  const [exportVisible, setExportVisible] = useState(false);
  const [restoring, setRestoring] = useState(false);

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
    Alert.alert(
      'Remove Sample Lines?',
      'Only built-in demo/sample lines will be deleted. Your imported lines, patrol logs, and saved places remain untouched.',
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

  const formatLabel =
    settings.defaultExportFormat === 'csv_towers'
      ? '.CSV'
      : `.${settings.defaultExportFormat.toUpperCase()}`;

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.bg }]}
    >
      <AppleLargeHeader
        title={t.settingsTitle}
        subtitle={t.settingsSub}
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
        <GlassScreenEnter triggerKey="settings-ios">
          {/* Apple ID-style Profile Banner */}
          <Pressable
            onPress={() => setAboutVisible(true)}
            style={({ pressed }) => [
              styles.profileCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
              },
              pressed && { opacity: 0.85 },
            ]}
          >
            <BrandLogo size={54} radius={14} />
            <View style={styles.profileInfo}>
              <Text style={[styles.profileTitle, { color: colors.text }]} numberOfLines={1}>
                GridTrace
              </Text>
              <Text
                style={[styles.profileSub, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {stats.lineCount} {stats.lineCount === 1 ? 'line' : 'lines'} ·{' '}
                {stats.towerCount.toLocaleString()} {stats.towerCount === 1 ? 'tower' : 'towers'}
              </Text>
              <Text style={[styles.profileCaption, { color: colors.textMuted }]} numberOfLines={1}>
                Offline GIS · 100% Free · No Ads
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={19}
              color={colors.textMuted}
              style={{ opacity: 0.7 }}
            />
          </Pressable>

          {/* Appearance */}
          <IosGroup
            header="APPEARANCE"
            footer="Use Light mode under bright sunlight and Dark mode for night patrols."
          >
            <View style={styles.controlBlock}>
              <GlassSegmentedControl<ThemeMode>
                value={mode}
                onChange={(next) => {
                  setMode(next);
                  showGridToast(`Theme: ${next}`, 'info', 1400);
                }}
                options={[
                  { key: 'light', label: 'Light', icon: 'sunny' },
                  { key: 'dark', label: 'Dark', icon: 'moon' },
                  { key: 'system', label: 'Auto', icon: 'phone-portrait-outline' },
                ]}
                style={styles.inlineSegment}
              />
            </View>
          </IosGroup>

          {/* Map & GPS */}
          <IosGroup
            header="MAP & GPS"
            footer="18x uses Esri's maximum crisp satellite resolution in rural India with zero blank tiles."
          >
            <View style={styles.controlBlock}>
              <View style={styles.controlLabelRow}>
                <IosIconTile icon="locate" bg="#007AFF" size={26} iconSize={14} />
                <Text style={[styles.controlLabel, { color: colors.text }]}>
                  My GPS Zoom
                </Text>
                <Text style={[styles.controlValue, { color: colors.primary }]}>
                  {settings.gpsZoomLevel}x
                </Text>
              </View>
              <View style={styles.zoomPillRow}>
                {GPS_ZOOM_OPTIONS.map((opt) => {
                  const active = Math.abs(settings.gpsZoomLevel - opt.value) < 0.05;
                  return (
                    <TouchableOpacity
                      key={opt.label}
                      activeOpacity={0.75}
                      onPress={() => {
                        updateSetting('gpsZoomLevel', opt.value);
                        showGridToast(`GPS zoom: ${opt.label}`, 'success', 1400);
                      }}
                      style={[
                        styles.zoomPill,
                        {
                          backgroundColor: active
                            ? colors.primary
                            : colors.isDark
                              ? 'rgba(118,118,128,0.24)'
                              : 'rgba(118,118,128,0.12)',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.zoomPillText,
                          { color: active ? '#FFFFFF' : colors.text },
                        ]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <GlassSeparator insetLeft={16} />

            <View style={styles.controlBlock}>
              <View style={styles.controlLabelRow}>
                <IosIconTile icon="map" bg="#34C759" size={26} iconSize={14} />
                <Text style={[styles.controlLabel, { color: colors.text }]}>
                  Default Map Style
                </Text>
              </View>
              <GlassSegmentedControl<MapLayerType>
                value={settings.defaultMapType}
                onChange={(next) => {
                  updateSetting('defaultMapType', next);
                  showGridToast(`Default map: ${next}`, 'info', 1400);
                }}
                options={[
                  { key: 'HYBRID', label: 'Hybrid' },
                  { key: 'SATELLITE', label: 'Sat' },
                  { key: 'TERRAIN', label: 'Topo' },
                  { key: 'NORMAL', label: 'Map' },
                ]}
                style={styles.inlineSegment}
              />
            </View>

            <GlassSeparator insetLeft={56} />
            <IosToggleRow
              icon="speedometer"
              iconBg="#30B0C7"
              label="Smooth 60-FPS Lite Mode"
              value={settings.liteMapMode}
              onValueChange={(v) => updateSetting('liteMapMode', v)}
            />
            <GlassSeparator insetLeft={56} />
            <IosToggleRow
              icon="pricetag"
              iconBg="#5856D6"
              label="Show Tower Labels"
              value={settings.showTowerLabels}
              onValueChange={(v) => updateSetting('showTowerLabels', v)}
            />
            <GlassSeparator insetLeft={56} />
            <IosToggleRow
              icon="add-circle"
              iconBg="#AF52DE"
              label="Crosshair on Launch"
              value={settings.showCrosshairDefault}
              onValueChange={(v) => updateSetting('showCrosshairDefault', v)}
            />
          </IosGroup>

          {/* Field Workflow */}
          <IosGroup
            header="FIELD WORKFLOW"
            footer="Proximity radar vibrates when approaching a tower or crossing during patrol."
          >
            <IosToggleRow
              icon="flash"
              iconBg="#FF9500"
              label="Simple Add-Tower Form"
              value={settings.simpleAddTower}
              onValueChange={(v) => updateSetting('simpleAddTower', v)}
            />
            <GlassSeparator insetLeft={56} />
            <IosToggleRow
              icon="bulb"
              iconBg="#FFCC00"
              label="On-Screen Helper Tips"
              value={settings.keepScreenSimple}
              onValueChange={(v) => updateSetting('keepScreenSimple', v)}
            />
            <GlassSeparator insetLeft={56} />
            <IosToggleRow
              icon="radio"
              iconBg="#34C759"
              label="Proximity Radar"
              value={settings.proximityRadarEnabled}
              onValueChange={(v) => updateSetting('proximityRadarEnabled', v)}
            />
            {settings.proximityRadarEnabled && (
              <>
                <GlassSeparator insetLeft={16} />
                <View style={styles.controlBlock}>
                  <GlassSegmentedControl<string>
                    value={String(settings.proximityRadiusM)}
                    onChange={(next) => updateSetting('proximityRadiusM', Number(next))}
                    options={[
                      { key: '50', label: '50 m' },
                      { key: '100', label: '100 m' },
                      { key: '200', label: '200 m' },
                    ]}
                    style={styles.inlineSegment}
                  />
                </View>
              </>
            )}
            <GlassSeparator insetLeft={16} />
            <View style={styles.controlBlock}>
              <View style={styles.controlLabelRow}>
                <IosIconTile icon="language" bg="#007AFF" size={26} iconSize={14} />
                <Text style={[styles.controlLabel, { color: colors.text }]}>
                  App Language
                </Text>
              </View>
              <GlassSegmentedControl<AppLanguage>
                value={settings.language}
                onChange={(next) => {
                  updateSetting('language', next);
                  showGridToast(`Language updated`, 'success', 1300);
                }}
                options={[
                  { key: 'en', label: 'English' },
                  { key: 'hinglish', label: 'Hinglish' },
                  { key: 'hi', label: 'हिंदी' },
                ]}
                style={styles.inlineSegment}
              />
            </View>
          </IosGroup>

          {/* Export Defaults */}
          <IosGroup
            header="EXPORT DEFAULTS"
            footer={`Label preview: ${LABEL_EXAMPLES[settings.defaultLabelStyle]}`}
          >
            <View style={styles.controlBlock}>
              <View style={styles.controlLabelRow}>
                <IosIconTile icon="download" bg="#007AFF" size={26} iconSize={14} />
                <Text style={[styles.controlLabel, { color: colors.text }]}>
                  Default Format
                </Text>
                <Text style={[styles.controlValue, { color: colors.primary }]}>
                  {formatLabel}
                </Text>
              </View>
              <View style={styles.formatRow}>
                {EXPORT_FORMAT_OPTIONS.map((opt) => {
                  const active = settings.defaultExportFormat === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      activeOpacity={0.75}
                      onPress={() => {
                        updateSetting('defaultExportFormat', opt.key);
                        showGridToast(`Default: ${opt.label}`, 'info', 1400);
                      }}
                      style={[
                        styles.formatChip,
                        {
                          backgroundColor: active
                            ? colors.primary
                            : colors.isDark
                              ? 'rgba(118,118,128,0.24)'
                              : 'rgba(118,118,128,0.12)',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.formatChipText,
                          { color: active ? '#FFFFFF' : colors.text },
                        ]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            <GlassSeparator insetLeft={16} />
            <View style={styles.controlBlock}>
              <GlassSegmentedControl<LabelStyle>
                value={settings.defaultLabelStyle}
                onChange={(next) => updateSetting('defaultLabelStyle', next)}
                options={[
                  { key: 'full', label: 'Full' },
                  { key: 'loc_type', label: 'Loc + Type' },
                  { key: 'loc_only', label: 'Loc Only' },
                ]}
                style={styles.inlineSegment}
              />
            </View>
          </IosGroup>

          {/* Help & Info */}
          <IosGroup header="HELP & INFORMATION">
            <IosNavRow
              icon="compass"
              iconBg="#007AFF"
              label="Welcome Tour"
              onPress={() => setTourVisible(true)}
            />
            <GlassSeparator insetLeft={56} />
            <IosNavRow
              icon="book"
              iconBg="#34C759"
              label="Button Guide & Map Signs"
              onPress={() => setHelpVisible(true)}
            />
            <GlassSeparator insetLeft={56} />
            <IosNavRow
              icon="share"
              iconBg="#5856D6"
              label="Open Export Studio"
              valueText={formatLabel}
              onPress={() => setExportVisible(true)}
            />
            <GlassSeparator insetLeft={56} />
            <IosNavRow
              icon="information-circle"
              iconBg="#8E8E93"
              label="About GridTrace"
              onPress={() => setAboutVisible(true)}
            />
          </IosGroup>

          {/* Data & Backup */}
          <IosGroup
            header="DATA & BACKUP"
            footer="All settings and corridors stay stored offline on this device."
          >
            <IosNavRow
              icon="cloud-upload"
              iconBg="#34C759"
              label="Merge JSON Backup"
              onPress={handleMergeBackup}
              busy={restoring}
            />
            <GlassSeparator insetLeft={56} />
            <IosNavRow
              icon="refresh"
              iconBg="#FF9500"
              label="Reset Settings"
              onPress={handleResetSettings}
            />
            <GlassSeparator insetLeft={56} />
            <IosNavRow
              icon="flask"
              iconBg="#FF6B35"
              label="Remove Sample Lines"
              valueText={stats.sampleCount > 0 ? String(stats.sampleCount) : 'None'}
              onPress={handleRemoveSamples}
            />
            <GlassSeparator insetLeft={56} />
            <IosNavRow
              icon="lock-closed"
              iconBg="#5856D6"
              label="App PIN Lock"
              valueText={hasPin ? 'Enabled' : 'Off'}
              onPress={() => {
                if (hasPin) {
                  Alert.alert('App PIN Lock', 'Disable the 4-digit startup PIN lock?', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Change PIN',
                      onPress: () => {
                        setPinInput('');
                        setPinModalVisible(true);
                      },
                    },
                    {
                      text: 'Turn Off',
                      style: 'destructive',
                      onPress: async () => {
                        await setSetting('gridtrace_app_pin_v1', '');
                        setHasPin(false);
                        showGridToast('PIN lock disabled', 'success');
                      },
                    },
                  ]);
                } else {
                  setPinInput('');
                  setPinModalVisible(true);
                }
              }}
            />
            <GlassSeparator insetLeft={56} />
            <IosNavRow
              icon="trash"
              iconBg="#FF3B30"
              label="Clear All App Data"
              onPress={handleClearAllData}
              danger
            />
          </IosGroup>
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

      <Modal
        visible={pinModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPinModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: colors.surface, borderRadius: 20, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>
              Set 4-Digit App PIN
            </Text>
            <Text style={{ fontSize: 12.5, color: colors.textMuted }}>
              Protects line records, PTW permits & contacts locally on startup.
            </Text>
            <TextInput
              value={pinInput}
              onChangeText={(txt) => setPinInput(txt.replace(/[^0-9]/g, '').slice(0, 4))}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              placeholder="Enter 4 digits"
              placeholderTextColor={colors.textMuted}
              style={{
                height: 46,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.bg,
                color: colors.text,
                fontSize: 20,
                fontWeight: '800',
                textAlign: 'center',
                letterSpacing: 10,
              }}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                onPress={() => setPinModalVisible(false)}
                style={{ flex: 1, height: 42, borderRadius: 12, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ fontWeight: '700', color: colors.text }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  if (pinInput.length !== 4) {
                    Alert.alert('4 Digits Required', 'Enter exactly 4 numeric digits.');
                    return;
                  }
                  await setSetting('gridtrace_app_pin_v1', simpleHashPin(pinInput));
                  setHasPin(true);
                  setPinModalVisible(false);
                  showGridToast('4-digit PIN lock enabled', 'success');
                }}
                style={{ flex: 1, height: 42, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ fontWeight: '800', color: '#FFFFFF' }}>Save PIN</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 32,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  profileTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  profileSub: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  profileCaption: {
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 1,
  },
  group: {
    marginBottom: 20,
  },
  groupHeader: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.45,
    paddingHorizontal: 14,
    marginBottom: 6,
  },
  groupCard: {
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  groupFooter: {
    fontSize: 12,
    lineHeight: 16,
    paddingHorizontal: 14,
    marginTop: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  rowLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  rowValue: {
    fontSize: 14,
    fontWeight: '500',
    marginRight: 2,
  },
  controlBlock: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 9,
  },
  controlLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  controlLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  controlValue: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  inlineSegment: {
    marginHorizontal: 0,
    marginBottom: 0,
  },
  zoomPillRow: {
    flexDirection: 'row',
    gap: 6,
  },
  zoomPill: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomPillText: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  formatRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  formatChip: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  formatChipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
