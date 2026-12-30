import { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { useTheme } from '@/src/context/ThemeContext';

export interface PowergridFieldHubModalProps {
  visible: boolean;
  onClose: () => void;
}

type HubTab = 'towers' | 'voltage' | 'defects' | 'soil';
type TowerKind = 'Suspension' | 'Tension' | 'Terminal';
type TowerFilter = 'ALL' | 'Suspension' | 'Tension';
type DefectCategory = 'CAT-I' | 'CAT-II' | 'CAT-III';

interface TowerCodeItem {
  code: string;
  label: string;
  kind: TowerKind;
  angle: string;
  summary: string;
  fieldTip: string;
}

interface VoltageClassItem {
  key: string;
  voltage: string;
  system: 'HVDC' | 'HVAC';
  color: string;
  bundle: string;
  rowWidth: string;
  safety: string;
}

interface DefectItem {
  id: string;
  title: string;
  category: DefectCategory;
  icon: keyof typeof Ionicons.glyphMap;
  shortNote: string;
  lookFor: string;
  action: string;
  patrolTag: string;
}

interface SoilItem {
  code: string;
  name: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
  meaning: string;
  monsoonCheck: string;
}

const TABS: {
  key: HubTab;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  subtitle: string;
}[] = [
  {
    key: 'towers',
    label: 'Towers',
    icon: 'cellular-outline',
    subtitle: 'Tap or search any tower code to check its role and typical angle.',
  },
  {
    key: 'voltage',
    label: 'Voltage',
    icon: 'flash-outline',
    subtitle: 'Quick guide to conductor bundles, typical RoW width & safety checks.',
  },
  {
    key: 'defects',
    label: 'Defects',
    icon: 'warning-outline',
    subtitle: 'Red / Amber / Green priority guide. Tap any issue for field action.',
  },
  {
    key: 'soil',
    label: 'Soil',
    icon: 'layers-outline',
    subtitle: 'Plain-English foundation codes and what to inspect during monsoon.',
  },
];

const TOWER_CODES: TowerCodeItem[] = [
  {
    code: 'DA',
    label: 'Double Circuit Tangent',
    kind: 'Suspension',
    angle: '0° – 2°',
    summary: 'Standard straight-run tower carrying conductors on hanging suspension strings.',
    fieldTip: 'Check insulator verticality, vibration dampers, and ground-wire clamp on straight spans.',
  },
  {
    code: 'DB',
    label: 'Light Angle Tower',
    kind: 'Tension',
    angle: '2° – 15°',
    summary: 'Used where the line takes a gentle turn. Conductors are held by tension strings with jumpers.',
    fieldTip: 'Inspect jumper clearance to tower body and hardware tightness on both circuits.',
  },
  {
    code: 'DC',
    label: 'Medium Angle Tower',
    kind: 'Tension',
    angle: '15° – 30°',
    summary: 'Stronger tension tower for moderate route bends and heavier mechanical side pull.',
    fieldTip: 'Check cross-arm bracing, tension clamps, and jumper loops for wind swing clearance.',
  },
  {
    code: 'DD',
    label: 'Heavy Angle / Dead-End',
    kind: 'Tension',
    angle: '30° – 60°',
    summary: 'Heavy-duty angle or section tower. Often used near roads, railways, rivers, or substations.',
    fieldTip: 'Verify anti-climbing devices, leg foundations, and jumper sag at high-load bends.',
  },
  {
    code: 'DE',
    label: 'Extra-Heavy Dead-End',
    kind: 'Tension',
    angle: '> 60° / Special',
    summary: 'Used where steep turns, dead-end terminations, or special crossing loads require extra strength.',
    fieldTip: 'Confirm exact designation on the line tower schedule; inspect anchor bolts and coping closely.',
  },
  {
    code: 'DDA',
    label: 'Heavy D/C or M/C Tangent',
    kind: 'Suspension',
    angle: '0° – 2°',
    summary: 'Heavier-series suspension tower (typically 765kV or multi-circuit lines) for straight runs.',
    fieldTip: 'Check long insulator strings, corona rings, and spacer-dampers across sub-conductors.',
  },
  {
    code: 'DDB',
    label: 'Heavy D/C or M/C Light Angle',
    kind: 'Tension',
    angle: '2° – 15° / 30°*',
    summary: 'Heavier-series tension tower for moderate line deviations. Exact angle band varies by project schedule.',
    fieldTip: 'Watch for jumper sway toward lower cross-arms and corona ring alignment.',
  },
  {
    code: 'DDC',
    label: 'Heavy D/C or M/C Heavy Angle',
    kind: 'Tension',
    angle: '30° – 60°*',
    summary: 'Heavier-series angle or dead-end tower built for high line tension and key corridor crossings.',
    fieldTip: 'Check chimney concrete, earthing strip continuity, and bundle jumper spacers.',
  },
  {
    code: 'PA',
    label: 'Special / HVDC Tangent',
    kind: 'Suspension',
    angle: '0° – 2°',
    summary: 'Project-specific suspension tower code (often used in HVDC or special line schedules) for straight runs.',
    fieldTip: 'Always verify project tower schedule; inspect long composite/disc strings and bird guards.',
  },
  {
    code: 'PB',
    label: 'Special / HVDC Tension',
    kind: 'Tension',
    angle: '2° – 30°*',
    summary: 'Project-specific angle / tension tower code used where the line changes direction or needs anchoring.',
    fieldTip: 'Check polarity/circuit identification plates, tension hardware, and earth wire connections.',
  },
  {
    code: 'Gantry',
    label: 'Substation Terminal Gantry',
    kind: 'Terminal',
    angle: 'Dead-End Bay',
    summary: 'Portal steel structure inside the switchyard that lands the incoming or outgoing transmission line.',
    fieldTip: 'Inspect beam clamps, lightning shield wire, insulator cleanliness, and gantry earthing risers.',
  },
];

const VOLTAGE_CLASSES: VoltageClassItem[] = [
  {
    key: 'hvdc800',
    voltage: '±800kV HVDC',
    system: 'HVDC',
    color: '#A855F7',
    bundle: 'Hexa Lapwing / Hexa Zebra (typical)',
    rowWidth: '~69 m (approx.)',
    safety: 'Extreme clearance & static charge hazard. Never approach conductors or DC filter yards without PTW and approved earthing.',
  },
  {
    key: 'ac765',
    voltage: '765kV',
    system: 'HVAC',
    color: '#FF3B30',
    bundle: 'Quad Bersimis / Hexa Zebra (typical)',
    rowWidth: '~64 – 67 m (approx.)',
    safety: 'Very strong induced voltage on nearby parallel metal objects. Use insulated tools, confirm PTW, and earth both ends.',
  },
  {
    key: 'ac400',
    voltage: '400kV',
    system: 'HVAC',
    color: '#007AFF',
    bundle: 'Twin Moose / Quad Moose (typical)',
    rowWidth: '~46 m (approx.)',
    safety: 'Double-check live adjacent circuit before climbing D/C towers. Maintain safe approach distances per SOP.',
  },
  {
    key: 'ac220',
    voltage: '220kV',
    system: 'HVAC',
    color: '#34C759',
    bundle: 'Zebra / Twin Zebra (typical)',
    rowWidth: '~35 m (approx.)',
    safety: 'Verify line isolation and discharge rods before jumper or insulator work. Watch road/power-line crossings.',
  },
  {
    key: 'ac132',
    voltage: '132kV',
    system: 'HVAC',
    color: '#FF9500',
    bundle: 'Panther / Zebra (typical)',
    rowWidth: '~27 m (approx.)',
    safety: 'Never assume a lower-voltage corridor is dead. Confirm local feeder/crossing clearances and proper earthing.',
  },
];

const DEFECT_CATEGORIES: {
  key: DefectCategory;
  title: string;
  timing: string;
  summary: string;
  lightBg: string;
  darkBg: string;
  accentLight: string;
  accentDark: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    key: 'CAT-I',
    title: 'CAT-I',
    timing: 'Urgent',
    summary: 'Safety or tripping risk. Report immediately for urgent action.',
    lightBg: '#FEE2E2',
    darkBg: 'rgba(220, 38, 38, 0.22)',
    accentLight: '#FF3B30',
    accentDark: '#F87171',
    icon: 'alert-circle',
  },
  {
    key: 'CAT-II',
    title: 'CAT-II',
    timing: 'Priority',
    summary: 'Could worsen soon. Plan timely shutdown or corrective work.',
    lightBg: '#FEF3C7',
    darkBg: 'rgba(217, 119, 6, 0.22)',
    accentLight: '#B45309',
    accentDark: '#FBBF24',
    icon: 'time',
  },
  {
    key: 'CAT-III',
    title: 'CAT-III',
    timing: 'Routine',
    summary: 'Low immediate risk. Track in patrol log & attend in routine cycle.',
    lightBg: '#D1FAE5',
    darkBg: 'rgba(5, 150, 105, 0.22)',
    accentLight: '#047857',
    accentDark: '#34D399',
    icon: 'checkmark-circle',
  },
];

