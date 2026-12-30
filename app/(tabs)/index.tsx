import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AboutModal } from '@/src/components/AboutModal';
import { BrandLogo } from '@/src/components/BrandLogo';
import { ExportModal } from '@/src/components/ExportModal';
import { FaultLocatorModal } from '@/src/components/FaultLocatorModal';
import { showGridToast } from '@/src/components/GridToast';
import { HelpGuideModal } from '@/src/components/HelpGuideModal';
import { LayersSheet } from '@/src/components/LayersSheet';
import { OfflineTilesModal } from '@/src/components/OfflineTilesModal';
import { PlacesModal } from '@/src/components/PlacesModal';
import { SearchBar } from '@/src/components/SearchBar';
import { SurveyModal } from '@/src/components/SurveyModal';
import { TowerSheet } from '@/src/components/TowerSheet';
import { TrackRecorderModal } from '@/src/components/TrackRecorderModal';
import {
  MapCameraMove,
  MapViewHandle,
  TransmissionMap,
} from '@/src/components/TransmissionMap';
import {
  hasSeenWelcomeTour,
  WelcomeTourModal,
} from '@/src/components/WelcomeTourModal';
import { useGrid } from '@/src/context/GridContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  deleteTowerById,
  findNearestTower,
  getAdjacentTower,
  getSavedPlaces,
  getTowerById,
  getTowersForLine,
  getTowersInBounds,
  getVisiblePolygons,
  getVisiblePolylines,
} from '@/src/db/database';
import {
  FaultEstimate,
  LatLng,
  LinePolygon,
  LinePolyline,
  MapLayerType,
  SavedPlace,
  Tower,
  TransmissionLine,
} from '@/src/types/grid';
import {
  bearingDegrees,
  bearingToCompass,
  boundsCenterAndZoom,
  cameraToViewportBounds,
  fetchFreeElevationM,
  formatArea,
  formatDD,
  formatDistance,
  formatDMS,
  haversineMeters,
  mergeBounds,
  polygonAreaSqMeters,
} from '@/src/utils/geo';

// Default center: Meerut / Western UP POWERGRID EHV hub
const DEFAULT_CENTER: LatLng = { latitude: 29.085, longitude: 77.715 };
const DEFAULT_ZOOM = 12;

const MAP_TYPES: { key: MapLayerType; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'HYBRID', label: 'Hybrid', icon: 'earth-outline' },
  { key: 'SATELLITE', label: 'Sat', icon: 'planet-outline' },
  { key: 'TERRAIN', label: 'Terrain', icon: 'trail-sign-outline' },
  { key: 'NORMAL', label: 'Map', icon: 'map-outline' },
];

