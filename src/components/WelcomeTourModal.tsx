import { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/src/context/ThemeContext';
import { getSetting, setSetting } from '@/src/db/database';

const WELCOME_TOUR_STORAGE_KEY = 'welcome_tour_seen';

export async function hasSeenWelcomeTour(): Promise<boolean> {
  try {
    const val = await getSetting(WELCOME_TOUR_STORAGE_KEY);
    return val === '1' || val === 'true';
  } catch {
    return false;
  }
}

export async function markWelcomeTourSeen(): Promise<void> {
  await setSetting(WELCOME_TOUR_STORAGE_KEY, '1');
}

export interface WelcomeTourModalProps {
  visible: boolean;
  onClose: () => void;
  onLoadSamples?: () => void;
  onImportFiles?: () => void;
}

interface SlideFeaturePill {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail: string;
}

interface TourSlide {
  key: string;
  badgeIcon: keyof typeof Ionicons.glyphMap;
  badgeLabel: string;
  icon: keyof typeof Ionicons.glyphMap;
  cornerTopIcon: keyof typeof Ionicons.glyphMap;
  cornerBottomIcon: keyof typeof Ionicons.glyphMap;
  accentLight: string;
  accentDark: string;
  softLight: string;
  softDark: string;
  title: string;
  description: string;
  features: [SlideFeaturePill, SlideFeaturePill, SlideFeaturePill];
}

const TOUR_SLIDES: TourSlide[] = [
  {
    key: 'offline-map',
    badgeIcon: 'shield-checkmark',
    badgeLabel: '01 · 100% LOCAL · ZERO API KEYS',
    icon: 'map',
    cornerTopIcon: 'layers',
    cornerBottomIcon: 'locate',
    accentLight: '#007AFF',
    accentDark: '#0A84FF',
    softLight: '#E0F2FE',
    softDark: 'rgba(56, 189, 248, 0.16)',
    title: 'Offline EHV Map',
    description:
      'Inspect every corridor on high-detail Satellite, Hybrid, and Terrain layers up to Zoom 21—stored 100% locally with zero API keys.',
    features: [
      {
        icon: 'layers',
        title: 'Satellite, Hybrid & Terrain',
        detail: 'Switch layers & zoom smoothly up to Zoom 21',
      },
      {
        icon: 'shapes',
        title: 'Distinct Grid Symbols',
        detail: 'Tower, angle point, substation & crossing signs',
      },
      {
        icon: 'cloud-offline',
        title: '100% Local Database',
        detail: 'Instant offline search—no account or API keys',
      },
    ],
  },
  {
    key: 'customize',
    badgeIcon: 'options',
    badgeLabel: '02 · FULL SURVEY CONTROL',
    icon: 'construct',
    cornerTopIcon: 'add-circle',
    cornerBottomIcon: 'swap-vertical',
    accentLight: '#AF52DE',
    accentDark: '#A78BFA',
    softLight: '#EDE9FE',
    softDark: 'rgba(167, 139, 250, 0.16)',
    title: 'Customize Everything',
    description:
      'Build and maintain accurate line records directly from the field. Add, insert, edit, reorder, or bulk-manage lines and towers effortlessly.',
    features: [
      {
        icon: 'add-circle',
        title: 'Add on Map or Live GPS',
        detail: 'Insert towers between locations with auto-chainage',
      },
      {
        icon: 'create',
        title: 'Edit Custom Fields',
        detail: 'Tower type, extension, RL, foundation & extra specs',
      },
      {
        icon: 'swap-vertical',
        title: 'Reorder, Reverse & Clean',
        detail: 'Flip End-A↔B sequence or bulk delete lines & towers',
      },
    ],
  },
  {
    key: 'fieldwork',
    badgeIcon: 'flash',
    badgeLabel: '03 · RAPID FIELD RESPONSE',
    icon: 'flash',
    cornerTopIcon: 'shield-checkmark',
    cornerBottomIcon: 'analytics',
    accentLight: '#FF3B30',
    accentDark: '#F87171',
    softLight: '#FEE2E2',
    softDark: 'rgba(248, 113, 113, 0.16)',
    title: 'Fast Fault & Patrol Fieldwork',
    description:
      'Pinpoint relay faults in seconds and run safer patrols with dispatch-ready messages, PTW checks, and resistance logs in one place.',
    features: [
      {
        icon: 'git-compare',
        title: 'TWFL Fault Locator',
        detail: 'Visual span diagram pinpointing exact tower pair',
      },
      {
        icon: 'logo-whatsapp',
        title: 'WhatsApp Emergency Dispatch',
        detail: 'Share tower coordinates & fault span in one tap',
      },
      {
        icon: 'speedometer',
        title: 'PTW Checklist & Earth Ω Log',
        detail: 'Safety Permit-to-Work checks & earthing readings',
      },
    ],
  },
  {
    key: 'export',
    badgeIcon: 'share-social',
    badgeLabel: '04 · OPEN GIS & BACKUPS',
    icon: 'share-social',
    cornerTopIcon: 'globe',
    cornerBottomIcon: 'archive',
    accentLight: '#34C759',
    accentDark: '#34D399',
    softLight: '#D1FAE5',
    softDark: 'rgba(52, 211, 153, 0.16)',
    title: 'Export & Share Anywhere',
    description:
      'Take your corridor data everywhere with one-tap industry-standard exports, full offline backups, and direct Google Earth opening.',
    features: [
      {
        icon: 'archive',
        title: '.KMZ, .KML & Google Earth',
        detail: 'Styled archives with one-tap direct Earth open',
      },
      {
        icon: 'code-slash',
        title: '.GeoJSON, .GPX & My Maps .CSV',
        detail: 'Ready for QGIS, Garmin, Sheets & Google My Maps',
      },
      {
        icon: 'cloud-download',
        title: 'Full .JSON Backup',
        detail: 'Archive lines, towers, patrol logs & earth Ω logs',
      },
    ],
  },
];

export function WelcomeTourModal({
  visible,
  onClose,
  onLoadSamples,
  onImportFiles,
}: WelcomeTourModalProps) {
  const { colors } = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const [currentIndex, setCurrentIndex] = useState(0);
  const pagerRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const enterAnim = useRef(new Animated.Value(0)).current;

  const cardWidth = Math.min(Math.max(windowWidth - 28, 280), 460);
  const maxCardHeight = Math.max(windowHeight - 56, 420);
  const isCompactHeight = windowHeight < 680;
  const isLastSlide = currentIndex === TOUR_SLIDES.length - 1;
  const activeSlide = TOUR_SLIDES[currentIndex];
  const activeAccent = colors.isDark ? activeSlide.accentDark : activeSlide.accentLight;

  useEffect(() => {
    if (visible) {
      setCurrentIndex(0);
      scrollX.setValue(0);
      enterAnim.setValue(0);
      const timer = setTimeout(() => {
        pagerRef.current?.scrollTo({ x: 0, animated: false });
      }, 0);
      Animated.spring(enterAnim, {
        toValue: 1,
        friction: 8,
        tension: 65,
        useNativeDriver: true,
      }).start();
      return () => clearTimeout(timer);
    }
  }, [visible, scrollX, enterAnim]);

  const finishAndClose = useCallback(() => {
    markWelcomeTourSeen().catch(() => {});
    onClose();
  }, [onClose]);

  const handleLoadSamples = useCallback(() => {
    markWelcomeTourSeen().catch(() => {});
    onClose();
    onLoadSamples?.();
  }, [onClose, onLoadSamples]);

  const handleImportFiles = useCallback(() => {
    markWelcomeTourSeen().catch(() => {});
    onClose();
    onImportFiles?.();
  }, [onClose, onImportFiles]);

  const goToSlide = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(TOUR_SLIDES.length - 1, nextIndex));
      setCurrentIndex(clamped);
      pagerRef.current?.scrollTo({ x: clamped * cardWidth, animated: true });
    },
    [cardWidth]
  );

  const handleMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetX = event.nativeEvent.contentOffset.x;
      const idx = Math.round(offsetX / cardWidth);
      if (idx >= 0 && idx < TOUR_SLIDES.length && idx !== currentIndex) {
        setCurrentIndex(idx);
      }
    },
    [cardWidth, currentIndex]
  );

  const cardScale = enterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, 1],
  });

  const hasQuickActions = Boolean(onLoadSamples || onImportFiles);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={finishAndClose}
    >
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.safeWrap}>
          <Animated.View
            style={[
              styles.card,
              {
                width: cardWidth,
                maxHeight: maxCardHeight,
                backgroundColor: colors.surface,
                borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                borderTopWidth: 1,
                shadowColor: colors.shadow,
                opacity: enterAnim,
                transform: [{ scale: cardScale }],
              },
            ]}
          >
            {/* Accent top bar */}
            <View style={[styles.topAccentBar, { backgroundColor: activeAccent }]} />

            {/* Header */}
            <View style={styles.header}>
              <View style={styles.brandRow}>
                <View
                  style={[
                    styles.brandIconWrap,
                    {
                      backgroundColor: colors.isDark
                        ? 'rgba(56, 189, 248, 0.16)'
                        : '#E0F2FE',
                    },
                  ]}
                >
                  <Ionicons name="flash" size={14} color={colors.primary} />
                </View>
                <Text style={[styles.brandName, { color: colors.text }]}>GridTrace</Text>
                <View
                  style={[
                    styles.brandTag,
                    {
                      backgroundColor: colors.surfaceAlt,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.brandTagText, { color: colors.textSecondary }]}>
                    POWERGRID
                  </Text>
                </View>
              </View>

              {!isLastSlide ? (
                <TouchableOpacity
                  onPress={finishAndClose}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={[
                    styles.skipPill,
                    {
                      backgroundColor: colors.isDark ? colors.surfaceAlt : colors.bg,
                      borderColor: colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Skip welcome tour"
                >
                  <Text style={[styles.skipText, { color: colors.textSecondary }]}>Skip</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={finishAndClose}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={[
                    styles.closeIconBtn,
                    {
                      backgroundColor: colors.isDark ? colors.surfaceAlt : colors.bg,
                      borderColor: colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Close welcome tour"
                >
                  <Ionicons name="close" size={16} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            {/* Slides pager */}
            <Animated.ScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              bounces={false}
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={16}
              decelerationRate="fast"
              onMomentumScrollEnd={handleMomentumScrollEnd}
              onScroll={Animated.event(
                [{ nativeEvent: { contentOffset: { x: scrollX } } }],
                { useNativeDriver: false }
              )}
              style={styles.pager}
            >
              {TOUR_SLIDES.map((slide, slideIdx) => {
                const accent = colors.isDark ? slide.accentDark : slide.accentLight;
                const softBg = colors.isDark ? slide.softDark : slide.softLight;
                const medallionSize = isCompactHeight ? 88 : 104;
                const innerSize = isCompactHeight ? 58 : 68;
                const showQuickChips = slideIdx === TOUR_SLIDES.length - 1 && hasQuickActions;

                return (
                  <View key={slide.key} style={{ width: cardWidth }}>
                    <ScrollView
                      showsVerticalScrollIndicator={false}
                      bounces={false}
                      contentContainerStyle={[
                        styles.slideContent,
                        isCompactHeight && styles.slideContentCompact,
                      ]}
                    >
                      {/* Large Icon Medallion */}
                      <View
                        style={[
                          styles.medallionWrap,
                          { marginBottom: isCompactHeight ? 12 : 16 },
                        ]}
                      >
                        <View
                          style={[
                            styles.medallionOuter,
                            {
                              width: medallionSize,
                              height: medallionSize,
                              borderRadius: medallionSize / 2,
                              backgroundColor: softBg,
                              borderColor: accent + '35',
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.medallionInner,
                              {
                                width: innerSize,
                                height: innerSize,
                                borderRadius: innerSize / 2,
                                backgroundColor: accent,
                                shadowColor: accent,
                              },
                            ]}
                          >
                            <Ionicons
                              name={slide.icon}
                              size={isCompactHeight ? 30 : 34}
                              color="#FFFFFF"
                            />
                          </View>
                        </View>

                        {/* Floating mini-badges */}
                        <View
                          style={[
                            styles.floatingChip,
                            styles.floatingTopRight,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              shadowColor: colors.shadow,
                            },
                          ]}
                        >
                          <Ionicons name={slide.cornerTopIcon} size={14} color={accent} />
                        </View>
                        <View
                          style={[
                            styles.floatingChip,
                            styles.floatingBottomLeft,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              shadowColor: colors.shadow,
                            },
                          ]}
                        >
                          <Ionicons name={slide.cornerBottomIcon} size={14} color={accent} />
                        </View>
                      </View>

                      {/* Accent badge */}
                      <View
                        style={[
                          styles.badge,
                          {
                            backgroundColor: softBg,
                            borderColor: accent + '40',
                          },
                        ]}
                      >
                        <Ionicons name={slide.badgeIcon} size={12} color={accent} />
                        <Text style={[styles.badgeText, { color: accent }]}>
                          {slide.badgeLabel}
                        </Text>
                      </View>

                      {/* Title & description */}
                      <Text
                        style={[
                          styles.title,
                          isCompactHeight && styles.titleCompact,
                          { color: colors.text },
                        ]}
                      >
                        {slide.title}
                      </Text>
                      <Text
                        style={[
                          styles.description,
                          isCompactHeight && styles.descriptionCompact,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {slide.description}
                      </Text>

                      {/* 3 compact feature bullet pills */}
                      <View style={styles.featureList}>
                        {slide.features.map((feat) => (
                          <View
                            key={feat.title}
                            style={[
                              styles.featurePill,
                              {
                                backgroundColor: colors.isDark
                                  ? 'rgba(44, 44, 46, 0.72)'
                                  : colors.bg,
                                borderColor: colors.isDark
                                  ? 'rgba(148, 163, 184, 0.18)'
                                  : colors.border,
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.featureIconBox,
                                { backgroundColor: softBg },
                              ]}
                            >
                              <Ionicons name={feat.icon} size={16} color={accent} />
                            </View>
                            <View style={styles.featureTextWrap}>
                              <Text
                                style={[styles.featureTitle, { color: colors.text }]}
                                numberOfLines={1}
                              >
                                {feat.title}
                              </Text>
                              <Text
                                style={[
                                  styles.featureDetail,
                                  { color: colors.textMuted },
                                ]}
                                numberOfLines={1}
                              >
                                {feat.detail}
                              </Text>
                            </View>
                          </View>
                        ))}
                      </View>

                      {/* Optional quick action chips on final slide */}
                      {showQuickChips && (
                        <View style={styles.quickActionWrap}>
                          <Text
                            style={[
                              styles.quickActionLabel,
                              { color: colors.textMuted },
                            ]}
                          >
                            QUICK START
                          </Text>
                          <View style={styles.quickActionRow}>
                            {onLoadSamples && (
                              <TouchableOpacity
                                onPress={handleLoadSamples}
                                activeOpacity={0.8}
                                style={[
                                  styles.quickChip,
                                  {
                                    backgroundColor: colors.isDark
                                      ? 'rgba(56, 189, 248, 0.14)'
                                      : '#E0F2FE',
                                    borderColor: colors.isDark
                                      ? 'rgba(56, 189, 248, 0.42)'
                                      : '#7DD3FC',
                                  },
                                ]}
                                accessibilityRole="button"
                                accessibilityLabel="Load Sample Lines"
                              >
                                <Ionicons
                                  name="sparkles"
                                  size={14}
                                  color={colors.primary}
                                />
                                <Text
                                  style={[
                                    styles.quickChipText,
                                    { color: colors.primary },
                                  ]}
                                >
                                  Load Sample Lines
                                </Text>
                              </TouchableOpacity>
                            )}
                            {onImportFiles && (
                              <TouchableOpacity
                                onPress={handleImportFiles}
                                activeOpacity={0.8}
                                style={[
                                  styles.quickChip,
                                  {
                                    backgroundColor: softBg,
                                    borderColor: accent + '55',
                                  },
                                ]}
                                accessibilityRole="button"
                                accessibilityLabel="Import KML or KMZ files"
                              >
                                <Ionicons
                                  name="folder-open"
                                  size={14}
                                  color={accent}
                                />
                                <Text
                                  style={[
                                    styles.quickChipText,
                                    { color: accent },
                                  ]}
                                >
                                  Import KML/KMZ
                                </Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                      )}
                    </ScrollView>
                  </View>
                );
              })}
            </Animated.ScrollView>

            {/* Footer: animated dots + nav pills */}
            <View
              style={[
                styles.footer,
                {
                  borderTopColor: colors.isDark
                    ? 'rgba(148, 163, 184, 0.16)'
                    : colors.border,
                },
              ]}
            >
              {/* Animated dot indicator */}
              <View style={styles.dotsRow}>
                {TOUR_SLIDES.map((slide, idx) => {
                  const inputRange = [
                    (idx - 1) * cardWidth,
                    idx * cardWidth,
                    (idx + 1) * cardWidth,
                  ];
                  const dotWidth = scrollX.interpolate({
                    inputRange,
                    outputRange: [8, 26, 8],
                    extrapolate: 'clamp',
                  });
                  const dotOpacity = scrollX.interpolate({
                    inputRange,
                    outputRange: [0.32, 1, 0.32],
                    extrapolate: 'clamp',
                  });
                  const dotAccent = colors.isDark
                    ? slide.accentDark
                    : slide.accentLight;

                  return (
                    <TouchableOpacity
                      key={slide.key}
                      onPress={() => goToSlide(idx)}
                      hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Go to slide ${idx + 1}`}
                    >
                      <Animated.View
                        style={[
                          styles.dot,
                          {
                            width: dotWidth,
                            opacity: dotOpacity,
                            backgroundColor:
                              idx === currentIndex ? dotAccent : colors.textMuted,
                          },
                        ]}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Buttons row */}
              <View style={styles.buttonsRow}>
                {currentIndex === 0 ? (
                  <TouchableOpacity
                    onPress={finishAndClose}
                    activeOpacity={0.75}
                    style={[
                      styles.secondaryBtn,
                      {
                        backgroundColor: colors.isDark ? colors.surfaceAlt : colors.bg,
                        borderColor: colors.border,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Skip tour"
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.textSecondary }]}>
                      Skip
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => goToSlide(currentIndex - 1)}
                    activeOpacity={0.75}
                    style={[
                      styles.secondaryBtn,
                      {
                        backgroundColor: colors.isDark ? colors.surfaceAlt : colors.bg,
                        borderColor: colors.border,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Previous slide"
                  >
                    <Ionicons
                      name="arrow-back"
                      size={16}
                      color={colors.text}
                    />
                    <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
                      Back
                    </Text>
                  </TouchableOpacity>
                )}

                {isLastSlide ? (
                  <TouchableOpacity
                    onPress={finishAndClose}
                    activeOpacity={0.85}
                    style={[
                      styles.primaryBtn,
                      {
                        backgroundColor: activeAccent,
                        shadowColor: activeAccent,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Get Started"
                  >
                    <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>Get Started</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => goToSlide(currentIndex + 1)}
                    activeOpacity={0.85}
                    style={[
                      styles.primaryBtn,
                      {
                        backgroundColor: activeAccent,
                        shadowColor: activeAccent,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Next slide"
                  >
                    <Text style={styles.primaryBtnText}>Next</Text>
                    <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </Animated.View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  safeWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 16,
  },
  card: {
    borderRadius: 26,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    elevation: 14,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 22,
  },
  topAccentBar: {
    height: 4,
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 6,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandIconWrap: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  brandTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  brandTagText: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  skipPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  skipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  closeIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pager: {
    flexGrow: 0,
  },
  slideContent: {
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 16,
    alignItems: 'center',
  },
  slideContentCompact: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 12,
  },
  medallionWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  medallionOuter: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medallionInner: {
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
  },
  floatingChip: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
  },
  floatingTopRight: {
    top: 2,
    right: 6,
  },
  floatingBottomLeft: {
    bottom: 2,
    left: 6,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 10,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.4,
    textAlign: 'center',
    marginBottom: 6,
  },
  titleCompact: {
    fontSize: 20,
    marginBottom: 4,
  },
  description: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  descriptionCompact: {
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 12,
  },
  featureList: {
    width: '100%',
    gap: 8,
  },
  featurePill: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  featureIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTextWrap: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  featureDetail: {
    fontSize: 11.5,
    marginTop: 1,
  },
  quickActionWrap: {
    width: '100%',
    marginTop: 12,
    alignItems: 'center',
    gap: 7,
  },
  quickActionLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  quickActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 16 : 14,
    gap: 12,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    height: 7,
    borderRadius: 999,
  },
  buttonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 96,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
    elevation: 4,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: -0.1,
  },
});