const DEFECT_ITEMS: DefectItem[] = [
  {
    id: 'flashover',
    title: 'Flashover / Broken Disc',
    category: 'CAT-I',
    icon: 'flash',
    shortNote: 'Burn marks, shattered porcelain, or damaged polymer shed.',
    lookFor: 'Black soot/tracking marks on insulator strings, missing or cracked discs, melted arcing horns, or corona damage.',
    action: 'Take zoom photo from ground with GPS location. Escalate to Control/TLMC immediately for emergency replacement planning.',
    patrolTag: 'Tripping/Flashover',
  },
  {
    id: 'jumper',
    title: 'Loose Jumper',
    category: 'CAT-I',
    icon: 'link-outline',
    shortNote: 'Unbolted, sagging, or swaying jumper near tower steel.',
    lookFor: 'Open jumper clamp, broken strand near PG/compression clamp, abnormal swing in wind, or overheating/discoloration.',
    action: 'Check clearance visually from a safe angle. Report urgently for thermovision check or shutdown rectification.',
    patrolTag: 'Insulator/Hardware',
  },
  {
    id: 'tree',
    title: 'Tree Growth (RoW)',
    category: 'CAT-II',
    icon: 'leaf',
    shortNote: 'Tall trees or bamboo encroaching under or beside the span.',
    lookFor: 'Branches rising close to bottom conductor, fast-growing bamboo/poplar/eucalyptus, or leaning dead trees along RoW.',
    action: 'Log span & approximate clearance. Schedule trimming promptly. Escalate to CAT-I if very close to live conductor.',
    patrolTag: 'RoW/Tree',
  },
  {
    id: 'foundation-crack',
    title: 'Foundation Crack',
    category: 'CAT-II',
    icon: 'construct',
    shortNote: 'Cracked concrete coping, spalled chimney, or leg exposure.',
    lookFor: 'Deep cracks in coping, exposed rebar, soil washout around chimney, or tilted/settled earth backfill.',
    action: 'Photograph all four legs and note severity. Plan civil repair before heavy rains; escalate if soil scouring is deep.',
    patrolTag: 'Foundation',
  },
  {
    id: 'rust',
    title: 'Rusted Tower Legs',
    category: 'CAT-II',
    icon: 'shield-half-outline',
    shortNote: 'Peeling galvanizing, corrosion, or thinning near ground line.',
    lookFor: 'Heavy brown flaking rust at stub-angle interface, missing bolts, or corroded bracings in wet/industrial belts.',
    action: 'Note leg number (A/B/C/D) and height. Plan cleaning, cold-galvanizing/zinc-rich painting, and bolt replacement.',
    patrolTag: 'Foundation',
  },
  {
    id: 'water-logging',
    title: 'Water Logging',
    category: 'CAT-II',
    icon: 'water-outline',
    shortNote: 'Standing water pooled around tower base or approach road.',
    lookFor: 'Submerged coping top, blocked field drain, ponding after light rain, or soft slush undermining the berm.',
    action: 'Record water depth against stub angle and check drainage path. Flag for pre-monsoon protection or revetment.',
    patrolTag: 'Foundation',
  },
  {
    id: 'bird-nest',
    title: 'Bird Nest',
    category: 'CAT-III',
    icon: 'cloudy-outline',
    shortNote: 'Twigs or debris built on cross-arm or near insulator end.',
    lookFor: 'Dry sticks hanging close to live hardware, bird droppings streaking down insulators, or blocked access ladder.',
    action: 'Note location & circuit. Remove safely during planned outage if near live zone; install bird guards where recurring.',
    patrolTag: 'Insulator/Hardware',
  },
  {
    id: 'danger-plate',
    title: 'Missing Danger Plate',
    category: 'CAT-III',
    icon: 'id-card-outline',
    shortNote: 'Faded, detached, or missing danger/phase/number plate.',
    lookFor: 'Missing red danger warning plate, unreadable tower number plate, or damaged anti-climbing barbed wire.',
    action: 'Add to routine material list so the next maintenance gang replaces plates and restores public safety signage.',
    patrolTag: 'OK',
  },
];

