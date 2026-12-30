import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandLogo } from '@/src/components/BrandLogo';
import { showGridAlert } from '@/src/components/GridAlert';
import { useTheme } from '@/src/context/ThemeContext';

export interface AboutModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenTour?: () => void;
  onOpenGuide?: () => void;
}

const APP_VERSION = Constants.expoConfig?.version ?? '1.1.0';
const SUPPORT_EMAIL = 'arnavkhari.77@gmail.com';
const GITHUB_URL = 'https://github.com/Tanjiro-77';
const MAX_CHROME_FONT_SCALE = 1.25;
const MONO_FONT = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const DEV_PHOTO = require('../../assets/developer-photo.jpg');
const PG_EMBLEM = require('../../assets/logos/powergrid-emblem.png');

interface PillarItem {
  key: string;
  title: string;
  subtitle: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  colorDark: string;
  colorLight: string;
  detail: string;
}

const PILLARS: PillarItem[] = [
  {
    key: 'powergrid',
    title: 'POWERGRID',
    subtitle: 'EHV Field-Ready',
    icon: 'flash',
    colorDark: '#FBBF24',
    colorLight: '#FF9500',
    detail:
      'Purpose-built for HVDC, 765kV, 400kV, 220kV, and 132kV transmission corridors—tower patrolling, fault distance lookup, angle points, crossings, earth resistance logs, and substation anchors.',
  },
  {
    key: 'offline',
    title: 'Offline GIS',
    subtitle: '100% On-Device',
    icon: 'cloud-offline',
    colorDark: '#38BDF8',
    colorLight: '#007AFF',
    detail:
      'Every corridor, tower coordinate, patrol history, saved place, and survey record lives locally in SQLite. Search instantly in remote agricultural belts with zero network signal or API keys.',
  },
  {
    key: 'exports',
    title: '6 Exports',
    subtitle: 'Google Earth Pro',
    icon: 'share-social',
    colorDark: '#34D399',
    colorLight: '#34C759',
    detail:
      'Export styled KMZ, KML 2.2, GeoJSON, GPX, Tower CSV spreadsheets, and full JSON backups with HTML spec tables, ExtendedData, circuit paths, boundaries, and patrol observations.',
  },
  {
    key: 'privacy',
    title: 'Zero Lock-In',
    subtitle: 'Free & Private',
    icon: 'lock-closed',
    colorDark: '#A78BFA',
    colorLight: '#AF52DE',
    detail:
      'No accounts, no cloud subscriptions, no pop-up ads, and no telemetry trackers. Your corridor KMLs and patrolling records never leave your phone unless you choose to export them.',
  },
];

interface TechItem {
  id: string;
  name: string;
  role: string;
  note: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  colorDark: string;
  colorLight: string;
}

const TECH_STACK: TechItem[] = [
  {
    id: 'rn',
    name: 'React Native 0.88',
    role: 'Fabric Native UI',
    note: 'Smooth 60fps gestures, native-driver animations, and low-memory rendering tuned for everyday field phones.',
    icon: 'logo-react',
    colorDark: '#38BDF8',
    colorLight: '#007AFF',
  },
  {
    id: 'expo',
    name: 'Expo SDK 58',
    role: 'Device APIs',
    note: 'Native GPS location, document picker for KML/KMZ import, clipboard, file sharing, and safe-area edge-to-edge layouts.',
    icon: 'layers',
    colorDark: '#A78BFA',
    colorLight: '#AF52DE',
  },
  {
    id: 'maplibre',
    name: 'MapLibre v11',
    role: 'Vector & Satellite Map',
    note: 'Hardware-accelerated GIS map engine rendering Satellite, Hybrid, and Terrain layers with crisp voltage-coded pins up to Zoom 21.',
    icon: 'map',
    colorDark: '#34D399',
    colorLight: '#34C759',
  },
  {
    id: 'sqlite',
    name: 'SQLite Local DB',
    role: 'Zero-Lag Storage',
    note: 'Persistent on-device relational database indexing lines, towers, patrol logs, saved places, earth readings, and preferences.',
    icon: 'server',
    colorDark: '#FBBF24',
    colorLight: '#FF9500',
  },
  {
    id: 'dem',
    name: 'Open-Meteo DEM',
    role: 'Elevation Lookup',
    note: 'Keyless digital elevation model queries for tower RL estimates and span sag/clearance field verification when online.',
    icon: 'trending-up',
    colorDark: '#60A5FA',
    colorLight: '#007AFF',
  },
  {
    id: 'formats',
    name: 'KML / KMZ / GPX / GeoJSON',
    role: 'Open GIS Standards',
    note: 'Built-in XML & JSZip parser/writer supporting round-trip imports and exports with Google Earth, My Maps, QGIS, and Excel.',
    icon: 'document-text',
    colorDark: '#F87171',
    colorLight: '#FF3B30',
  },
];

