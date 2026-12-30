import { useEffect, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { useTheme } from '@/src/context/ThemeContext';

type GuideTab = 'map' | 'signs' | 'lines' | 'patrol' | 'export';

interface GuideItem {
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  name: string;
  purpose: string;
  tip?: string;
}

interface MapSignItem {
  key: 'tower' | 'angle' | 'substation' | 'crossing' | 'fault' | 'place' | 'corridor';
  name: string;
  shapeLabel: string;
  tint: string;
  meaning: string;
  tip?: string;
}

const TAB_INTROS: Record<GuideTab, string> = {
  map: 'Quick reference for every control on the live satellite map.',
  signs: 'Visual legend explaining every pin, marker shape & line color on the map.',
  lines: 'Import, organize, edit & manage your POWERGRID transmission corridors.',
  patrol: 'Capture field inspection logs and jump back to exact towers offline.',
  export: 'Share clean offline files compatible with Google Earth, My Maps, Sheets & GIS.',
};

const MAP_SIGNS: MapSignItem[] = [
  {
    key: 'tower',
    name: 'Tower Pin',
    shapeLabel: 'Circle',
    tint: '#007AFF',
    meaning: 'Standard suspension or tension tower location along a transmission corridor. Colored to match its parent line voltage.',
    tip: 'Tap any circle to view spans, extension, RL & navigation options.',
  },
  {
    key: 'angle',
    name: 'Angle Point',
    shapeLabel: 'Diamond',
    tint: '#AF52DE',
    meaning: 'Route deviation tower (AP / dead-end / angle tower) where the transmission line changes direction.',
    tip: 'Displays deviation angle & tension type inside the tower sheet.',
  },
  {
    key: 'substation',
    name: 'Substation',
    shapeLabel: 'Square',
    tint: '#1C1C1E',
    meaning: 'Terminal substation gantry or switchyard (End-A / End-B) anchoring one end of a transmission line.',
  },
  {
    key: 'crossing',
    name: 'Crossing Warning',
    shapeLabel: 'Triangle',
    tint: '#FF9500',
    meaning: 'Special clearance crossing point such as NH/Highway, Railway track, River, Canal, Forest, or another power line.',
  },
  {
    key: 'fault',
    name: 'Fault Pin',
    shapeLabel: 'Red Bolt',
    tint: '#FF3B30',
    meaning: 'Pinpointed TWFL / relay fault spot or active Tripping/Flashover patrol alert between two adjacent towers.',
    tip: 'Use the Fault tool on the map to locate a fault by km from End-A or End-B.',
  },
  {
    key: 'place',
    name: 'Saved Place',
    shapeLabel: 'Amber Bookmark',
    tint: '#FF9500',
    meaning: 'Your personal offline bookmark such as a jeep approach road, substation gate, material yard, or observation point.',
  },
  {
    key: 'corridor',
    name: 'Corridor Path',
    shapeLabel: 'Colored Line',
    tint: '#007AFF',
    meaning: 'Connected polyline joining consecutive towers from End-A to End-B. Line color indicates the voltage class (customizable per line).',
  },
];

const VOLTAGE_SWATCHES = [
  { label: 'HVDC', color: '#A855F7' },
  { label: '765kV', color: '#FF3B30' },
  { label: '400kV', color: '#007AFF' },
  { label: '220kV', color: '#34C759' },
  { label: '132kV', color: '#FF9500' },
];

const GUIDE_SECTIONS: Record<Exclude<GuideTab, 'signs'>, GuideItem[]> = {
  map: [
    {
      icon: 'search',
      tint: '#007AFF',
      name: 'Search Bar (Top)',
      purpose: 'Find any tower by Loc No. (e.g. "42/0", "AP-12"), line name, or pasted "lat, lng" coordinates offline.',
    },
    {
      icon: 'layers',
      tint: '#007AFF',
      name: 'Layers Button (Top Right)',
      purpose: 'Turn individual lines ON/OFF, filter by voltage (765kV / 400kV / 220kV / 132kV), or toggle Towers / Paths / Substations / Crossings.',
    },
    {
      icon: 'add-circle',
      tint: '#34C759',
      name: 'Add Tower (Survey Mode)',
      purpose: 'Tap anywhere on the satellite map (or press "My GPS") to add a new tower, create a new line, or insert a tower between existing locations.',
      tip: 'Spans (m) and chainage (km) recalculate automatically.',
    },
    {
      icon: 'flash',
      tint: '#FF3B30',
      name: 'Fault (TWFL Locator)',
      purpose: 'Enter relay/TWFL fault distance in km from End-A or End-B to pinpoint the exact span between two towers and navigate directly to them.',
    },
    {
      icon: 'pin',
      tint: '#34C759',
      name: 'Nearest Tower',
      purpose: 'Uses your live GPS to find and open the closest tower across all visible lines with exact distance.',
    },
    {
      icon: 'locate',
      tint: '#007AFF',
      name: 'My GPS',
      purpose: 'Centers the map on your current phone GPS position.',
    },
    {
      icon: 'analytics-outline',
      tint: '#30B0C7',
      name: 'Measure Ruler',
      purpose: 'Tap the map or snap to towers to measure total distance, last span length, compass bearing (°), and polygon area (m² / ha / acres).',
    },
    {
      icon: 'add-circle-outline',
      tint: '#636366',
      name: 'Crosshair (Center Target)',
      purpose: 'Shows a fixed center target with live Decimal Degrees (DD) & DMS coordinates, copy button, and free Elevation / RL lookup.',
    },
    {
      icon: 'bookmark',
      tint: '#FF9500',
      name: 'My Places (Bookmarks)',
      purpose: 'Save, edit, navigate to, and delete custom pins like jeep approach roads, substation gates, material yards, or fault spots.',
    },
    {
      icon: 'globe-outline',
      tint: '#007AFF',
      name: 'Map Style',
      purpose: 'Switch between Hybrid (Satellite + Labels), Satellite, Terrain (contours), and Street Map.',
    },
    {
      icon: 'cube-outline',
      tint: '#AF52DE',
      name: '2D / 3D Tilt & North Reset',
      purpose: 'Tilt the map to 55° 3D view (in APK build) or tap Compass to snap map rotation back to 0° North.',
    },
    {
      icon: 'scan',
      tint: '#007AFF',
      name: 'Fit (Bottom Left)',
      purpose: 'Zooms out/in automatically so every visible transmission line fits cleanly on screen.',
    },
  ],
  lines: [
    {
      icon: 'folder-open',
      tint: '#007AFF',
      name: 'Pick .kml / .kmz Files',
      purpose: 'Import one or 15+ Google Earth files at once from Downloads, WhatsApp Documents, or Drive (100% offline).',
    },
    {
      icon: 'scan-outline',
      tint: '#007AFF',
      name: 'Scan Folder',
      purpose: 'Choose a folder once to auto-import every .kml and .kmz inside it.',
    },
    {
      icon: 'list-outline',
      tint: '#AF52DE',
      name: 'Towers (Per-Line Manager)',
      purpose: 'Open the full tower list for a line to add, insert between towers, edit, reorder (Up/Down), reverse End-A/End-B, natural sort, or bulk delete.',
    },
    {
      icon: 'create-outline',
      tint: '#636366',
      name: 'Edit Line',
      purpose: 'Customize line name, voltage class, circuit type (S/C, D/C, M/C, LILO), End-A/End-B names, and line color (including custom HEX).',
    },
    {
      icon: 'swap-horizontal-outline',
      tint: '#FF9500',
      name: 'Replace File',
      purpose: 'Overwrite an existing line with an updated .kml / .kmz file while keeping its place in your list.',
    },
    {
      icon: 'checkbox-outline',
      tint: '#FF3B30',
      name: 'Manage / Bulk Select',
      purpose: 'Select multiple lines to Hide, Show, Export together, or Delete in one tap.',
    },
  ],
  patrol: [
    {
      icon: 'add-circle-outline',
      tint: '#34C759',
      name: '+ Add Patrol Log',
      purpose: 'Record a field inspection (OK, Tripping/Flashover, RoW/Tree, Foundation, Insulator, Crossing) directly without hunting on the map.',
    },
    {
      icon: 'create-outline',
      tint: '#007AFF',
      name: 'Edit / Delete Log',
      purpose: 'Update status or remark on any saved entry, delete a single entry, or clear all logs in the active filter.',
    },
    {
      icon: 'locate-outline',
      tint: '#007AFF',
      name: 'Locate on Map',
      purpose: 'Jumps back to the exact tower on the Map tab and opens its specification sheet.',
    },
    {
      icon: 'share-outline',
      tint: '#34C759',
      name: 'Export CSV / Share',
      purpose: 'Share a single tower report on WhatsApp or export patrol logs to Excel / Google Sheets.',
    },
  ],
  export: [
    {
      icon: 'archive-outline',
      tint: '#34C759',
      name: '.KMZ (Recommended)',
      purpose: 'Compressed Google Earth archive (doc.kml). Smallest size, styled icons & paths. Opens directly in Google Earth Mobile/Pro & My Maps.',
    },
    {
      icon: 'globe-outline',
      tint: '#007AFF',
      name: '.KML (Google Earth 2.2)',
      purpose: 'Standard XML with optional HTML spec tables, ExtendedData & custom label styles. Opens in Google Earth, My Maps, QGIS & ArcGIS.',
    },
    {
      icon: 'code-slash-outline',
      tint: '#AF52DE',
      name: '.GeoJSON (Web GIS)',
      purpose: 'RFC 7946 format for Google Earth Web, Google Maps Platform, geojson.io, QGIS & ArcGIS.',
    },
    {
      icon: 'compass-outline',
      tint: '#FF9500',
      name: '.GPX (GPS Devices)',
      purpose: 'Waypoints + route tracks for Google Earth Pro, Garmin, OsmAnd & Locus Map.',
    },
    {
      icon: 'grid-outline',
      tint: '#007AFF',
      name: '.CSV (Google My Maps / Sheets)',
      purpose: 'Direct spreadsheet with Name, Latitude, Longitude & all specs. Import right into Google My Maps, Google Sheets or Excel.',
    },
    {
      icon: 'cloud-offline-outline',
      tint: '#636366',
      name: '.JSON (Full Backup)',
      purpose: 'Saves every line, tower, patrol log, saved place & earth Ω reading offline.',
    },
  ],
};

interface HelpGuideModalProps {
  visible: boolean;
  onClose: () => void;
  initialTab?: GuideTab;
}

export function HelpGuideModal({
  visible,
  onClose,
  initialTab = 'map',
}: HelpGuideModalProps) {
  const { colors } = useTheme();
  const [tab, setTab] = useState<GuideTab>(initialTab);

  useEffect(() => {
    if (visible) {
      setTab(initialTab);
    }
  }, [visible, initialTab]);

  const renderSymbolGlyph = (key: MapSignItem['key']) => {
    switch (key) {
      case 'tower':
        return (
          <View style={styles.glyphCanvas}>
            <View
              style={[
                styles.glyphCircle,
                { backgroundColor: '#007AFF', borderColor: '#FFFFFF' },
              ]}
            >
              <View style={styles.glyphCircleCore} />
            </View>
          </View>
        );
      case 'angle':
        return (
          <View style={styles.glyphCanvas}>
            <View
              style={[
                styles.glyphDiamond,
                { backgroundColor: '#AF52DE', borderColor: '#FFFFFF' },
              ]}
            />
          </View>
        );
      case 'substation':
        return (
          <View style={styles.glyphCanvas}>
            <View
              style={[
                styles.glyphSquare,
                { backgroundColor: '#1C1C1E', borderColor: '#FDE047' },
              ]}
            >
              <Ionicons name="business" size={11} color="#FFFFFF" />
            </View>
          </View>
        );
      case 'crossing':
        return (
          <View style={styles.glyphCanvas}>
            <View style={styles.glyphTriangleOuter}>
              <View style={styles.glyphTriangleInner} />
              <Text style={styles.glyphTriangleBang}>!</Text>
            </View>
          </View>
        );
      case 'fault':
        return (
          <View style={styles.glyphCanvas}>
            <View
              style={[
                styles.glyphBadge,
                { backgroundColor: '#FF3B30', borderColor: '#FFFFFF' },
              ]}
            >
              <Ionicons name="flash" size={14} color="#FFFFFF" />
            </View>
          </View>
        );
      case 'place':
        return (
          <View style={styles.glyphCanvas}>
            <View
              style={[
                styles.glyphBadge,
                { backgroundColor: '#FF9500', borderColor: '#FFFFFF' },
              ]}
            >
              <Ionicons name="bookmark" size={13} color="#FFFFFF" />
            </View>
          </View>
        );
      case 'corridor':
        return (
          <View style={styles.glyphCanvas}>
            <View style={styles.glyphLineWrap}>
              <View style={[styles.glyphLineEnd, { backgroundColor: '#007AFF' }]} />
              <View style={[styles.glyphLineBar, { backgroundColor: '#007AFF' }]} />
              <View style={[styles.glyphLineEnd, { backgroundColor: '#007AFF' }]} />
            </View>
          </View>
        );
    }
  };

  const tabItem = (key: GuideTab, label: string, icon: keyof typeof Ionicons.glyphMap) => {
    const active = tab === key;
    return (
      <TouchableOpacity
        key={key}
        onPress={() => setTab(key)}
        style={[
          styles.tab,
          {
            backgroundColor: active ? colors.primary : colors.bg,
            borderColor: active ? colors.primary : colors.border,
          },
        ]}
      >
        <Ionicons
          name={icon}
          size={14}
          color={active ? colors.primaryText : colors.textSecondary}
        />
        <Text
          style={[
            styles.tabText,
            { color: active ? colors.primaryText : colors.text },
          ]}
        >
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <TouchableOpacity style={styles.dismiss} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <GlassGrabber />
          <View style={[styles.header, { borderBottomColor: colors.separator }]}>
            <BrandLogo size={38} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>Button Guide & Help</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Controls, map symbols & offline tips for GridTrace
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabScroll}
            contentContainerStyle={styles.tabRow}
          >
            {tabItem('map', 'Map Buttons', 'map')}
            {tabItem('signs', 'Map Signs', 'shapes')}
            {tabItem('lines', 'Lines & Towers', 'git-branch')}
            {tabItem('patrol', 'Patrol Logs', 'clipboard')}
            {tabItem('export', 'Export Formats', 'download')}
          </ScrollView>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            <View
              style={[
                styles.introBanner,
                { backgroundColor: colors.infoSoft, borderColor: `${colors.primary}33` },
              ]}
            >
              <Ionicons name="information-circle" size={16} color={colors.primary} />
              <Text style={[styles.introText, { color: colors.textSecondary }]}>
                {TAB_INTROS[tab]}
              </Text>
            </View>

            {tab === 'signs' ? (
              <>
                {MAP_SIGNS.map((sign) => (
                  <View
                    key={sign.key}
                    style={[
                      styles.signCard,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <View
                      style={[
                        styles.signPreviewBox,
                        {
                          backgroundColor: colors.surfaceAlt,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      {renderSymbolGlyph(sign.key)}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.signHeaderRow}>
                        <Text style={[styles.itemName, { color: colors.text }]}>
                          {sign.name}
                        </Text>
                        <View
                          style={[
                            styles.shapePill,
                            { backgroundColor: `${sign.tint}20` },
                          ]}
                        >
                          <Text
                            style={[
                              styles.shapePillText,
                              {
                                color:
                                  sign.key === 'substation' && colors.isDark
                                    ? '#E5E5EA'
                                    : sign.tint,
                              },
                            ]}
                          >
                            {sign.shapeLabel}
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.itemDesc, { color: colors.textSecondary }]}>
                        {sign.meaning}
                      </Text>
                      {sign.key === 'corridor' && (
                        <View style={styles.swatchRow}>
                          {VOLTAGE_SWATCHES.map((vs) => (
                            <View
                              key={vs.label}
                              style={[
                                styles.swatchChip,
                                {
                                  backgroundColor: colors.surface,
                                  borderColor: colors.border,
                                },
                              ]}
                            >
                              <View
                                style={[styles.swatchLine, { backgroundColor: vs.color }]}
                              />
                              <Text style={[styles.swatchText, { color: colors.text }]}>
                                {vs.label}
                              </Text>
                            </View>
                          ))}
                        </View>
                      )}
                      {sign.tip && (
                        <Text style={[styles.itemTip, { color: colors.primary }]}>
                          Tip: {sign.tip}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </>
            ) : (
              GUIDE_SECTIONS[tab].map((item) => (
                <View
                  key={item.name}
                  style={[
                    styles.itemCard,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.itemIcon, { backgroundColor: `${item.tint}22` }]}>
                    <Ionicons name={item.icon} size={20} color={item.tint} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemName, { color: colors.text }]}>{item.name}</Text>
                    <Text style={[styles.itemDesc, { color: colors.textSecondary }]}>
                      {item.purpose}
                    </Text>
                    {item.tip && (
                      <Text style={[styles.itemTip, { color: colors.primary }]}>
                        Tip: {item.tip}
                      </Text>
                    )}
                  </View>
                </View>
              ))
            )}
          </ScrollView>

          <View
            style={[
              styles.footer,
              { backgroundColor: colors.surface, borderTopColor: colors.border },
            ]}
          >
            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.88}
              style={[styles.doneBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.doneText, { color: colors.primaryText }]}>Got It</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  handle: { width: 36, height: 4.5, borderRadius: 3, alignSelf: 'center', marginTop: 10 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 18, fontWeight: '900' },
  subtitle: { fontSize: 12, fontWeight: '600', marginTop: 1 },
  closeBtn: { padding: 6 },
  tabScroll: { maxHeight: 50, marginTop: 8, marginBottom: 4 },
  tabRow: { paddingHorizontal: 16, gap: 7, alignItems: 'center' },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 999,
    borderWidth: 1,
  },
  tabText: { fontSize: 12, fontWeight: '800' },
  body: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 16, gap: 9 },
  introBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  introText: { flex: 1, fontSize: 11.5, fontWeight: '600', lineHeight: 16 },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 12,
  },
  itemIcon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  signCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 12,
  },
  signPreviewBox: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  signHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  shapePill: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 999 },
  shapePillText: { fontSize: 10, fontWeight: '800' },
  glyphCanvas: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  glyphCircle: {
    width: 22,
    height: 22,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphCircleCore: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  glyphDiamond: {
    width: 18,
    height: 18,
    borderRadius: 3,
    borderWidth: 2.5,
    transform: [{ rotate: '45deg' }],
  },
  glyphSquare: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphTriangleOuter: {
    width: 26,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphTriangleInner: {
    width: 0,
    height: 0,
    borderLeftWidth: 12,
    borderRightWidth: 12,
    borderBottomWidth: 21,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#FF9500',
  },
  glyphTriangleBang: {
    position: 'absolute',
    bottom: 2,
    fontSize: 12,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  glyphBadge: {
    width: 24,
    height: 24,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphLineWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 30,
  },
  glyphLineEnd: { width: 6, height: 6, borderRadius: 3 },
  glyphLineBar: { flex: 1, height: 4 },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 7,
  },
  swatchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  swatchLine: { width: 10, height: 3.5, borderRadius: 2 },
  swatchText: { fontSize: 10, fontWeight: '800' },
  itemName: { fontSize: 14, fontWeight: '800' },
  itemDesc: { fontSize: 12.5, lineHeight: 18, marginTop: 3 },
  itemTip: { fontSize: 11.5, fontWeight: '700', marginTop: 5 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  doneBtn: {
    height: 46,
    borderRadius: 16,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: { fontSize: 15, fontWeight: '900' },
});