const SOIL_ITEMS: SoilItem[] = [
  {
    code: 'Dry',
    name: 'Normal Dry',
    icon: 'sunny-outline',
    accent: '#FF9500',
    meaning: 'Standard firm, well-drained soil where the groundwater table stays well below foundation level year-round.',
    monsoonCheck: 'Check soil around coping for fresh rainwater gullies, burrowing holes, or farming cuts near tower legs.',
  },
  {
    code: 'Wet',
    name: 'Wet Soil',
    icon: 'rainy-outline',
    accent: '#007AFF',
    meaning: 'Moist soil with a relatively high water table (often in irrigated fields or canal belts) that stays damp for long periods.',
    monsoonCheck: 'Inspect stub-angle coating at soil contact for rust, check coping slope, and watch for soft sunken backfill.',
  },
  {
    code: 'PS',
    name: 'Partially Submerged',
    icon: 'water-outline',
    accent: '#007AFF',
    meaning: 'Lower portion of the tower foundation stays underwater seasonally, such as low-lying fields or floodplains.',
    monsoonCheck: 'Check water mark on chimney, verify coping sits above normal ponding, and inspect earthing riser corrosion.',
  },
  {
    code: 'FS',
    name: 'Fully Submerged',
    icon: 'boat-outline',
    accent: '#007AFF',
    meaning: 'Foundation designed to remain completely submerged in rivers, lakes, reservoirs, or deep seasonal flood zones.',
    monsoonCheck: 'Verify bank revetment/boulder pitching, debris buildup against legs, and any scour around the concrete plinth.',
  },
  {
    code: 'BC',
    name: 'Black Cotton',
    icon: 'grid-outline',
    accent: '#AF52DE',
    meaning: 'Expansive clay soil that swells sharply when wet and shrinks/cracks deeply when dry, pushing on normal footings.',
    monsoonCheck: 'Look for wide ground cracks, tilted or lifted coping, gaps between chimney and soil, and uneven water pooling.',
  },
  {
    code: 'Rocky',
    name: 'Rocky Strata',
    icon: 'cube-outline',
    accent: '#8E8E93',
    meaning: 'Hard or soft rock ground requiring excavation, chiseling, or rock-anchored foundations instead of standard soil pits.',
    monsoonCheck: 'Inspect rock-concrete bond around legs, loose boulders upslope, and rainwater runoff channels eroding the pad.',
  },
  {
    code: 'Pile',
    name: 'Pile Foundation',
    icon: 'arrow-down-circle-outline',
    accent: '#34C759',
    meaning: 'Deep cylindrical concrete shafts driven to reach strong soil/rock beneath weak, marshy, or river-bed layers.',
    monsoonCheck: 'Check pile-cap top for cracks, river-flow scouring under the cap, exposed reinforcement, and protective rip-rap.',
  },
  {
    code: 'DFR',
    name: 'Deep / Fissured Rock*',
    icon: 'layers-outline',
    accent: '#EA580C',
    meaning: 'Special foundation code used in some schedules for fissured/weathered rock or deep rock strata (*confirm on line schedule).',
    monsoonCheck: 'Check drainage away from legs, hairline concrete cracks, spalling, and any loose fractured rock near the base.',
  },
];