const FEEDBACK_CATS = [
  'Bug Report',
  'UI Polish',
  'POWERGRID Feature',
  'Export Format',
  'Performance',
];

export const AboutModal: React.FC<AboutModalProps> = ({
  visible,
  onClose,
  onOpenTour,
  onOpenGuide,
}) => {
  const { colors } = useTheme();
  const isDark = colors.isDark;
  const insets = useSafeAreaInsets();

  const [activePillarKey, setActivePillarKey] = useState(PILLARS[0].key);
  const [activeTechId, setActiveTechId] = useState(TECH_STACK[0].id);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [feedbackCat, setFeedbackCat] = useState('POWERGRID Feature');
  const [feedbackNote, setFeedbackNote] = useState('');

  const pulse = useRef(new Animated.Value(1)).current;
  const eggCount = useRef(0);

  useEffect(() => {
    if (!visible) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.3,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, visible]);

  const activePillar = PILLARS.find((p) => p.key === activePillarKey) ?? PILLARS[0];
  const activePillarColor = isDark ? activePillar.colorDark : activePillar.colorLight;

  const activeTech = TECH_STACK.find((t) => t.id === activeTechId) ?? TECH_STACK[0];
  const activeTechColor = isDark ? activeTech.colorDark : activeTech.colorLight;

  const accentSoftBg = isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.1)';
  const accentBorder = isDark ? 'rgba(56, 189, 248, 0.38)' : 'rgba(2, 132, 199, 0.32)';
  const cardBorder = isDark ? 'rgba(255, 255, 255, 0.14)' : colors.border;

  const openUrl = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      showGridAlert('Unable to Open Link', url, undefined, { tone: 'warning' });
    }
  };

  const handleShare = async () => {
    try {
      await Share.share({
        message: `GridTrace v${APP_VERSION} — free, ad-free offline POWERGRID EHV line & tower GIS app with 6 export formats (KMZ, KML, GeoJSON, GPX, CSV, JSON). Built by Arnav Khari.`,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleSendFeedback = () => {
    const subject = encodeURIComponent(`GridTrace v${APP_VERSION}: [${feedbackCat}]`);
    const body = encodeURIComponent(
      `Hi Arnav,\n\nCategory: ${feedbackCat}\nApp: GridTrace v${APP_VERSION}\nPlatform: ${Platform.OS.toUpperCase()}\n\nDetails:\n${feedbackNote.trim() || '[Write your feedback or suggestion here]'}\n`
    );
    void openUrl(`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`);
  };

  const handleSignatureTap = () => {
    eggCount.current += 1;
    if (eggCount.current >= 5) {
      eggCount.current = 0;
      showGridAlert(
        'GridTrace Certified',
        '100% Free · Zero Ads · Offline-First EHV Line GIS built with dedication by Arnav Khari for POWERGRID field teams.',
        undefined,
        { tone: 'success' }
      );
    }
  };

  const renderBentoTile = (item: PillarItem) => {
    const active = activePillarKey === item.key;
    const tint = isDark ? item.colorDark : item.colorLight;
    return (
      <Pressable
        key={item.key}
        onPress={() => setActivePillarKey(item.key)}
        style={({ pressed }) => [
          styles.bentoTile,
          {
            backgroundColor: active
              ? isDark
                ? `${tint}1E`
                : `${tint}12`
              : colors.surface,
            borderColor: active ? tint : cardBorder,
            opacity: pressed ? 0.86 : 1,
          },
        ]}
      >
        <View style={[styles.bentoIconWrap, { backgroundColor: `${tint}22` }]}>
          <Ionicons name={item.icon} size={18} color={tint} />
        </View>
        <Text style={[styles.bentoTitle, { color: colors.text }]} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={[styles.bentoSub, { color: colors.textMuted }]} numberOfLines={1}>
          {item.subtitle}
        </Text>
      </Pressable>
    );
  };

  const hasQuickLinks = Boolean(onOpenTour || onOpenGuide);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.root, { backgroundColor: colors.bg }]}>
        {/* THEMED HEADER */}
        <View
          style={[
            styles.header,
            {
              backgroundColor: colors.surface,
              borderBottomColor: cardBorder,
              paddingTop: Math.max(insets.top, 10) + 8,
              paddingLeft: Math.max(14, insets.left + 10),
              paddingRight: Math.max(14, insets.right + 10),
            },
          ]}
        >
          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.78}
            hitSlop={8}
            accessibilityLabel="Close About GridTrace"
            style={[
              styles.headerBtn,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor: cardBorder,
              },
            ]}
          >
            <Ionicons name="chevron-back" size={20} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <View style={styles.headerTitleRow}>
              <BrandLogo size={24} radius={7} />
              <Text
                maxFontSizeMultiplier={MAX_CHROME_FONT_SCALE}
                style={[styles.headerTitle, { color: colors.text }]}
              >
                About GridTrace
              </Text>
            </View>
            <Text style={[styles.headerSub, { color: colors.textMuted }]}>
              v{APP_VERSION} · Offline GIS Edition
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => void handleShare()}
            activeOpacity={0.78}
            hitSlop={8}
            accessibilityLabel="Share GridTrace"
            style={[
              styles.headerBtn,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor: cardBorder,
              },
            ]}
          >
            <Ionicons name="share-social-outline" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.content,
            {
              paddingLeft: Math.max(14, insets.left + 10),
              paddingRight: Math.max(14, insets.right + 10),
              paddingBottom: Math.max(insets.bottom, 12) + 34,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* FULL-BLEED EDITORIAL CREATOR POSTER */}
          <Pressable
            onPress={() => setPhotoOpen(true)}
            style={[styles.posterCard, { borderColor: accentBorder }]}
          >
            <Image
              source={DEV_PHOTO}
              style={styles.posterImg}
              resizeMode="cover"
              fadeDuration={0}
            />
            <View style={[styles.posterTopStrip, { backgroundColor: colors.primary }]} />

            <View style={styles.posterTopBar}>
              <View style={styles.posterBrandPill}>
                <Image
                  source={PG_EMBLEM}
                  style={styles.posterBrandIcon}
                  resizeMode="contain"
                />
                <Text style={styles.posterBrandText}>GRIDTRACE</Text>
              </View>

              <View style={styles.activeDevPill}>
                <Animated.View style={[styles.activeDevDot, { opacity: pulse }]} />
                <Text style={styles.activeDevText}>ACTIVE DEV</Text>
              </View>
            </View>

            <View style={styles.posterScrim}>
              <View style={styles.posterEyebrowRow}>
                <View style={styles.eyebrowPill}>
                  <Text style={styles.eyebrowText}>CREATOR & ARCHITECT</Text>
                </View>
                <View style={styles.expandChip}>
                  <Ionicons name="expand-outline" size={11} color="#FFFFFF" />
                  <Text style={styles.expandText}>Portrait</Text>
                </View>
              </View>

              <Text style={styles.posterName}>Arnav Khari</Text>
              <Text style={styles.posterBio}>
                Built GridTrace for POWERGRID & EHV line patrolling teams — 100% free, zero ads, offline-first SQLite GIS, and multi-format Google Earth exports.
              </Text>

              <View style={styles.posterActions}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={(e) => {
                    e.stopPropagation();
                    void openUrl(
                      `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                        `GridTrace v${APP_VERSION} Feedback`
                      )}`
                    );
                  }}
                  style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                >
                  <Ionicons name="mail-outline" size={15} color={colors.primaryText} />
                  <Text style={[styles.primaryBtnText, { color: colors.primaryText }]}>
                    Email Arnav
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={(e) => {
                    e.stopPropagation();
                    void openUrl(GITHUB_URL);
                  }}
                  style={styles.secondaryBtn}
                >
                  <Ionicons name="logo-github" size={15} color="#FFFFFF" />
                  <Text style={styles.secondaryBtnText}>GitHub</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Pressable>

          {/* OPTIONAL QUICK-LINK ACTION ROW */}
          {hasQuickLinks && (
            <View style={styles.quickLinkRow}>
              {onOpenTour && (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={onOpenTour}
                  style={[
                    styles.quickLinkCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: cardBorder,
                    },
                  ]}
                >
                  <View style={[styles.quickLinkIcon, { backgroundColor: accentSoftBg }]}>
                    <Ionicons name="compass-outline" size={17} color={colors.primary} />
                  </View>
                  <View style={styles.quickLinkTextWrap}>
                    <Text style={[styles.quickLinkTitle, { color: colors.text }]} numberOfLines={1}>
                      Welcome Tour
                    </Text>
                    <Text style={[styles.quickLinkSub, { color: colors.textMuted }]} numberOfLines={1}>
                      App overview
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
                </TouchableOpacity>
              )}

              {onOpenGuide && (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={onOpenGuide}
                  style={[
                    styles.quickLinkCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: cardBorder,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.quickLinkIcon,
                      { backgroundColor: colors.successSoft },
                    ]}
                  >
                    <Ionicons name="book-outline" size={17} color={colors.success} />
                  </View>
                  <View style={styles.quickLinkTextWrap}>
                    <Text style={[styles.quickLinkTitle, { color: colors.text }]} numberOfLines={1}>
                      Button Guide
                    </Text>
                    <Text style={[styles.quickLinkSub, { color: colors.textMuted }]} numberOfLines={1}>
                      Signs & controls
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* KPI STRIP */}
          <View
            style={[
              styles.kpiStrip,
              {
                backgroundColor: colors.surface,
                borderColor: cardBorder,
              },
            ]}
          >
            <View style={styles.kpiItem}>
              <Text style={[styles.kpiVal, { color: colors.primary }]}>6</Text>
              <Text style={[styles.kpiLbl, { color: colors.textMuted }]}>EXPORT FORMATS</Text>
            </View>
            <View style={[styles.kpiDiv, { backgroundColor: cardBorder }]} />
            <View style={styles.kpiItem}>
              <Text style={[styles.kpiVal, { color: isDark ? '#60A5FA' : '#007AFF' }]}>
                100%
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.textMuted }]}>OFFLINE</Text>
            </View>
            <View style={[styles.kpiDiv, { backgroundColor: cardBorder }]} />
            <View style={styles.kpiItem}>
              <Text style={[styles.kpiVal, { color: colors.success }]}>0</Text>
              <Text style={[styles.kpiLbl, { color: colors.textMuted }]}>ADS</Text>
            </View>
            <View style={[styles.kpiDiv, { backgroundColor: cardBorder }]} />
            <View style={styles.kpiItem}>
              <Text style={[styles.kpiVal, { color: colors.text }]}>FREE</Text>
              <Text style={[styles.kpiLbl, { color: colors.textMuted }]}>FOREVER</Text>
            </View>
          </View>

          {/* 2×2 PLATFORM ARCHITECTURE BENTO */}
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
            PLATFORM ARCHITECTURE
          </Text>
          <View style={styles.bentoStack}>
            <View style={styles.bentoRow}>
              {renderBentoTile(PILLARS[0])}
              {renderBentoTile(PILLARS[1])}
            </View>
            <View style={styles.bentoRow}>
              {renderBentoTile(PILLARS[2])}
              {renderBentoTile(PILLARS[3])}
            </View>
          </View>

          <View
            style={[
              styles.spotlightCard,
              {
                backgroundColor: colors.surface,
                borderColor: `${activePillarColor}66`,
              },
            ]}
          >
            <Text style={[styles.spotlightTitle, { color: activePillarColor }]}>
              {activePillar.title.toUpperCase()} · {activePillar.subtitle.toUpperCase()}
            </Text>
            <Text style={[styles.spotlightBody, { color: colors.textSecondary }]}>
              {activePillar.detail}
            </Text>
          </View>

          {/* INTERACTIVE TECH STACK */}
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>TECH STACK</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipScrollContent}
            style={styles.chipScroll}
          >
            {TECH_STACK.map((t) => {
              const active = activeTechId === t.id;
              const tint = isDark ? t.colorDark : t.colorLight;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setActiveTechId(t.id)}
                  style={[
                    styles.techChip,
                    {
                      backgroundColor: active ? `${tint}1F` : colors.surface,
                      borderColor: active ? tint : cardBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name={t.icon}
                    size={14}
                    color={active ? tint : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.techChipText,
                      { color: active ? tint : colors.textSecondary },
                    ]}
                  >
                    {t.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View
            style={[
              styles.techCard,
              {
                backgroundColor: colors.surface,
                borderColor: cardBorder,
              },
            ]}
          >
            <Text style={[styles.techRole, { color: activeTechColor }]}>
              {activeTech.name} · {activeTech.role}
            </Text>
            <Text style={[styles.techNote, { color: colors.textSecondary }]}>
              {activeTech.note}
            </Text>
          </View>

          {/* SEND FEEDBACK OR BUG REPORT */}
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
            SEND FEEDBACK OR BUG REPORT
          </Text>
          <View
            style={[
              styles.feedbackCard,
              {
                backgroundColor: colors.surface,
                borderColor: cardBorder,
              },
            ]}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.catScroll}
            >
              {FEEDBACK_CATS.map((cat) => {
                const active = feedbackCat === cat;
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setFeedbackCat(cat)}
                    style={[
                      styles.catChip,
                      {
                        backgroundColor: active ? accentSoftBg : colors.surfaceAlt,
                        borderColor: active ? colors.primary : cardBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.catChipText,
                        { color: active ? colors.primary : colors.textSecondary },
                      ]}
                    >
                      {cat.toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <TextInput
              style={[
                styles.feedbackInput,
                {
                  color: colors.text,
                  backgroundColor: isDark ? colors.bg : '#F2F2F7',
                  borderColor: cardBorder,
                },
              ]}
              value={feedbackNote}
              onChangeText={setFeedbackNote}
              placeholder="Write a suggestion, POWERGRID requirement, export idea, or bug..."
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={500}
            />

            <TouchableOpacity
              activeOpacity={0.86}
              onPress={handleSendFeedback}
              style={[styles.sendBtn, { backgroundColor: colors.primary }]}
            >
              <Ionicons name="paper-plane-outline" size={15} color={colors.primaryText} />
              <Text style={[styles.sendBtnText, { color: colors.primaryText }]}>
                SEND TO {SUPPORT_EMAIL.toUpperCase()}
              </Text>
            </TouchableOpacity>
          </View>

          {/* FOOTER SIGNATURE (5-TAP EASTER EGG) */}
          <Pressable onPress={handleSignatureTap} style={styles.footerSign}>
            <BrandLogo size={30} radius={9} halo />
            <Text style={[styles.footerTitle, { color: colors.textSecondary }]}>
              GridTrace · v{APP_VERSION} · Offline GIS
            </Text>
            <Text style={[styles.footerSub, { color: colors.textMuted }]}>
              Designed & Engineered by Arnav Khari · Made for POWERGRID Field Teams
            </Text>
          </Pressable>
        </ScrollView>

        {/* FULL-SCREEN PORTRAIT PREVIEW MODAL */}
        <Modal
          visible={photoOpen}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setPhotoOpen(false)}
        >
          <Pressable style={styles.photoBackdrop} onPress={() => setPhotoOpen(false)}>
            <View
              style={[
                styles.photoCloseChip,
                { top: Math.max(insets.top, 14) + 10 },
              ]}
            >
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </View>
            <Image source={DEV_PHOTO} style={styles.photoFull} resizeMode="contain" />
            <Text style={styles.photoCaption}>Arnav Khari · Creator of GridTrace</Text>
            <Text style={styles.photoHint}>Tap anywhere to close</Text>
          </Pressable>
        </Modal>
      </View>
    </Modal>
  );
};

export default AboutModal;

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    alignItems: 'center',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  headerSub: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    marginTop: 2,
  },
  content: {
    paddingTop: 14,
  },
  posterCard: {
    height: 380,
    borderRadius: 20,
    borderCurve: 'continuous',
    overflow: 'hidden',
    borderWidth: 1,
    backgroundColor: '#06182C',
    position: 'relative',
  },
  posterImg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  posterTopStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  posterTopBar: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  posterBrandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(6, 18, 36, 0.80)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  posterBrandIcon: {
    width: 18,
    height: 18,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  posterBrandText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#FFFFFF',
  },
  activeDevPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(6, 40, 24, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.5)',
  },
  activeDevDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#22C55E',
  },
  activeDevText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '700',
    color: '#86EFAC',
    letterSpacing: 0.7,
  },
  posterScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 22,
    paddingBottom: 16,
    backgroundColor: 'rgba(6, 12, 24, 0.84)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
  },
  posterEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  eyebrowPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(56, 189, 248, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.45)',
  },
  eyebrowText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.9,
    color: '#7DD3FC',
  },
  expandChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  expandText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  posterName: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  posterBio: {
    fontSize: 12.5,
    lineHeight: 18,
    color: 'rgba(241, 245, 249, 0.86)',
    marginTop: 4,
    marginBottom: 12,
  },
  posterActions: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryBtn: {
    flex: 1.25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 999,
  },
  primaryBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  secondaryBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  quickLinkRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  quickLinkCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 11,
    paddingHorizontal: 11,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  quickLinkIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLinkTextWrap: {
    flex: 1,
  },
  quickLinkTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  quickLinkSub: {
    fontSize: 10.5,
    marginTop: 1,
  },
  kpiStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingVertical: 14,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  kpiItem: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  kpiDiv: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  kpiVal: {
    fontFamily: MONO_FONT,
    fontSize: 17,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  kpiLbl: {
    fontFamily: MONO_FONT,
    fontSize: 8,
    letterSpacing: 0.7,
    marginTop: 2,
    textAlign: 'center',
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: 18,
    marginBottom: 8,
    marginLeft: 2,
  },
  bentoStack: {
    gap: 10,
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  bentoTile: {
    flex: 1,
    padding: 13,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  bentoIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  bentoTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  bentoSub: {
    fontSize: 11,
    marginTop: 2,
  },
  spotlightCard: {
    marginTop: 10,
    padding: 14,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  spotlightTitle: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
    marginBottom: 5,
  },
  spotlightBody: {
    fontSize: 12.5,
    lineHeight: 18.5,
  },
  chipScroll: {
    marginBottom: 8,
  },
  chipScrollContent: {
    paddingRight: 6,
  },
  techChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    marginRight: 7,
  },
  techChipText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  techCard: {
    padding: 13,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  techRole: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  techNote: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  feedbackCard: {
    padding: 13,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  catScroll: {
    marginBottom: 10,
  },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    marginRight: 6,
  },
  catChipText: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  feedbackInput: {
    fontSize: 13,
    borderWidth: 1,
    borderRadius: 10,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 78,
    textAlignVertical: 'top',
    marginBottom: 10,
  },
  sendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  sendBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  footerSign: {
    alignItems: 'center',
    marginTop: 24,
    paddingVertical: 10,
    gap: 6,
  },
  footerTitle: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
  },
  footerSub: {
    fontSize: 11,
    textAlign: 'center',
  },
  photoBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  photoCloseChip: {
    position: 'absolute',
    right: 18,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  photoFull: {
    width: '100%',
    height: '76%',
  },
  photoCaption: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F2F2F7',
    marginTop: 14,
  },
  photoHint: {
    fontSize: 11.5,
    color: 'rgba(203, 213, 225, 0.7)',
    marginTop: 4,
  },
});