export default function MapScreen() {
  const { colors, cycleMode, mode } = useTheme();
  const { settings } = useSettings();
  const {
    lines,
    dataVersion,
    voltageFilter,
    setVoltageFilter,
    layerOptions,
    setLayerOptions,
    pendingJump,
    clearPendingJump,
    refreshLines,
    loadSampleData,
  } = useGrid();

  const mapRef = useRef<MapViewHandle | null>(null);
  const cameraTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCameraRef = useRef<{ center: LatLng; zoom: number; tilt: number; bearing: number }>({
    center: DEFAULT_CENTER,
    zoom: DEFAULT_ZOOM,
    tilt: 0,
    bearing: 0,
  });

  const [mapType, setMapType] = useState<MapLayerType>(settings.defaultMapType);
  const [locationGranted, setLocationGranted] = useState(false);
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(false);
  const [nearestLoading, setNearestLoading] = useState(false);

  const [polylines, setPolylines] = useState<LinePolyline[]>([]);
  const [polygons, setPolygons] = useState<LinePolygon[]>([]);
  const [visibleTowers, setVisibleTowers] = useState<Tower[]>([]);

  const [selectedTower, setSelectedTower] = useState<Tower | null>(null);
  const [towerSheetVisible, setTowerSheetVisible] = useState(false);
  const [layersVisible, setLayersVisible] = useState(false);
  const [faultModalVisible, setFaultModalVisible] = useState(false);
  const [faultEstimate, setFaultEstimate] = useState<FaultEstimate | null>(null);

  const [cameraTelemetry, setCameraTelemetry] = useState({ zoom: DEFAULT_ZOOM, tilt: 0, bearing: 0 });
  const [centerCoord, setCenterCoord] = useState<LatLng>(DEFAULT_CENTER);
  const [isTilted, setIsTilted] = useState(false);

  // Google Earth-style tools, Tour, About, Track, Offline Cache & Help state
  const [mapMenuOpen, setMapMenuOpen] = useState(false);
  const [toolsSheetVisible, setToolsSheetVisible] = useState(false);
  const [helpVisible, setHelpVisible] = useState(false);
  const [exportVisible, setExportVisible] = useState(false);
  const [tourVisible, setTourVisible] = useState(false);
  const [aboutVisible, setAboutVisible] = useState(false);
  const [trackVisible, setTrackVisible] = useState(false);
  const [offlineTilesVisible, setOfflineTilesVisible] = useState(false);
  const lastRadarAlertRef = useRef<Record<string, number>>({});
  const lastLoadedCamRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  const showCrosshairRef = useRef(false);
  const appliedCrosshairDefaultRef = useRef(false);
  const placesVisibleRef = useRef(false);
  const [measureActive, setMeasureActive] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<LatLng[]>([]);
  const [showCrosshair, setShowCrosshair] = useState(settings.showCrosshairDefault);
  const [crosshairElev, setCrosshairElev] = useState<number | null>(null);
  const [elevLoading, setElevLoading] = useState(false);
  const [placesVisible, setPlacesVisible] = useState(false);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);

  // Self-Mapping / Field Survey Builder state
  const [surveyMode, setSurveyMode] = useState(false);
  const [surveyCoord, setSurveyCoord] = useState<LatLng | null>(null);
  const [editingTower, setEditingTower] = useState<Tower | null>(null);
  const [surveyLineId, setSurveyLineId] = useState('');
  const [surveyLastTower, setSurveyLastTower] = useState<Tower | null>(null);
  const surveyModeRef = useRef(false);

  const loadPlaces = useCallback(async () => {
    try {
      const rows = await getSavedPlaces();
      setSavedPlaces(rows);
    } catch {
      setSavedPlaces([]);
    }
  }, []);

  useEffect(() => {
    loadPlaces();
  }, [loadPlaces]);

  useEffect(() => {
    showCrosshairRef.current = showCrosshair;
  }, [showCrosshair]);

  useEffect(() => {
    setMapType(settings.defaultMapType);
  }, [settings.defaultMapType]);

  useEffect(() => {
    if (settings.showCrosshairDefault && !appliedCrosshairDefaultRef.current) {
      appliedCrosshairDefaultRef.current = true;
      setShowCrosshair(true);
    }
  }, [settings.showCrosshairDefault]);

  useEffect(() => {
    placesVisibleRef.current = placesVisible;
  }, [placesVisible]);

  useEffect(() => {
    surveyModeRef.current = surveyMode;
    if (!surveyMode) {
      setSurveyLastTower(null);
      return;
    }
    const targetId = surveyLineId || lines[0]?.id || '';
    if (!targetId) {
      setSurveyLastTower(null);
      return;
    }
    if (!surveyLineId) setSurveyLineId(targetId);
    getTowersForLine(targetId)
      .then((list) => {
        setSurveyLastTower(list.length > 0 ? list[list.length - 1] : null);
      })
      .catch(() => setSurveyLastTower(null));
  }, [surveyMode, surveyLineId, lines, dataVersion]);

  // Show the 4-slide Welcome Tour once on first launch
  useEffect(() => {
    hasSeenWelcomeTour()
      .then((seen) => {
        if (!seen) setTourVisible(true);
      })
      .catch(() => {});
  }, []);

  const showToastHint = useCallback((msg: string) => {
    showGridToast(msg, /deleted|error|fail|cannot|invalid/i.test(msg) ? 'warning' : 'success');
  }, []);

  // Safely check existing location permission on mount without prompting abruptly
  useEffect(() => {
    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.granted) {
          setLocationGranted(true);
          const pos = await Location.getLastKnownPositionAsync();
          if (pos?.coords) {
            setUserLocation({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            });
          }
        }
      } catch {
        // Ignore gracefully
      }
    })();
  }, []);

  // Load visible polylines & polygons whenever lines or voltage filter change
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [plys, pgns] = await Promise.all([
          getVisiblePolylines(voltageFilter),
          getVisiblePolygons(voltageFilter),
        ]);
        if (active) {
          setPolylines(plys);
          setPolygons(pgns);
        }
      } catch {
        if (active) {
          setPolylines([]);
          setPolygons([]);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [dataVersion, voltageFilter]);

  const loadViewportTowers = useCallback(
    async (center: LatLng, zoom: number) => {
      // Aggressive viewport culling for smooth performance on mid-range Android phones
      if (zoom < 8.5) {
        // When zoomed far out, show only substations to avoid marker clutter
        if (!layerOptions.substations) {
          setVisibleTowers([]);
          return;
        }
        const bounds = cameraToViewportBounds(center, zoom, 1.5);
        const subs = await getTowersInBounds(bounds, {
          voltageFilter,
          limit: 60,
          includeTowers: false,
          includeSubstations: true,
          includeCrossings: false,
        });
        setVisibleTowers(subs);
        return;
      }

      const bounds = cameraToViewportBounds(center, zoom, 1.45);
      const limit = zoom >= 14 ? 220 : zoom >= 12 ? 150 : 90;
      const rows = await getTowersInBounds(bounds, {
        voltageFilter,
        limit,
        includeTowers: layerOptions.towers,
        includeSubstations: layerOptions.substations,
        includeCrossings: layerOptions.crossings,
      });
      setVisibleTowers(rows);
    },
    [voltageFilter, layerOptions]
  );

  // Refresh markers when filters or lines update
  useEffect(() => {
    loadViewportTowers(lastCameraRef.current.center, lastCameraRef.current.zoom).catch(() => {});
  }, [dataVersion, loadViewportTowers]);

  const flyTo = useCallback(async (coord: LatLng, zoom = 16.5, duration = 700) => {
    lastCameraRef.current = {
      ...lastCameraRef.current,
      center: coord,
      zoom,
    };
    try {
      await mapRef.current?.setCameraPosition({
        coordinates: coord,
        zoom,
        duration,
      });
    } catch {
      // Camera animation may be interrupted by rapid user interaction
    }
  }, []);

  const fitToLine = useCallback(
    (line: TransmissionLine) => {
      if (!line.bounds) return;
      const { coordinates, zoom } = boundsCenterAndZoom(line.bounds);
      flyTo(coordinates, zoom, 750);
    },
    [flyTo]
  );

  const fitAllVisibleLines = useCallback(() => {
    const merged = mergeBounds(lines.filter((l) => l.visible).map((l) => l.bounds));
    if (!merged) return;
    const { coordinates, zoom } = boundsCenterAndZoom(merged);
    flyTo(coordinates, zoom, 700);
  }, [lines, flyTo]);

  // Execute cross-tab jump requests (from Lines or Patrol tab)
  useEffect(() => {
    if (!pendingJump) return;
    (async () => {
      if (pendingJump.type === 'tower' && pendingJump.towerId) {
        const twr = await getTowerById(pendingJump.towerId);
        if (twr) {
          setSelectedTower(twr);
          setTowerSheetVisible(true);
          flyTo({ latitude: twr.latitude, longitude: twr.longitude }, pendingJump.zoom ?? 17);
        }
      } else if (pendingJump.type === 'line' && pendingJump.lineId) {
        const line = lines.find((l) => l.id === pendingJump.lineId);
        if (!line) return; // Wait until refreshed lines array includes the newly imported line
        fitToLine(line);
      } else if (pendingJump.type === 'coord' && pendingJump.latitude && pendingJump.longitude) {
        flyTo(
          { latitude: pendingJump.latitude, longitude: pendingJump.longitude },
          pendingJump.zoom ?? 16
        );
      } else if (pendingJump.type === 'fault' && pendingJump.fault) {
        setFaultEstimate(pendingJump.fault);
        flyTo(pendingJump.fault.interpolatedCoord, 16.5);
      }
      clearPendingJump();
    })();
  }, [pendingJump, lines, fitToLine, flyTo, clearPendingJump]);

  const handleCameraMove = useCallback(
    (event: MapCameraMove) => {
      const lat = event.coordinates?.latitude;
      const lng = event.coordinates?.longitude;
      if (lat === undefined || lng === undefined) return;
      lastCameraRef.current = {
        center: { latitude: lat, longitude: lng },
        zoom: event.zoom,
        tilt: event.tilt,
        bearing: event.bearing,
      };

      if (cameraTimerRef.current) clearTimeout(cameraTimerRef.current);
      cameraTimerRef.current = setTimeout(() => {
        const nextZoom = Math.round(event.zoom * 10) / 10;
        const nextTilt = Math.round(event.tilt);
        const nextBearing = Math.round(((event.bearing % 360) + 360) % 360);
        setCameraTelemetry((prev) =>
          prev.zoom === nextZoom && prev.tilt === nextTilt && prev.bearing === nextBearing
            ? prev
            : { zoom: nextZoom, tilt: nextTilt, bearing: nextBearing }
        );
        if (showCrosshairRef.current || placesVisibleRef.current || surveyModeRef.current) {
          setCenterCoord({ latitude: lat, longitude: lng });
          setCrosshairElev((prev) => (prev === null ? prev : null));
        }

        // Skip redundant SQLite viewport queries if the camera barely moved
        const prevCam = lastLoadedCamRef.current;
        const movedEnough =
          !prevCam ||
          Math.abs(prevCam.zoom - event.zoom) >= 0.35 ||
          Math.abs(prevCam.lat - lat) >= event.latitudeDelta * 0.16 ||
          Math.abs(prevCam.lng - lng) >= event.longitudeDelta * 0.16;
        if (movedEnough) {
          lastLoadedCamRef.current = { lat, lng, zoom: event.zoom };
          loadViewportTowers({ latitude: lat, longitude: lng }, event.zoom).catch(() => {});
        }
      }, 340);
    },
    [loadViewportTowers]
  );

  const ensureLocationPermission = useCallback(async (highAccuracy = false): Promise<LatLng | null> => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setLocationGranted(false);
        Alert.alert(
          'Location Permission Needed',
          'Allow location access in Android settings to view your live GPS position, measure distances, and find the nearest tower.'
        );
        return null;
      }
      setLocationGranted(true);
      let pos: Location.LocationObject | null = null;
      if (highAccuracy) {
        try {
          pos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.High,
          });
        } catch {
          // Fallback to Balanced accuracy if High fails or times out
        }
      }
      if (!pos) {
        pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
      }
      const coord = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      };
      setUserLocation(coord);
      return coord;
    } catch {
      Alert.alert(
        'GPS Unavailable',
        'Could not obtain a GPS fix. Make sure device location (GPS) is turned on.'
      );
      return null;
    }
  }, []);

  const handleLocateMe = async () => {
    setLocating(true);
    try {
      const coord = await ensureLocationPermission(true);
      if (coord) {
        await flyTo(coord, settings.gpsZoomLevel, 650);
        showGridToast(`GPS locked · Zoom ${settings.gpsZoomLevel}x`, 'success');
      }
    } finally {
      setLocating(false);
    }
  };

  const handleNearestTower = async () => {
    if (lines.filter((l) => l.visible).length === 0) {
      Alert.alert('No Visible Lines', 'Import a KML/KMZ file or load sample data first.');
      return;
    }
    setNearestLoading(true);
    try {
      const coord = userLocation || (await ensureLocationPermission());
      if (!coord) return;
      const hit = await findNearestTower(coord);
      if (!hit) {
        Alert.alert('No Towers Found', 'No visible towers are currently loaded.');
        return;
      }
      setSelectedTower(hit.tower);
      setTowerSheetVisible(true);
      await flyTo(
        { latitude: hit.tower.latitude, longitude: hit.tower.longitude },
        Math.max(18.5, settings.gpsZoomLevel - 0.5),
        750
      );
      showToastHint(
        `Nearest: Loc ${hit.tower.locNo} (${formatDistance(hit.distanceM)} away)`
      );
    } finally {
      setNearestLoading(false);
    }
  };

  const measureStats = useMemo(() => {
    if (measurePoints.length < 2) {
      return { totalM: 0, lastSegM: 0, lastBearing: 0, areaSqM: 0 };
    }
    let totalM = 0;
    for (let i = 1; i < measurePoints.length; i++) {
      totalM += haversineMeters(measurePoints[i - 1], measurePoints[i]);
    }
    const a = measurePoints[measurePoints.length - 2];
    const b = measurePoints[measurePoints.length - 1];
    return {
      totalM,
      lastSegM: haversineMeters(a, b),
      lastBearing: bearingDegrees(a, b),
      areaSqM: measurePoints.length >= 3 ? polygonAreaSqMeters(measurePoints) : 0,
    };
  }, [measurePoints]);

  const handleMarkerPress = useCallback(
    async (towerId: string) => {
      if (measureActive) {
        const twr = await getTowerById(towerId);
        if (twr) {
          setMeasurePoints((prev) => [
            ...prev,
            { latitude: twr.latitude, longitude: twr.longitude },
          ]);
          showToastHint(`Snapped to Loc ${twr.locNo}`);
        }
        return;
      }
      const twr = await getTowerById(towerId);
      if (!twr) return;
      setSelectedTower(twr);
      setTowerSheetVisible(true);
      flyTo({ latitude: twr.latitude, longitude: twr.longitude }, Math.max(16.5, lastCameraRef.current.zoom), 550);
    },
    [measureActive, flyTo, showToastHint]
  );

  const handleMapPress = useCallback(
    (coord: LatLng) => {
      if (surveyMode) {
        setSurveyCoord(coord);
        return;
      }
      if (!measureActive) return;
      setMeasurePoints((prev) => [...prev, coord]);
    },
    [surveyMode, measureActive]
  );

  const handleCrosshairElevation = async () => {
    setElevLoading(true);
    try {
      const rl = await fetchFreeElevationM(centerCoord);
      setCrosshairElev(rl);
    } catch (err: any) {
      Alert.alert('Elevation Lookup', err?.message || 'Unable to fetch RL offline.');
    } finally {
      setElevLoading(false);
    }
  };

  const handleSelectTowerFromSearch = useCallback(
    async (tower: Tower) => {
      const fresh = (await getTowerById(tower.id)) ?? tower;
      setSelectedTower(fresh);
      setTowerSheetVisible(true);
      flyTo({ latitude: fresh.latitude, longitude: fresh.longitude }, 17, 750);
    },
    [flyTo]
  );

  const handleNavigateAdjacent = useCallback(
    async (direction: 'prev' | 'next') => {
      if (!selectedTower) return;
      const adj = await getAdjacentTower(
        selectedTower.lineId,
        selectedTower.seqIndex,
        direction
      );
      if (!adj) {
        showToastHint(
          direction === 'prev' ? 'At first tower (End-A).' : 'At last tower (End-B).'
        );
        return;
      }
      const fresh = (await getTowerById(adj.id)) ?? adj;
      setSelectedTower(fresh);
      flyTo({ latitude: fresh.latitude, longitude: fresh.longitude }, 17, 500);
    },
    [selectedTower, flyTo, showToastHint]
  );

  // Live Proximity Radar: vibrates + toasts when approaching a tower/crossing
  useEffect(() => {
    if (!settings.proximityRadarEnabled || !locationGranted || visibleTowers.length === 0) return;
    let active = true;
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      try {
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: 20, timeInterval: 8000 },
          (pos) => {
            if (!active) return;
            const here = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
            setUserLocation(here);
            const now = Date.now();
            for (const twr of visibleTowers) {
              const d = haversineMeters(here, { latitude: twr.latitude, longitude: twr.longitude });
              if (d <= settings.proximityRadiusM) {
                const lastTs = lastRadarAlertRef.current[twr.id] || 0;
                if (now - lastTs > 90000) {
                  lastRadarAlertRef.current[twr.id] = now;
                  Vibration.vibrate(180);
                  showGridToast(
                    `Near Loc ${twr.locNo || twr.name} (${Math.round(d)} m)`,
                    twr.category === 'crossing' ? 'warning' : 'info',
                    3200
                  );
                }
                break;
              }
            }
          }
        );
      } catch {
        // Ignore gracefully if GPS disabled
      }
    })();
    return () => {
      active = false;
      sub?.remove();
    };
  }, [settings.proximityRadarEnabled, settings.proximityRadiusM, locationGranted, visibleTowers]);

  const handlePlacePress = useCallback(
    (place: SavedPlace) => {
      flyTo({ latitude: place.latitude, longitude: place.longitude }, 16.5, 600);
      showToastHint(`${place.name} (${place.category})`);
    },
    [flyTo, showToastHint]
  );

  const handleMapLoaded = useCallback(() => {
    loadViewportTowers(lastCameraRef.current.center, lastCameraRef.current.zoom).catch(() => {});
  }, [loadViewportTowers]);

  const handleLoadQuickSamples = async () => {
    const report = await loadSampleData();
    if (report.totalAdded > 0) {
      showToastHint(`Loaded ${report.totalAdded} sample lines (${report.totalTowers} towers)`);
      setTimeout(() => fitAllVisibleLines(), 400);
    }
  };

  const visibleLineCount = useMemo(
    () => lines.filter((l) => l.visible).length,
    [lines]
  );

  const activeMapTypeMeta = useMemo(
    () => MAP_TYPES.find((mt) => mt.key === mapType) ?? MAP_TYPES[0],
    [mapType]
  );

  const hasActiveMode = Boolean(faultEstimate || showCrosshair || surveyMode || measureActive);
  const anyToolActive = measureActive || showCrosshair || isTilted;

  return (
    <View style={styles.root}>
      <TransmissionMap
        mapRef={mapRef}
        initialCenter={DEFAULT_CENTER}
        initialZoom={DEFAULT_ZOOM}
        mapType={mapType}
        locationGranted={locationGranted}
        userLocation={userLocation}
        polylines={polylines}
        polygons={polygons}
        towers={visibleTowers}
        selectedTower={selectedTower}
        faultEstimate={faultEstimate}
        measurePoints={measurePoints}
        savedPlaces={savedPlaces}
        showCrosshair={showCrosshair || surveyMode}
        showPolylines={layerOptions.polylines}
        showTowerLabels={settings.showTowerLabels}
        liteMapMode={settings.liteMapMode}
        surveyPreviewFrom={
          surveyMode && surveyLastTower
            ? { latitude: surveyLastTower.latitude, longitude: surveyLastTower.longitude }
            : null
        }
        onCameraMove={handleCameraMove}
        onMarkerPress={handleMarkerPress}
        onMapPress={surveyMode || measureActive ? handleMapPress : undefined}
        onPlacePress={handlePlacePress}
        onMapLoaded={handleMapLoaded}
      />

      {/* Top Overlay: Search + Optional API key warning + Status Banner */}
      <SafeAreaView
        edges={['top', 'left', 'right']}
        pointerEvents="box-none"
        style={styles.topOverlay}
      >
        <SearchBar
          onSelectTower={handleSelectTowerFromSearch}
          onJumpCoord={(coord, label) => {
            flyTo(coord, 16.5, 700);
            showToastHint(`Moved to ${label}`);
          }}
          onOpenLayers={() => setLayersVisible(true)}
          visibleLineCount={visibleLineCount}
        />

        {!hasActiveMode && (
          <View style={styles.statusStripRow}>
            <TouchableOpacity
              onPress={() => setMapMenuOpen((prev) => !prev)}
              activeOpacity={0.8}
              style={[
                styles.statusChip,
                {
                  backgroundColor: mapMenuOpen ? colors.primary : colors.surfaceFloating,
                  borderColor: mapMenuOpen
                    ? colors.primary
                    : colors.isDark
                      ? 'rgba(148, 163, 184, 0.25)'
                      : colors.border,
                },
              ]}
              accessibilityLabel="Switch map background style"
            >
              <Ionicons
                name={activeMapTypeMeta.icon}
                size={14}
                color={mapMenuOpen ? colors.primaryText : colors.primary}
              />
              <Text
                style={[
                  styles.statusChipText,
                  { color: mapMenuOpen ? colors.primaryText : colors.text },
                ]}
              >
                {activeMapTypeMeta.label}
              </Text>
              <Ionicons
                name={mapMenuOpen ? 'chevron-up' : 'chevron-down'}
                size={13}
                color={mapMenuOpen ? colors.primaryText : colors.textMuted}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setLayersVisible(true)}
              activeOpacity={0.8}
              style={[
                styles.statusChip,
                styles.statusBrandChip,
                {
                  backgroundColor: colors.surfaceFloating,
                  borderColor: colors.isDark
                    ? 'rgba(148, 163, 184, 0.25)'
                    : colors.border,
                },
              ]}
              accessibilityLabel="Visible lines and GPS status"
            >
              <BrandLogo size={18} radius={5} />
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor:
                      visibleLineCount > 0 ? colors.success : colors.warning,
                  },
                ]}
              />
              <Text style={[styles.statusChipText, { color: colors.text }]}>
                {visibleLineCount} {visibleLineCount === 1 ? 'line' : 'lines'}
              </Text>
              <Text style={[styles.statusChipSep, { color: colors.textMuted }]}>·</Text>
              <Ionicons
                name={locationGranted ? 'radio-button-on' : 'locate-outline'}
                size={12}
                color={locationGranted ? colors.success : colors.textMuted}
              />
              <Text
                style={[
                  styles.statusChipSub,
                  { color: locationGranted ? colors.success : colors.textSecondary },
                ]}
              >
                {locationGranted ? 'GPS Ready' : 'GPS Off'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {faultEstimate && (
          <View
            style={[
              styles.faultBanner,
              {
                backgroundColor: colors.isDark ? '#991B1B' : '#DC2626',
                borderColor: '#FCA5A5',
              },
            ]}
          >
            <View style={styles.faultIconWrap}>
              <Ionicons name="flash" size={15} color="#FEF08A" />
            </View>
            <View style={styles.hudTextCol}>
              <Text style={styles.faultBannerKicker}>TWFL FAULT ESTIMATE</Text>
              <Text style={styles.faultBannerText} numberOfLines={1}>
                {faultEstimate.inputDistanceKm.toFixed(2)} km: Loc{' '}
                {faultEstimate.fromTower.locNo} ↔ {faultEstimate.toTower.locNo}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setFaultEstimate(null)}
              style={styles.faultDoneBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Clear fault banner"
            >
              <Ionicons name="close" size={13} color="#FFFFFF" />
              <Text style={styles.faultDoneText}>Clear</Text>
            </TouchableOpacity>
          </View>
        )}

        {showCrosshair && !measureActive && (
          <View
            style={[
              styles.hudCard,
              { backgroundColor: colors.surfaceFloating, borderColor: colors.primary },
            ]}
          >
            <View style={styles.hudTopRow}>
              <View style={styles.hudTitleGroup}>
                <View style={[styles.hudDot, { backgroundColor: colors.primary }]} />
                <Text style={[styles.hudKicker, { color: colors.primary }]}>
                  CROSSHAIR TARGET
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowCrosshair(false)}
                style={[styles.hudDonePill, { backgroundColor: colors.surfaceAlt }]}
                accessibilityLabel="Exit Crosshair"
              >
                <Ionicons name="checkmark" size={13} color={colors.text} />
                <Text style={[styles.hudDoneText, { color: colors.text }]}>Done</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.hudContentRow}>
              <View style={styles.hudTextCol}>
                <Text style={[styles.hudCoord, { color: colors.text }]}>
                  {formatDD(centerCoord.latitude, centerCoord.longitude, 6)}
                </Text>
                <Text style={[styles.hudSub, { color: colors.textSecondary }]}>
                  {formatDMS(centerCoord.latitude, centerCoord.longitude)}
                  {crosshairElev !== null ? ` · RL ${Math.round(crosshairElev)} m` : ''}
                </Text>
              </View>
              <View style={styles.hudActions}>
                <TouchableOpacity
                  onPress={handleCrosshairElevation}
                  disabled={elevLoading}
                  style={[styles.hudBtn, { backgroundColor: colors.warningSoft }]}
                  accessibilityLabel="Fetch Elevation RL"
                >
                  {elevLoading ? (
                    <ActivityIndicator size="small" color={colors.warning} />
                  ) : (
                    <Ionicons name="trending-up" size={16} color={colors.warning} />
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={async () => {
                    await Clipboard.setStringAsync(
                      formatDD(centerCoord.latitude, centerCoord.longitude, 6)
                    );
                    showToastHint('Coordinates copied!');
                  }}
                  style={[styles.hudBtn, { backgroundColor: colors.infoSoft }]}
                  accessibilityLabel="Copy Coordinates"
                >
                  <Ionicons name="copy-outline" size={16} color={colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setPlacesVisible(true)}
                  style={[styles.hudBtn, { backgroundColor: colors.warningSoft }]}
                  accessibilityLabel="Bookmark Place"
                >
                  <Ionicons name="bookmark" size={16} color={colors.warning} />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {surveyMode && (
          <View
            style={[
              styles.hudCard,
              {
                backgroundColor: colors.isDark ? 'rgba(6, 78, 59, 0.94)' : '#ECFDF5',
                borderColor: colors.success,
              },
            ]}
          >
            <View style={styles.hudTopRow}>
              <View style={styles.hudTitleGroup}>
                <View style={[styles.hudDot, { backgroundColor: colors.success }]} />
                <Text style={[styles.hudKicker, { color: colors.success }]}>
                  SURVEY MODE ACTIVE
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setSurveyMode(false)}
                style={[
                  styles.hudDonePill,
                  {
                    backgroundColor: colors.isDark
                      ? 'rgba(255,255,255,0.16)'
                      : '#D1FAE5',
                  },
                ]}
                accessibilityLabel="Exit Survey Mode"
              >
                <Ionicons name="close" size={13} color={colors.text} />
                <Text style={[styles.hudDoneText, { color: colors.text }]}>
                  Tap to exit
                </Text>
              </TouchableOpacity>
            </View>
            <View style={styles.hudContentRow}>
              <View style={styles.hudTextCol}>
                <Text style={[styles.hudCoord, { color: colors.text }]} numberOfLines={1}>
                  {surveyLastTower
                    ? `${formatDistance(
                        haversineMeters(
                          {
                            latitude: surveyLastTower.latitude,
                            longitude: surveyLastTower.longitude,
                          },
                          centerCoord
                        )
                      )} · ${Math.round(
                        bearingDegrees(
                          {
                            latitude: surveyLastTower.latitude,
                            longitude: surveyLastTower.longitude,
                          },
                          centerCoord
                        )
                      )}° ${bearingToCompass(
                        bearingDegrees(
                          {
                            latitude: surveyLastTower.latitude,
                            longitude: surveyLastTower.longitude,
                          },
                          centerCoord
                        )
                      )} from ${surveyLastTower.locNo || surveyLastTower.name}`
                    : 'Pan map to aim center dot'}
                </Text>
                <Text style={[styles.hudSub, { color: colors.textSecondary }]} numberOfLines={1}>
                  {formatDD(centerCoord.latitude, centerCoord.longitude, 6)}
                </Text>
              </View>
            </View>
            {lines.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 5, marginTop: 2 }}
              >
                {lines.map((l) => {
                  const active = (surveyLineId || lines[0]?.id) === l.id;
                  return (
                    <TouchableOpacity
                      key={l.id}
                      onPress={() => setSurveyLineId(l.id)}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 9,
                        borderWidth: 1,
                        maxWidth: 180,
                        backgroundColor: active ? l.color : colors.bg,
                        borderColor: active ? l.color : colors.border,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 10.5,
                          fontWeight: '800',
                          color: active ? '#FFFFFF' : colors.text,
                        }}
                        numberOfLines={1}
                      >
                        {l.voltageLabel} · {l.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
            <View style={{ flexDirection: 'row', gap: 7, marginTop: 3 }}>
              <TouchableOpacity
                onPress={async () => {
                  const pos = await ensureLocationPermission(true);
                  if (pos) {
                    setCenterCoord(pos);
                    await flyTo(pos, settings.gpsZoomLevel, 500);
                  }
                }}
                style={[
                  styles.hudGpsBtn,
                  { backgroundColor: colors.primary, height: 38, paddingHorizontal: 12 },
                ]}
              >
                <Ionicons name="locate" size={14} color="#FFFFFF" />
                <Text style={styles.hudGpsBtnText}>GPS</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setSurveyCoord(lastCameraRef.current.center)}
                style={{
                  flex: 1,
                  height: 38,
                  borderRadius: 10,
                  backgroundColor: '#059669',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  paddingHorizontal: 8,
                }}
              >
                <Ionicons name="add-circle" size={17} color="#FFFFFF" />
                <Text
                  style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '900' }}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  Place Tower Here
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {measureActive && (
          <View
            style={[
              styles.hudCard,
              {
                backgroundColor: colors.surfaceFloating,
                borderColor: colors.isDark ? '#FDE047' : '#D97706',
              },
            ]}
          >
            <View style={styles.hudTopRow}>
              <View style={styles.hudTitleGroup}>
                <View
                  style={[
                    styles.hudDot,
                    { backgroundColor: colors.isDark ? '#FDE047' : '#D97706' },
                  ]}
                />
                <Text
                  style={[
                    styles.hudKicker,
                    { color: colors.isDark ? '#FDE047' : '#B45309' },
                  ]}
                >
                  MEASURE MODE
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setMeasureActive(false)}
                style={[styles.hudDonePill, { backgroundColor: colors.surfaceAlt }]}
                accessibilityLabel="Exit Measure Mode"
              >
                <Ionicons name="checkmark" size={13} color={colors.text} />
                <Text style={[styles.hudDoneText, { color: colors.text }]}>Done</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.hudContentRow}>
              <View style={styles.hudTextCol}>
                <Text style={[styles.hudCoord, { color: colors.text }]}>
                  {measurePoints.length < 2
                    ? 'Tap map or towers to measure'
                    : `Total: ${formatDistance(measureStats.totalM)}`}
                </Text>
                {measurePoints.length >= 2 && (
                  <Text style={[styles.hudSub, { color: colors.textSecondary }]}>
                    Last: {formatDistance(measureStats.lastSegM)} ·{' '}
                    {Math.round(measureStats.lastBearing)}°{' '}
                    {bearingToCompass(measureStats.lastBearing)}
                    {measureStats.areaSqM > 0
                      ? ` · Area: ${formatArea(measureStats.areaSqM)}`
                      : ''}
                  </Text>
                )}
              </View>
              <View style={styles.hudActions}>
                <TouchableOpacity
                  onPress={() => setMeasurePoints((prev) => prev.slice(0, -1))}
                  style={[styles.hudBtn, { backgroundColor: colors.surfaceAlt }]}
                  accessibilityLabel="Undo Last Point"
                >
                  <Ionicons name="arrow-undo" size={16} color={colors.text} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setMeasurePoints([])}
                  style={[styles.hudBtn, { backgroundColor: colors.dangerSoft }]}
                  accessibilityLabel="Clear Measurement"
                >
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={async () => {
                    if (measurePoints.length >= 2) {
                      await Clipboard.setStringAsync(
                        `Distance: ${formatDistance(measureStats.totalM)} | Bearing: ${Math.round(measureStats.lastBearing)}° ${bearingToCompass(measureStats.lastBearing)}${measureStats.areaSqM > 0 ? ` | Area: ${formatArea(measureStats.areaSqM)}` : ''}`
                      );
                      showToastHint('Measurement copied!');
                    }
                  }}
                  style={[styles.hudBtn, { backgroundColor: colors.infoSoft }]}
                  accessibilityLabel="Copy Measurement"
                >
                  <Ionicons name="copy-outline" size={16} color={colors.primary} />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {mapMenuOpen && !hasActiveMode && (
          <View
            style={[
              styles.layerStrip,
              {
                backgroundColor: colors.surfaceFloating,
                borderColor: colors.isDark
                  ? 'rgba(148, 163, 184, 0.25)'
                  : colors.border,
              },
            ]}
          >
            {MAP_TYPES.map((mt) => {
              const active = mapType === mt.key;
              return (
                <TouchableOpacity
                  key={mt.key}
                  onPress={() => {
                    setMapType(mt.key);
                    setMapMenuOpen(false);
                  }}
                  style={[
                    styles.layerStripBtn,
                    {
                      backgroundColor: active ? colors.primary : 'transparent',
                    },
                  ]}
                >
                  <Ionicons
                    name={mt.icon}
                    size={13}
                    color={active ? colors.primaryText : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.layerStripText,
                      { color: active ? colors.primaryText : colors.text },
                    ]}
                  >
                    {mt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </SafeAreaView>

      {/* Minimal Google-Maps-style right controls (4 crisp circular buttons) */}
      <View style={[styles.rightControls, { bottom: 16 }]}>
        <TouchableOpacity
          onPress={() => setLayersVisible(true)}
          activeOpacity={0.82}
          style={[
            styles.circleFab,
            {
              backgroundColor: colors.surfaceFloating,
              borderColor: colors.isDark
                ? 'rgba(148, 163, 184, 0.28)'
                : colors.border,
            },
          ]}
          accessibilityLabel="Layers and Visible Lines"
        >
          <Ionicons name="layers-outline" size={20} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setToolsSheetVisible(true)}
          activeOpacity={0.82}
          style={[
            styles.circleFab,
            {
              backgroundColor: anyToolActive ? colors.primary : colors.surfaceFloating,
              borderColor: anyToolActive
                ? '#FDE047'
                : colors.isDark
                  ? 'rgba(148, 163, 184, 0.28)'
                  : colors.border,
            },
          ]}
          accessibilityLabel="Open Map Tools and Help"
        >
          <Ionicons
            name="apps-outline"
            size={20}
            color={anyToolActive ? colors.primaryText : colors.text}
          />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setFaultModalVisible(true)}
          activeOpacity={0.82}
          style={[
            styles.circleFab,
            {
              backgroundColor: '#DC2626',
              borderColor: '#FCA5A5',
            },
          ]}
          accessibilityLabel="Fault Locator TWFL"
        >
          <Ionicons name="flash" size={20} color="#FEF08A" />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleLocateMe}
          disabled={locating}
          activeOpacity={0.82}
          style={[
            styles.circleFab,
            {
              backgroundColor: locationGranted ? colors.primary : colors.surfaceFloating,
              borderColor: locationGranted
                ? colors.isDark
                  ? 'rgba(186, 230, 253, 0.55)'
                  : '#0369A1'
                : colors.isDark
                  ? 'rgba(148, 163, 184, 0.28)'
                  : colors.border,
            },
          ]}
          accessibilityLabel="My Live Location"
        >
          {locating ? (
            <ActivityIndicator
              size="small"
              color={locationGranted ? colors.primaryText : colors.primary}
            />
          ) : (
            <Ionicons
              name="locate"
              size={20}
              color={locationGranted ? colors.primaryText : colors.primary}
            />
          )}
        </TouchableOpacity>
      </View>

      {/* Left-side quick fit / welcoming empty-state onboarding card */}
      <View style={[styles.leftBottom, { bottom: 16 }]}>
        {lines.length === 0 ? (
          <View
            style={[
              styles.onboardingCard,
              {
                backgroundColor: colors.surfaceFloating,
                borderColor: colors.isDark
                  ? 'rgba(56, 189, 248, 0.28)'
                  : colors.border,
              },
            ]}
          >
            <View style={styles.onbHeaderRow}>
              <BrandLogo size={36} halo />
              <View style={{ flex: 1 }}>
                <Text style={[styles.onbTitle, { color: colors.text }]}>
                  No Lines Loaded
                </Text>
                <Text style={[styles.onbTag, { color: colors.primary }]}>
                  Quick Start Guide
                </Text>
              </View>
            </View>

            <View style={[styles.onbStepsBox, { backgroundColor: colors.isDark ? 'rgba(30, 41, 59, 0.7)' : colors.bg }]}>
              <Text style={[styles.onbStep, { color: colors.textSecondary }]}>
                <Text style={[styles.onbStepNum, { color: colors.primary }]}>1. </Text>
                Load sample lines or import .kml / .kmz
              </Text>
              <Text style={[styles.onbStep, { color: colors.textSecondary }]}>
                <Text style={[styles.onbStepNum, { color: colors.primary }]}>2. </Text>
                Tap any tower for details &amp; route
              </Text>
              <Text style={[styles.onbStep, { color: colors.textSecondary }]}>
                <Text style={[styles.onbStepNum, { color: colors.primary }]}>3. </Text>
                Use Fault &amp; Nearest for fast response
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleLoadQuickSamples}
              activeOpacity={0.85}
              style={[styles.onbPrimaryBtn, { backgroundColor: colors.primary }]}
            >
              <Ionicons name="sparkles" size={15} color={colors.primaryText} />
              <Text style={[styles.onbBtnText, { color: colors.primaryText }]}>
                Load Samples
              </Text>
            </TouchableOpacity>

            <View style={styles.onbSecondaryRow}>
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/lines')}
                activeOpacity={0.8}
                style={[
                  styles.onbSecondaryBtn,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <Ionicons name="cloud-upload-outline" size={14} color={colors.text} />
                <Text style={[styles.onbSecondaryText, { color: colors.text }]}>
                  Import KML
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setHelpVisible(true)}
                activeOpacity={0.8}
                style={[
                  styles.onbSecondaryBtn,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <Ionicons name="help-circle-outline" size={14} color={colors.primary} />
                <Text style={[styles.onbSecondaryText, { color: colors.text }]}>
                  Button Guide
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.bottomPillRow}>
            <TouchableOpacity
              onPress={() => {
                setSurveyMode((prev) => {
                  const next = !prev;
                  if (next) {
                    setMeasureActive(false);
                    showToastHint("Aim center dot & tap 'Place Tower Here'!");
                  }
                  return next;
                });
              }}
              activeOpacity={0.82}
              style={[
                styles.bottomPillBtn,
                {
                  backgroundColor: surveyMode ? '#059669' : colors.surfaceFloating,
                  borderColor: surveyMode ? '#A7F3D0' : colors.border,
                },
              ]}
            >
              <Ionicons
                name="add-circle"
                size={16}
                color={surveyMode ? '#FFFFFF' : colors.success}
              />
              <Text
                style={[
                  styles.fitAllText,
                  { color: surveyMode ? '#FFFFFF' : colors.text },
                ]}
                numberOfLines={1}
              >
                Add
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleNearestTower}
              disabled={nearestLoading}
              activeOpacity={0.82}
              style={[
                styles.bottomPillBtn,
                {
                  backgroundColor: colors.surfaceFloating,
                  borderColor: colors.border,
                },
              ]}
            >
              {nearestLoading ? (
                <ActivityIndicator size="small" color={colors.success} />
              ) : (
                <Ionicons name="pin" size={16} color={colors.success} />
              )}
              <Text style={[styles.fitAllText, { color: colors.text }]} numberOfLines={1}>
                Nearest
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={fitAllVisibleLines}
              activeOpacity={0.82}
              style={[
                styles.bottomPillBtn,
                {
                  backgroundColor: colors.surfaceFloating,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons name="scan" size={16} color={colors.primary} />
              <Text style={[styles.fitAllText, { color: colors.text }]} numberOfLines={1}>
                Fit ({visibleLineCount})
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Labeled Map Tools Drawer — clearly explains what every button does */}
      <Modal
        visible={toolsSheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setToolsSheetVisible(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={() => setToolsSheetVisible(false)}
          />
          <SafeAreaView
            edges={['bottom', 'left', 'right']}
            style={[
              styles.toolsSheet,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
            <View style={[styles.toolsHeader, { borderBottomColor: colors.border }]}>
              <BrandLogo size={34} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.toolsTitle, { color: colors.text }]}>
                  Map Tools & Controls
                </Text>
                <Text style={[styles.toolsSub, { color: colors.textMuted }]}>
                  Tap any card to toggle or open a field tool
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setToolsSheetVisible(false)}
                style={[styles.toolsCloseBtn, { backgroundColor: colors.surfaceAlt }]}
                accessibilityLabel="Done"
              >
                <Text style={[styles.toolsCloseText, { color: colors.text }]}>Done</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.toolsBody}
            >
              <Text style={[styles.toolsSection, { color: colors.textMuted }]}>
                MAP BACKGROUND STYLE
              </Text>
              <View style={styles.mapStyleGrid}>
                {MAP_TYPES.map((mt) => {
                  const active = mapType === mt.key;
                  return (
                    <TouchableOpacity
                      key={mt.key}
                      onPress={() => {
                        setMapType(mt.key);
                        setToolsSheetVisible(false);
                      }}
                      activeOpacity={0.8}
                      style={[
                        styles.mapStyleChip,
                        {
                          backgroundColor: active ? colors.primary : colors.bg,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={mt.icon}
                        size={15}
                        color={active ? colors.primaryText : colors.primary}
                      />
                      <Text
                        style={[
                          styles.mapStyleText,
                          { color: active ? colors.primaryText : colors.text },
                        ]}
                      >
                        {mt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.toolsSection, { color: colors.textMuted }]}>
                MEASUREMENT, VIEW & FIELD ACTIONS
              </Text>

              {[
                {
                  icon: 'analytics-outline' as const,
                  tint: '#0891B2',
                  title: 'Measure Distance & Area',
                  desc: 'Tap map or towers to measure span, total length, bearing° & area (m²/ha/ac).',
                  active: measureActive,
                  statusText: measureActive ? 'ON' : 'OFF',
                  onPress: () => {
                    setToolsSheetVisible(false);
                    setMeasureActive((prev) => {
                      const next = !prev;
                      if (next) {
                        setSurveyMode(false);
                        showToastHint('Measure ON: tap map or towers to measure distance & area');
                      }
                      return next;
                    });
                  },
                },
                {
                  icon: 'add-circle-outline' as const,
                  tint: '#475569',
                  title: 'Coordinate Crosshair',
                  desc: 'Show center target with live DD/DMS coordinates, copy & Elevation (RL).',
                  active: showCrosshair,
                  statusText: showCrosshair ? 'ON' : 'OFF',
                  onPress: () => {
                    setShowCrosshair((v) => !v);
                    setToolsSheetVisible(false);
                  },
                },
                {
                  icon: 'bookmark' as const,
                  tint: '#F59E0B',
                  title: `My Saved Places (${savedPlaces.length})`,
                  desc: 'Add, edit, delete & navigate to bookmarked gates, yards & fault spots.',
                  active: false,
                  onPress: () => {
                    setToolsSheetVisible(false);
                    setPlacesVisible(true);
                  },
                },
                {
                  icon: 'download-outline' as const,
                  tint: '#059669',
                  title: 'Export KML / KMZ / GeoJSON / GPX',
                  desc: 'Export selected lines or full map for Google Earth, My Maps, Sheets & GPS.',
                  active: false,
                  onPress: () => {
                    setToolsSheetVisible(false);
                    setExportVisible(true);
                  },
                },
                {
                  icon: 'cube-outline' as const,
                  tint: '#7C3AED',
                  title: '3D Tilt View',
                  desc: 'Switch between flat 2D (0°) and tilted 3D (55°) perspective (APK build).',
                  active: isTilted,
                  statusText: isTilted ? '3D 55°' : '2D 0°',
                  onPress: async () => {
                    const nextPitch = isTilted ? 0 : 55;
                    setIsTilted(!isTilted);
                    setToolsSheetVisible(false);
                    await mapRef.current?.setCameraPosition({
                      coordinates: lastCameraRef.current.center,
                      zoom: lastCameraRef.current.zoom,
                      pitch: nextPitch,
                      duration: 500,
                    });
                  },
                },
                {
                  icon: 'compass-outline' as const,
                  tint: '#0284C7',
                  title: `Reset North (${cameraTelemetry.bearing}°)`,
                  desc: 'Rotate the map compass straight back to 0° True North.',
                  active: false,
                  onPress: async () => {
                    setToolsSheetVisible(false);
                    await mapRef.current?.setCameraPosition({
                      coordinates: lastCameraRef.current.center,
                      zoom: lastCameraRef.current.zoom,
                      bearing: 0,
                      duration: 450,
                    });
                    showToastHint('Compass reset to North (0°)');
                  },
                },
                {
                  icon: (mode === 'dark'
                    ? 'moon'
                    : mode === 'light'
                      ? 'sunny'
                      : 'contrast-outline') as keyof typeof Ionicons.glyphMap,
                  tint: '#D97706',
                  title: `App Theme (${mode.toUpperCase()})`,
                  desc: 'Cycle between Dark, Light, and System appearance modes.',
                  active: false,
                  onPress: () => {
                    cycleMode();
                  },
                },
                {
                  icon: 'radio-button-on' as const,
                  tint: '#DC2626',
                  title: 'Approach Road Track Recorder',
                  desc: 'Record jeep/bike route to remote towers & export .KMZ / .GPX.',
                  active: false,
                  onPress: () => {
                    setToolsSheetVisible(false);
                    setTrackVisible(true);
                  },
                },
                {
                  icon: 'cloud-download-outline' as const,
                  tint: '#0891B2',
                  title: 'Cache Corridor Tiles Offline',
                  desc: 'Pre-save free map tiles before entering zero-network forest/rural areas.',
                  active: false,
                  onPress: () => {
                    setToolsSheetVisible(false);
                    setOfflineTilesVisible(true);
                  },
                },
                {
                  icon: 'settings-outline' as const,
                  tint: '#0EA5E9',
                  title: 'Settings',
                  desc: 'GPS zoom, Simple mode, theme & export defaults',
                  active: false,
                  onPress: () => {
                    setToolsSheetVisible(false);
                    router.push('/(tabs)/settings');
                  },
                },
                {
                  icon: 'help-circle-outline' as const,
                  tint: '#2563EB',
                  title: 'Full Button Guide & Help',
                  desc: 'Read plain-English help for every button on Map, Lines, Patrol & Export.',
                  active: false,
                  onPress: () => {
                    setToolsSheetVisible(false);
                    setHelpVisible(true);
                  },
                },
                {
                  icon: 'sparkles-outline' as const,
                  tint: '#0EA5E9',
                  title: 'Replay Welcome Tour',
                  desc: 'Quick 4-slide visual walkthrough of GridTrace features.',
                  active: false,
                  onPress: () => {
                    setToolsSheetVisible(false);
                    setTourVisible(true);
                  },
                },
                {
                  icon: 'information-circle-outline' as const,
                  tint: '#059669',
                  title: 'About GridTrace & Developer',
                  desc: 'App architecture, tech stack, feedback & creator info.',
                  active: false,
                  onPress: () => {
                    setToolsSheetVisible(false);
                    setAboutVisible(true);
                  },
                },
              ].map((tool) => (
                <TouchableOpacity
                  key={tool.title}
                  onPress={tool.onPress}
                  style={[
                    styles.toolCard,
                    {
                      backgroundColor: tool.active ? `${tool.tint}18` : colors.bg,
                      borderColor: tool.active ? tool.tint : colors.border,
                    },
                  ]}
                >
                  <View style={[styles.toolIconBox, { backgroundColor: `${tool.tint}22` }]}>
                    <Ionicons name={tool.icon} size={21} color={tool.tint} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.toolCardTitle, { color: colors.text }]}>
                      {tool.title}
                    </Text>
                    <Text style={[styles.toolCardDesc, { color: colors.textSecondary }]}>
                      {tool.desc}
                    </Text>
                  </View>
                  {tool.statusText ? (
                    <View
                      style={[
                        styles.statusPill,
                        { backgroundColor: tool.active ? tool.tint : colors.surfaceAlt },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          { color: tool.active ? '#FFFFFF' : colors.textSecondary },
                        ]}
                      >
                        {tool.statusText}
                      </Text>
                    </View>
                  ) : (
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  )}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>

      <TrackRecorderModal
        visible={trackVisible}
        onClose={() => setTrackVisible(false)}
      />

      <OfflineTilesModal
        visible={offlineTilesVisible}
        onClose={() => setOfflineTilesVisible(false)}
        lines={lines}
      />

      <WelcomeTourModal
        visible={tourVisible}
        onClose={() => setTourVisible(false)}
        onLoadSamples={() => {
          handleLoadQuickSamples();
        }}
        onImportFiles={() => router.push('/(tabs)/lines')}
      />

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

      <HelpGuideModal
        visible={helpVisible}
        onClose={() => setHelpVisible(false)}
        initialTab="map"
      />

      <ExportModal
        visible={exportVisible}
        onClose={() => setExportVisible(false)}
        lines={lines}
      />

      <LayersSheet
        visible={layersVisible}
        onClose={() => setLayersVisible(false)}
        lines={lines}
        voltageFilter={voltageFilter}
        onVoltageFilterChange={setVoltageFilter}
        layerOptions={layerOptions}
        onLayerOptionsChange={setLayerOptions}
        onFitToLine={fitToLine}
        onRefresh={refreshLines}
      />

      <TowerSheet
        tower={selectedTower}
        visible={towerSheetVisible}
        userLocation={userLocation}
        onClose={() => setTowerSheetVisible(false)}
        onNavigateAdjacent={handleNavigateAdjacent}
        onEditTower={(twr) => {
          setTowerSheetVisible(false);
          setEditingTower(twr);
          setSurveyCoord({ latitude: twr.latitude, longitude: twr.longitude });
        }}
        onDeleteTower={async (twr) => {
          setTowerSheetVisible(false);
          setSelectedTower(null);
          await deleteTowerById(twr.id);
          await refreshLines();
          showToastHint(`Deleted Loc ${twr.locNo} — spans recalculated.`);
        }}
      />

      <FaultLocatorModal
        visible={faultModalVisible}
        onClose={() => setFaultModalVisible(false)}
        lines={lines}
        onShowFaultOnMap={(est) => {
          setFaultEstimate(est);
          flyTo(est.interpolatedCoord, 16.5, 750);
          showToastHint(
            `Fault span: Loc ${est.fromTower.locNo} ↔ Loc ${est.toTower.locNo}`
          );
        }}
      />

      <PlacesModal
        visible={placesVisible}
        onClose={() => setPlacesVisible(false)}
        places={savedPlaces}
        targetCoord={centerCoord}
        onPlacesChanged={loadPlaces}
        onFlyToPlace={(place) => {
          flyTo({ latitude: place.latitude, longitude: place.longitude }, 17, 700);
          showToastHint(`Pinned: ${place.name}`);
        }}
      />

      <SurveyModal
        visible={Boolean(surveyCoord) || Boolean(editingTower)}
        onClose={() => {
          setSurveyCoord(null);
          setEditingTower(null);
        }}
        coord={surveyCoord}
        editingTower={editingTower}
        lines={lines}
        activeLineId={surveyLineId}
        onSelectActiveLine={setSurveyLineId}
        onSaved={async (_lineId, towerId, towerName) => {
          await refreshLines();
          const refreshed = await getTowerById(towerId);
          if (refreshed) {
            setSelectedTower(refreshed);
            flyTo({ latitude: refreshed.latitude, longitude: refreshed.longitude }, 17, 500);
          }
          showToastHint(
            editingTower
              ? `Updated ${towerName} — chainage recalculated!`
              : `Added ${towerName} & connected line!`
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 10,
    right: 10,
    paddingTop: 6,
    gap: 6,
    zIndex: 30,
  },
  statusStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1,
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 2 },
  },
  statusBrandChip: {
    paddingLeft: 7,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusChipText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  statusChipSep: {
    fontSize: 12,
    fontWeight: '700',
  },
  statusChipSub: {
    fontSize: 11,
    fontWeight: '700',
  },
  faultBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: 1.25,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  faultIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  faultBannerKicker: {
    color: '#FEF08A',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  faultBannerText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 1,
  },
  faultDoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  faultDoneText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  hintPill: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  hintText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  hudCard: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: 1.25,
    gap: 6,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  hudTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  hudTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hudDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  hudKicker: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.65,
  },
  hudDonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  hudDoneText: {
    fontSize: 11,
    fontWeight: '800',
  },
  hudContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hudTextCol: {
    flex: 1,
  },
  hudActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hudCoord: {
    fontSize: 13.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  hudSub: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 1,
  },
  hudBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudGpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 34,
    borderRadius: 10,
  },
  hudGpsBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  layerStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 4,
    gap: 4,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  layerStripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  layerStripText: {
    fontSize: 11,
    fontWeight: '800',
  },
  rightControls: {
    position: 'absolute',
    right: 10,
    alignItems: 'center',
    gap: 9,
    zIndex: 20,
  },
  circleFab: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.25,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  leftBottom: {
    position: 'absolute',
    left: 10,
    right: 68,
    alignItems: 'flex-start',
    zIndex: 20,
  },
  bottomPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  bottomPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.25,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  fitAllText: {
    fontSize: 12,
    fontWeight: '800',
  },
  onboardingCard: {
    width: '100%',
    maxWidth: 250,
    borderRadius: 15,
    borderWidth: 1.25,
    padding: 11,
    elevation: 7,
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
  },
  onbHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  onbTitle: {
    fontSize: 15,
    fontWeight: '900',
  },
  onbTag: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 1,
  },
  onbStepsBox: {
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 10,
    gap: 3,
  },
  onbStep: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '600',
  },
  onbStepNum: {
    fontWeight: '900',
  },
  onbPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 14,
    marginTop: 10,
  },
  onbBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  onbSecondaryRow: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 7,
  },
  onbSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  onbSecondaryText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  toolsSheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderTopWidth: 1,
    paddingBottom: 14,
  },
  sheetHandle: {
    width: 44,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginTop: 10,
  },
  toolsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toolsTitle: {
    fontSize: 18,
    fontWeight: '900',
  },
  toolsSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  toolsCloseBtn: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 10,
  },
  toolsCloseText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  toolsBody: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 20,
    gap: 9,
  },
  toolsSection: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.75,
    marginTop: 6,
    marginBottom: 3,
  },
  mapStyleGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  mapStyleChip: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    height: 42,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapStyleText: {
    fontSize: 12,
    fontWeight: '800',
  },
  toolCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
  },
  toolIconBox: {
    width: 40,
    height: 40,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolCardTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  toolCardDesc: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 9,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '900',
  },
});