export function PowergridFieldHubModal({
  visible,
  onClose,
}: PowergridFieldHubModalProps) {
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState<HubTab>('towers');
  const [towerQuery, setTowerQuery] = useState('');
  const [towerFilter, setTowerFilter] = useState<TowerFilter>('ALL');
  const [defectFilter, setDefectFilter] = useState<DefectCategory | 'ALL'>('ALL');
  const [expandedDefectId, setExpandedDefectId] = useState<string>('flashover');

  const currentTabMeta = useMemo(
    () => TABS.find((t) => t.key === activeTab) ?? TABS[0],
    [activeTab]
  );

  const filteredTowers = useMemo(() => {
    const q = towerQuery.trim().toLowerCase();
    return TOWER_CODES.filter((item) => {
      const matchesFilter = towerFilter === 'ALL' || item.kind === towerFilter;
      if (!matchesFilter) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.kind.toLowerCase().includes(q) ||
        item.angle.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });
  }, [towerQuery, towerFilter]);

  const filteredDefects = useMemo(() => {
    if (defectFilter === 'ALL') return DEFECT_ITEMS;
    return DEFECT_ITEMS.filter((item) => item.category === defectFilter);
  }, [defectFilter]);

  const getTowerBadgeColors = (kind: TowerKind) => {
    if (kind === 'Suspension') {
      return {
        bg: colors.isDark ? 'rgba(2, 132, 199, 0.24)' : '#E0F2FE',
        text: colors.isDark ? '#0A84FF' : '#0369A1',
      };
    }
    if (kind === 'Tension') {
      return {
        bg: colors.isDark ? 'rgba(217, 119, 6, 0.24)' : '#FEF3C7',
        text: colors.isDark ? '#FBBF24' : '#B45309',
      };
    }
    return {
      bg: colors.isDark ? 'rgba(124, 58, 237, 0.24)' : '#EDE9FE',
      text: colors.isDark ? '#C4B5FD' : '#6D28D9',
    };
  };

  const getDefectMeta = (category: DefectCategory) =>
    DEFECT_CATEGORIES.find((c) => c.key === category) ?? DEFECT_CATEGORIES[0];

  const renderTowersTab = () => (
    <View style={styles.sectionGap}>
      <View
        style={[
          styles.searchBox,
          { backgroundColor: colors.bg, borderColor: colors.border },
        ]}
      >
        <Ionicons name="search" size={17} color={colors.textMuted} />
        <TextInput
          value={towerQuery}
          onChangeText={setTowerQuery}
          placeholder="Search code, e.g. DA, DDC, Gantry, 30°..."
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.searchInput, { color: colors.text }]}
        />
        {towerQuery.length > 0 && (
          <TouchableOpacity
            onPress={() => setTowerQuery('')}
            accessibilityLabel="Clear search"
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.filterRow}>
        {(['ALL', 'Suspension', 'Tension'] as TowerFilter[]).map((key) => {
          const active = towerFilter === key;
          return (
            <TouchableOpacity
              key={key}
              onPress={() => setTowerFilter(key)}
              style={[
                styles.filterPill,
                {
                  backgroundColor: active ? colors.primary : colors.bg,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterPillText,
                  { color: active ? colors.primaryText : colors.textSecondary },
                ]}
              >
                {key === 'ALL' ? `All (${TOWER_CODES.length})` : key}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {filteredTowers.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: colors.bg, borderColor: colors.border },
          ]}
        >
          <Ionicons name="search-outline" size={24} color={colors.textMuted} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            No tower code matches "{towerQuery}"
          </Text>
          <Text style={[styles.emptySub, { color: colors.textMuted }]}>
            Try searching DA, DB, DC, DD, DE, DDA, DDB, DDC, PA, PB, or Gantry.
          </Text>
        </View>
      ) : (
        filteredTowers.map((item) => {
          const badge = getTowerBadgeColors(item.kind);
          return (
            <View
              key={item.code}
              style={[
                styles.card,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              <View style={styles.towerHeader}>
                <View
                  style={[
                    styles.codePill,
                    {
                      backgroundColor: colors.isDark ? '#1C1C1E' : '#FFFFFF',
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.codePillText, { color: colors.primary }]}>
                    {item.code}
                  </Text>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    {item.label}
                  </Text>
                  <View style={styles.badgeLine}>
                    <View style={[styles.roleBadge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.roleBadgeText, { color: badge.text }]}>
                        {item.kind === 'Terminal' ? 'Terminal / Gantry' : item.kind}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.angleBadge,
                        { backgroundColor: colors.surfaceAlt },
                      ]}
                    >
                      <Ionicons
                        name="git-branch-outline"
                        size={11}
                        color={colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.angleBadgeText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {item.angle}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>

              <Text style={[styles.cardBody, { color: colors.textSecondary }]}>
                {item.summary}
              </Text>

              <View
                style={[
                  styles.tipStrip,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Ionicons name="eye-outline" size={14} color={colors.primary} />
                <Text style={[styles.tipText, { color: colors.textMuted }]}>
                  {item.fieldTip}
                </Text>
              </View>
            </View>
          );
        })
      )}

      <Text style={[styles.footnote, { color: colors.textMuted }]}>
        * Tower prefixes and angle bands can vary slightly by line design. Always verify against the approved line tower schedule.
      </Text>
    </View>
  );

  const renderVoltageTab = () => (
    <View style={styles.sectionGap}>
      <View
        style={[
          styles.disclaimerCard,
          {
            backgroundColor: colors.warningSoft,
            borderColor: colors.isDark ? 'rgba(251, 191, 36, 0.35)' : '#FF9500',
          },
        ]}
      >
        <Ionicons name="shield-checkmark" size={18} color={colors.warning} />
        <Text style={[styles.disclaimerText, { color: colors.text }]}>
          <Text style={{ fontWeight: '800' }}>Field reference only: </Text>
          Always verify actual clearances, bundles & safety rules against the current approved POWERGRID O&M SOP, PTW limits, and CEA Safety Regulations 2010.
        </Text>
      </View>

      {VOLTAGE_CLASSES.map((item) => (
        <View
          key={item.key}
          style={[
            styles.voltageCard,
            {
              backgroundColor: colors.bg,
              borderColor: colors.border,
              borderLeftColor: item.color,
            },
          ]}
        >
          <View style={styles.voltageTop}>
            <View style={[styles.voltagePill, { backgroundColor: item.color }]}>
              <Ionicons name="flash" size={13} color="#FFFFFF" />
              <Text style={styles.voltagePillText}>{item.voltage}</Text>
            </View>
            <View
              style={[
                styles.systemBadge,
                { backgroundColor: colors.surfaceAlt },
              ]}
            >
              <Text style={[styles.systemBadgeText, { color: colors.textSecondary }]}>
                {item.system}
              </Text>
            </View>
          </View>

          <View style={styles.kvGrid}>
            <View
              style={[
                styles.kvBox,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kvLabel, { color: colors.textMuted }]}>
                TYPICAL BUNDLE
              </Text>
              <Text style={[styles.kvValue, { color: colors.text }]}>
                {item.bundle}
              </Text>
            </View>
            <View
              style={[
                styles.kvBox,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kvLabel, { color: colors.textMuted }]}>
                TYPICAL RoW WIDTH
              </Text>
              <Text style={[styles.kvValue, { color: colors.text }]}>
                {item.rowWidth}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.safetyStrip,
              {
                backgroundColor: colors.isDark
                  ? 'rgba(220, 38, 38, 0.14)'
                  : '#FEF2F2',
                borderColor: colors.isDark
                  ? 'rgba(248, 113, 113, 0.25)'
                  : '#FECACA',
              },
            ]}
          >
            <Ionicons name="warning" size={14} color={colors.danger} />
            <Text style={[styles.safetyText, { color: colors.textSecondary }]}>
              {item.safety}
            </Text>
          </View>
        </View>
      ))}

      <Text style={[styles.footnote, { color: colors.textMuted }]}>
        RoW figures shown are approximate general guidance for standard corridors and vary by tower configuration (S/C, D/C, M/C, monopole).
      </Text>
    </View>
  );

  const renderDefectsTab = () => (
    <View style={styles.sectionGap}>
      <View style={styles.catGrid}>
        {DEFECT_CATEGORIES.map((cat) => {
          const active = defectFilter === cat.key;
          const accent = colors.isDark ? cat.accentDark : cat.accentLight;
          const bg = colors.isDark ? cat.darkBg : cat.lightBg;
          return (
            <TouchableOpacity
              key={cat.key}
              onPress={() => setDefectFilter(active ? 'ALL' : cat.key)}
              activeOpacity={0.85}
              style={[
                styles.catCard,
                {
                  backgroundColor: bg,
                  borderColor: active ? accent : 'transparent',
                },
              ]}
            >
              <View style={styles.catCardTop}>
                <Ionicons name={cat.icon} size={16} color={accent} />
                <Text style={[styles.catTitle, { color: accent }]}>
                  {cat.title}
                </Text>
              </View>
              <Text style={[styles.catTiming, { color: colors.text }]}>
                {cat.timing}
              </Text>
              <Text style={[styles.catDesc, { color: colors.textSecondary }]}>
                {cat.summary}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {defectFilter !== 'ALL' && (
        <TouchableOpacity
          onPress={() => setDefectFilter('ALL')}
          style={[
            styles.clearFilterRow,
            { backgroundColor: colors.bg, borderColor: colors.border },
          ]}
        >
          <Ionicons name="funnel-outline" size={13} color={colors.primary} />
          <Text style={[styles.clearFilterText, { color: colors.textSecondary }]}>
            Showing <Text style={{ fontWeight: '800', color: colors.text }}>{defectFilter}</Text> issues only
          </Text>
          <Text style={[styles.clearLink, { color: colors.primary }]}>Show all</Text>
        </TouchableOpacity>
      )}

      {filteredDefects.map((defect) => {
        const meta = getDefectMeta(defect.category);
        const accent = colors.isDark ? meta.accentDark : meta.accentLight;
        const badgeBg = colors.isDark ? meta.darkBg : meta.lightBg;
        const expanded = expandedDefectId === defect.id;

        return (
          <TouchableOpacity
            key={defect.id}
            activeOpacity={0.88}
            onPress={() => setExpandedDefectId(expanded ? '' : defect.id)}
            style={[
              styles.defectCard,
              {
                backgroundColor: colors.bg,
                borderColor: expanded ? accent : colors.border,
              },
            ]}
          >
            <View style={styles.defectTopRow}>
              <View style={[styles.defectIconWrap, { backgroundColor: badgeBg }]}>
                <Ionicons name={defect.icon} size={18} color={accent} />
              </View>

              <View style={{ flex: 1 }}>
                <View style={styles.defectTitleRow}>
                  <Text style={[styles.cardTitle, { color: colors.text, flexShrink: 1 }]}>
                    {defect.title}
                  </Text>
                  <View style={[styles.catPill, { backgroundColor: badgeBg }]}>
                    <Text style={[styles.catPillText, { color: accent }]}>
                      {defect.category}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.defectShort, { color: colors.textMuted }]}>
                  {defect.shortNote}
                </Text>
              </View>

              <Ionicons
                name={expanded ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.textMuted}
              />
            </View>

            {expanded && (
              <View
                style={[
                  styles.defectDetail,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.detailBlock}>
                  <Text style={[styles.detailLabel, { color: colors.textMuted }]}>
                    WHAT TO LOOK FOR
                  </Text>
                  <Text style={[styles.detailBody, { color: colors.textSecondary }]}>
                    {defect.lookFor}
                  </Text>
                </View>

                <View style={styles.detailBlock}>
                  <Text style={[styles.detailLabel, { color: accent }]}>
                    FIELD ACTION
                  </Text>
                  <Text style={[styles.detailBody, { color: colors.text }]}>
                    {defect.action}
                  </Text>
                </View>

                <View style={styles.patrolTagRow}>
                  <Ionicons name="pricetag-outline" size={12} color={colors.primary} />
                  <Text style={[styles.patrolTagText, { color: colors.textMuted }]}>
                    Suggested Patrol Status:{' '}
                    <Text style={{ fontWeight: '700', color: colors.text }}>
                      {defect.patrolTag}
                    </Text>
                  </Text>
                </View>
              </View>
            )}
          </TouchableOpacity>
        );
      })}

      <Text style={[styles.footnote, { color: colors.textMuted }]}>
        Category can escalate depending on field severity (for example, trees very close to live conductors or severe foundation washout become CAT-I). Follow approved POWERGRID O&M SOP.
      </Text>
    </View>
  );

  const renderSoilTab = () => (
    <View style={styles.sectionGap}>
      {SOIL_ITEMS.map((item) => (
        <View
          key={item.code}
          style={[
            styles.card,
            { backgroundColor: colors.bg, borderColor: colors.border },
          ]}
        >
          <View style={styles.soilTop}>
            <View
              style={[
                styles.soilIconBox,
                {
                  backgroundColor: `${item.accent}${colors.isDark ? '2B' : '18'}`,
                  borderColor: `${item.accent}45`,
                },
              ]}
            >
              <Ionicons name={item.icon} size={18} color={item.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.soilTitleLine}>
                <View
                  style={[
                    styles.soilCodeBadge,
                    { backgroundColor: item.accent },
                  ]}
                >
                  <Text style={styles.soilCodeText}>{item.code}</Text>
                </View>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  {item.name}
                </Text>
              </View>
            </View>
          </View>

          <Text style={[styles.cardBody, { color: colors.textSecondary }]}>
            {item.meaning}
          </Text>

          <View
            style={[
              styles.monsoonStrip,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="rainy-outline" size={14} color={colors.primary} />
            <Text style={[styles.monsoonText, { color: colors.text }]}>
              <Text style={{ fontWeight: '700', color: colors.primary }}>
                Monsoon / Patrol:{' '}
              </Text>
              {item.monsoonCheck}
            </Text>
          </View>
        </View>
      ))}

      <Text style={[styles.footnote, { color: colors.textMuted }]}>
        * Exact foundation naming (especially DFR) can differ between regional line schedules. Always check the tower's approved foundation drawing for repair work.
      </Text>
    </View>
  );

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
            <BrandLogo size={34} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                POWERGRID Field Guide
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Plain-English reference for substation & TLMC crews
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityLabel="Close field guide"
            >
              <Ionicons name="close" size={23} color={colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.segmentedWrap}>
            <View
              style={[
                styles.segmentedTrack,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              {TABS.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    onPress={() => setActiveTab(tab.key)}
                    activeOpacity={0.85}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.segmentBtn,
                      active && {
                        backgroundColor: colors.primary,
                      },
                    ]}
                  >
                    <Ionicons
                      name={tab.icon}
                      size={14}
                      color={active ? colors.primaryText : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.segmentText,
                        { color: active ? colors.primaryText : colors.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.tabSubtitle, { color: colors.textMuted }]}>
              {currentTabMeta.subtitle}
            </Text>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {activeTab === 'towers' && renderTowersTab()}
            {activeTab === 'voltage' && renderVoltageTab()}
            {activeTab === 'defects' && renderDefectsTab()}
            {activeTab === 'soil' && renderSoilTab()}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  dismiss: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    maxHeight: '86%',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4.5,
    borderRadius: 3,
    marginTop: 10,
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  closeBtn: {
    padding: 4,
  },
  segmentedWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 8,
  },
  segmentedTrack: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 3,
    gap: 3,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
  },
  tabSubtitle: {
    fontSize: 12,
    lineHeight: 16,
    paddingHorizontal: 2,
  },
  body: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 26,
  },
  sectionGap: {
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 2,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  filterPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 13,
    gap: 9,
  },
  towerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  codePill: {
    minWidth: 62,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codePillText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  badgeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  roleBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  angleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  angleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardBody: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  tipStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    borderWidth: 1,
    borderRadius: 10,
    borderCurve: 'continuous',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  tipText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 22,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  disclaimerCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    borderWidth: 1,
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 12,
  },
  disclaimerText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  voltageCard: {
    borderWidth: 1,
    borderLeftWidth: 4,
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 13,
    gap: 10,
  },
  voltageTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  voltagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  voltagePillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  systemBadge: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  systemBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  kvGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  kvBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  kvLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  kvValue: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
  safetyStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    borderWidth: 1,
    borderRadius: 10,
    borderCurve: 'continuous',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  safetyText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
  catGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  catCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 10,
    gap: 3,
  },
  catCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  catTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  catTiming: {
    fontSize: 12.5,
    fontWeight: '800',
    marginTop: 1,
  },
  catDesc: {
    fontSize: 10.5,
    lineHeight: 14,
  },
  clearFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 10,
    borderCurve: 'continuous',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  clearFilterText: {
    flex: 1,
    fontSize: 12,
  },
  clearLink: {
    fontSize: 12,
    fontWeight: '800',
  },
  defectCard: {
    borderWidth: 1.2,
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 12,
    gap: 10,
  },
  defectTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  defectIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 16,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  defectTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  catPill: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  catPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  defectShort: {
    fontSize: 11.5,
    lineHeight: 15,
    marginTop: 2,
  },
  defectDetail: {
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 10,
    gap: 8,
  },
  detailBlock: {
    gap: 2,
  },
  detailLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.45,
  },
  detailBody: {
    fontSize: 12,
    lineHeight: 17,
  },
  patrolTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingTop: 2,
  },
  patrolTagText: {
    fontSize: 11.5,
  },
  soilTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  soilIconBox: {
    width: 38,
    height: 38,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soilTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  soilCodeBadge: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  soilCodeText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  monsoonStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    borderWidth: 1,
    borderRadius: 10,
    borderCurve: 'continuous',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  monsoonText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16.5,
  },
  footnote: {
    fontSize: 11,
    lineHeight: 15.5,
    paddingHorizontal: 2,
    paddingTop: 2,
  },
});
