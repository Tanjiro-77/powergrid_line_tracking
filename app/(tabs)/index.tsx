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
import { BlurTargetView } from 'expo-blur';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AboutModal } from '@/src/components/AboutModal';
import {
  GlassGrabber,
  GlassIconButton,
  GlassPanel,
  GlassPress,
  GlassSegmentedControl,
  GlassSeparator,
  IosIconTile,
} from '@/src/components/AppleGlass';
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
import { QuickWalkBar } from '@/src/components/QuickWalkBar';
import { WalkToTowerHud } from '@/src/components/WalkToTowerHud';
import {
  hasSeenWelcomeTour,
  WelcomeTourModal,
} from '@/src/components/WelcomeTourModal';
import { useGrid } from '@/src/context/GridContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  addPatrolLog,
  deleteTowerById,
  findNearestTower,
  getAdjacentTower,
  getFaultHotspots,
  getSavedPlaces,
  getTowerById,
  getTowersForLine,
  getTowersInBounds,
  getVisiblePolygons,
  getVisiblePolylines,
} from '@/src/db/database';
import {
  FaultEstimate,
  FaultHotspot,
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
  buildCorridorPolygonCoords,
  cameraToViewportBounds,
  DEFAULT_ROW_WIDTH_M,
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
  const mapBlurRef = useRef<React.ComponentRef<typeof View> | null>(null);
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
  const [hotspots, setHotspots] = useState<FaultHotspot[]>([]);
  const [showCompassHud, setShowCompassHud] = useState(false);
  const [quickWalkTowers, setQuickWalkTowers] = useState<Tower[]>([]);
  const [quickWalkIdx, setQuickWalkIdx] = useState(0);
  const [quickWalkBusy, setQuickWalkBusy] = useState(false);

  // Self-Mapping / Field Survey Builder state
  const [surveyMode, setSurveyMode] = useState(false);
  const [surveyCoord, setSurveyCoord] = useState<LatLng | null>(null);
  const [editingTower, setEditingTower] = useState<Tower | null>(null);
  const [surveyLineId, setSurveyLineId] = useState('');
  const [surveyLastTower, setSurveyLastTower] = useState<Tower | null>(null);
  const surveyModeRef = useRef(false);

  const loadPlaces = useCallback(async () => {
    try {
      const [rows, hs] = await Promise.all([getSavedPlaces(), getFaultHotspots(2)]);
      setSavedPlaces(rows);
      setHotspots(hs);
    } catch {
      setSavedPlaces([]);
      setHotspots([]);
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
        includePatrolStatus: Boolean(layerOptions.patrolHeatmap),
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
            // Also alert distinctly when approaching a repeat-fault hotspot span
            for (const hs of hotspots) {
              if (hs.latitude === null || hs.longitude === null) continue;
              const hd = haversineMeters(here, { latitude: hs.latitude, longitude: hs.longitude });
              if (hd <= settings.proximityRadiusM * 1.5) {
                const key = `hs_${hs.lineId}_${hs.fromTowerLoc}`;
                const lastHsTs = lastRadarAlertRef.current[key] || 0;
                if (now - lastHsTs > 120000) {
                  lastRadarAlertRef.current[key] = now;
                  Vibration.vibrate([0, 200, 120, 200]);
                  showGridToast(
                    `🔥 Repeat-Fault Hotspot: Loc ${hs.fromTowerLoc}–${hs.toTowerLoc} (${Math.round(hd)} m)`,
                    'warning',
                    4000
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
  const anyToolActive = measureActive || showCrosshair || isTilted || showCompassHud || quickWalkTowers.length > 0;

  const rowCorridors = useMemo(() => {
    if (!layerOptions.rowCorridor || polylines.length === 0) return [];
    const lineById = new Map(lines.map((l) => [l.id, l]));
    return polylines
      .map((pl) => {
        const line = lineById.get(pl.lineId);
        const widthM = DEFAULT_ROW_WIDTH_M[line?.voltageClass || 'OTHER'] ?? 20;
        const coords = buildCorridorPolygonCoords(pl.coordinates, widthM);
        return {
          color: pl.color || line?.color || '#F59E0B',
          coordinates: coords,
        };
      })
      .filter((rc) => rc.coordinates.length >= 3);
  }, [layerOptions.rowCorridor, polylines, lines]);

  const startQuickWalk = useCallback(async () => {
    const targetLineId = selectedTower?.lineId || lines.find((l) => l.visible)?.id || lines[0]?.id;
    if (!targetLineId) {
      showToastHint('Import a line first to start Quick-Walk Patrol');
      return;
    }
    const list = await getTowersForLine(targetLineId);
    if (list.length === 0) {
      showToastHint('Selected line has no towers');
      return;
    }
    const startIdx = selectedTower ? Math.max(0, list.findIndex((t) => t.id === selectedTower.id)) : 0;
    setQuickWalkTowers(list);
    setQuickWalkIdx(startIdx);
    const t = list[startIdx];
    flyTo({ latitude: t.latitude, longitude: t.longitude }, Math.max(16.5, lastCameraRef.current.zoom));
    showToastHint(`Quick-Walk started (${list.length} towers)`);
  }, [selectedTower, lines, flyTo]);

  const handleQuickWalkLog = useCallback(
    async (status: 'OK' | 'Insulator/Hardware') => {
      const cur = quickWalkTowers[quickWalkIdx];
      if (!cur || quickWalkBusy) return;
      setQuickWalkBusy(true);
      try {
        await addPatrolLog({
          tower: cur,
          status,
          remark: status === 'OK' ? 'Quick-Walk OK' : 'Flagged during Quick-Walk',
        });
        await refreshLines();
        showToastHint(`Loc ${cur.locNo || cur.name} → ${status}`);
        if (quickWalkIdx < quickWalkTowers.length - 1) {
          const nextIdx = quickWalkIdx + 1;
          setQuickWalkIdx(nextIdx);
          const nt = quickWalkTowers[nextIdx];
          flyTo({ latitude: nt.latitude, longitude: nt.longitude }, Math.max(16.5, lastCameraRef.current.zoom));
        }
      } finally {
        setQuickWalkBusy(false);
      }
    },
    [quickWalkTowers, quickWalkIdx, quickWalkBusy, refreshLines, flyTo]
  );

  const compassTarget = faultEstimate
    ? {
        coord: faultEstimate.interpolatedCoord,
        label: `Fault ${faultEstimate.inputDistanceKm.toFixed(2)} km`,
      }
    : selectedTower
      ? {
          coord: { latitude: selectedTower.latitude, longitude: selectedTower.longitude },
          label: `Loc ${selectedTower.locNo || selectedTower.name}`,
        }
      : quickWalkTowers[quickWalkIdx]
        ? {
            coord: {
              latitude: quickWalkTowers[quickWalkIdx].latitude,
              longitude: quickWalkTowers[quickWalkIdx].longitude,
            },
            label: `Loc ${quickWalkTowers[quickWalkIdx].locNo || quickWalkTowers[quickWalkIdx].name}`,
          }
        : null;

  return (
    <View style={styles.root}>
      <BlurTargetView ref={mapBlurRef} style={StyleSheet.absoluteFill}>
        <TransmissionMap
          mapRef={mapRef}
          initialCenter={DEFAULT_CENTER}
          initialZoom={DEFAULT_ZOOM}
          mapType={mapType}
          locationGranted={locationGranted}
          userLocation={userLocation}
          polylines={polylines}
          polygons={polygons}
          rowCorridors={rowCorridors}
          hotspots={hotspots}
          patrolHeatmap={Boolean(layerOptions.patrolHeatmap)}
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
      </BlurTargetView>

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
          blurTarget={mapBlurRef}
        />

        {!hasActiveMode && (
          <View style={styles.statusStripRow}>
            <GlassPanel
              floating
              radius={18}
              intensity={52}
              blurTarget={mapBlurRef}
              style={
                mapMenuOpen
                  ? { borderColor: colors.primary, borderTopColor: colors.primary }
                  : undefined
              }
            >
              <TouchableOpacity
                onPress={() => setMapMenuOpen((prev) => !prev)}
                activeOpacity={0.78}
                style={[
                  styles.statusChip,
                  mapMenuOpen && { backgroundColor: colors.primary },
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
            </GlassPanel>

            <GlassPanel
              floating
              radius={18}
              intensity={52}
              blurTarget={mapBlurRef}
            >
              <TouchableOpacity
                onPress={() => setLayersVisible(true)}
                activeOpacity={0.78}
                style={[styles.statusChip, styles.statusBrandChip]}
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
            </GlassPanel>
          </View>
        )}

        {faultEstimate && (
          <View
            style={[
              styles.faultBanner,
              {
                backgroundColor: colors.isDark ? '#8E1A1A' : '#FF3B30',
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
          <GlassPanel
            floating
            strong
            radius={22}
            intensity={58}
            blurTarget={mapBlurRef}
            style={{ borderColor: colors.isDark ? 'rgba(10,132,255,0.45)' : 'rgba(0,122,255,0.34)' }}
            contentStyle={styles.hudCard}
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
          </GlassPanel>
        )}

        {surveyMode && (
          <GlassPanel
            floating
            strong
            radius={22}
            intensity={58}
            blurTarget={mapBlurRef}
            style={{
              borderColor: colors.isDark ? 'rgba(48,209,88,0.48)' : 'rgba(52,199,89,0.42)',
            }}
            contentStyle={styles.hudCard}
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
                style={[styles.hudDonePill, { backgroundColor: colors.successSoft }]}
                accessibilityLabel="Exit Survey Mode"
              >
                <Ionicons name="close" size={13} color={colors.success} />
                <Text style={[styles.hudDoneText, { color: colors.success }]}>
                  Exit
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
                contentContainerStyle={styles.surveyLineScroll}
              >
                {lines.map((l) => {
                  const active = (surveyLineId || lines[0]?.id) === l.id;
                  return (
                    <TouchableOpacity
                      key={l.id}
                      onPress={() => setSurveyLineId(l.id)}
                      style={[
                        styles.surveyLineChip,
                        {
                          backgroundColor: active ? l.color : colors.surfaceAlt,
                          borderColor: active ? l.color : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.surveyLineChipText,
                          { color: active ? '#FFFFFF' : colors.text },
                        ]}
                        numberOfLines={1}
                      >
                        {l.voltageLabel} · {l.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
            <View style={styles.surveyActionRow}>
              <TouchableOpacity
                onPress={async () => {
                  const pos = await ensureLocationPermission(true);
                  if (pos) {
                    setCenterCoord(pos);
                    await flyTo(pos, settings.gpsZoomLevel, 500);
                  }
                }}
                style={[styles.hudGpsBtn, { backgroundColor: colors.primary }]}
              >
                <Ionicons name="locate" size={14} color="#FFFFFF" />
                <Text style={styles.hudGpsBtnText}>GPS</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setSurveyCoord(lastCameraRef.current.center)}
                style={styles.surveyPlaceBtn}
              >
                <Ionicons name="add-circle" size={17} color="#FFFFFF" />
                <Text
                  style={styles.surveyPlaceText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  Place Tower Here
                </Text>
              </TouchableOpacity>
            </View>
          </GlassPanel>
        )}

        {measureActive && (
          <GlassPanel
            floating
            strong
            radius={22}
            intensity={58}
            blurTarget={mapBlurRef}
            style={{
              borderColor: colors.isDark ? 'rgba(255,214,10,0.48)' : 'rgba(217,119,6,0.40)',
            }}
            contentStyle={styles.hudCard}
          >
            <View style={styles.hudTopRow}>
              <View style={styles.hudTitleGroup}>
                <View
                  style={[
                    styles.hudDot,
                    { backgroundColor: colors.isDark ? '#FFD60A' : '#FF9500' },
                  ]}
                />
                <Text
                  style={[
                    styles.hudKicker,
                    { color: colors.isDark ? '#FFD60A' : '#B25000' },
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
          </GlassPanel>
        )}

        {mapMenuOpen && !hasActiveMode && (
          <GlassPanel
            floating
            strong
            radius={18}
            intensity={58}
            blurTarget={mapBlurRef}
            contentStyle={styles.layerStrip}
          >
            <GlassSegmentedControl
              value={mapType}
              onChange={(next) => {
                setMapType(next);
                setMapMenuOpen(false);
              }}
              options={MAP_TYPES.map((mt) => ({
                key: mt.key,
                label: mt.label,
                icon: mt.icon,
              }))}
              style={styles.layerSegmentOverride}
            />
          </GlassPanel>
        )}
      </SafeAreaView>

      {/* Walk-to-Tower Live Compass Arrow HUD */}
      {showCompassHud && compassTarget && (
        <View style={{ position: 'absolute', left: 12, right: 68, bottom: quickWalkTowers.length > 0 ? 128 : 74, zIndex: 18 }}>
          <WalkToTowerHud
            userLocation={userLocation}
            target={compassTarget.coord}
            targetLabel={compassTarget.label}
            onClose={() => setShowCompassHud(false)}
          />
        </View>
      )}

      {/* One-handed Quick-Walk Patrol Bar */}
      {quickWalkTowers.length > 0 && quickWalkTowers[quickWalkIdx] && (
        <View style={{ position: 'absolute', left: 12, right: 68, bottom: 70, zIndex: 19 }}>
          <QuickWalkBar
            tower={quickWalkTowers[quickWalkIdx]}
            index={quickWalkIdx}
            total={quickWalkTowers.length}
            busy={quickWalkBusy}
            onPrev={() => {
              const prevIdx = Math.max(0, quickWalkIdx - 1);
              setQuickWalkIdx(prevIdx);
              const t = quickWalkTowers[prevIdx];
              flyTo({ latitude: t.latitude, longitude: t.longitude }, Math.max(16.5, lastCameraRef.current.zoom));
            }}
            onNext={() => {
              const nextIdx = Math.min(quickWalkTowers.length - 1, quickWalkIdx + 1);
              setQuickWalkIdx(nextIdx);
              const t = quickWalkTowers[nextIdx];
              flyTo({ latitude: t.latitude, longitude: t.longitude }, Math.max(16.5, lastCameraRef.current.zoom));
            }}
            onMarkOk={() => handleQuickWalkLog('OK')}
            onMarkIssue={() => handleQuickWalkLog('Insulator/Hardware')}
            onExit={() => setQuickWalkTowers([])}
          />
        </View>
      )}

      {/* Apple iOS 26 Liquid Glass right controls (4 spring-animated blur orbs) */}
      <View style={[styles.rightControls, { bottom: 16 }]}>
        <GlassIconButton
          icon="layers-outline"
          color={colors.text}
          size={20}
          diameter={44}
          blurTarget={mapBlurRef}
          onPress={() => setLayersVisible(true)}
          accessibilityLabel="Layers and Visible Lines"
        />
        <GlassIconButton
          icon="apps-outline"
          color={colors.text}
          size={20}
          diameter={44}
          active={anyToolActive}
          blurTarget={mapBlurRef}
          onPress={() => setToolsSheetVisible(true)}
          accessibilityLabel="Open Map Tools and Help"
        />
        <GlassIconButton
          icon="flash"
          danger
          size={20}
          diameter={44}
          onPress={() => setFaultModalVisible(true)}
          accessibilityLabel="Fault Locator TWFL"
        />
        <GlassIconButton
          icon={locating ? 'hourglass-outline' : 'locate'}
          active={locationGranted}
          disabled={locating}
          size={20}
          diameter={44}
          blurTarget={mapBlurRef}
          onPress={handleLocateMe}
          accessibilityLabel="My Live Location"
        />
      </View>

      {/* Left-side floating Liquid Glass action capsule / onboarding card */}
      <View style={[styles.leftBottom, { bottom: 14 }]}>
        {lines.length === 0 ? (
          <GlassPanel
            floating
            strong
            radius={22}
            intensity={60}
            blurTarget={mapBlurRef}
            style={styles.onboardingCardOuter}
            contentStyle={styles.onboardingCard}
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

            <View
              style={[
                styles.onbStepsBox,
                {
                  backgroundColor: colors.isDark
                    ? 'rgba(118, 118, 128, 0.20)'
                    : 'rgba(118, 118, 128, 0.10)',
                },
              ]}
            >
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
          </GlassPanel>
        ) : (
          <GlassPanel
            floating
            radius={22}
            intensity={56}
            blurTarget={mapBlurRef}
            contentStyle={styles.bottomDock}
          >
            <GlassPress
              containerStyle={styles.dockFlex}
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
              style={[
                styles.dockBtn,
                surveyMode && { backgroundColor: '#34C759' },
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
            </GlassPress>

            <View style={[styles.dockSep, { backgroundColor: colors.separator }]} />

            <GlassPress
              containerStyle={styles.dockFlex}
              onPress={handleNearestTower}
              disabled={nearestLoading}
              style={styles.dockBtn}
            >
              {nearestLoading ? (
                <ActivityIndicator size="small" color={colors.success} />
              ) : (
                <Ionicons name="pin" size={16} color={colors.success} />
              )}
              <Text style={[styles.fitAllText, { color: colors.text }]} numberOfLines={1}>
                Nearest
              </Text>
            </GlassPress>

            <View style={[styles.dockSep, { backgroundColor: colors.separator }]} />

            <GlassPress
              containerStyle={styles.dockFlex}
              onPress={fitAllVisibleLines}
              style={styles.dockBtn}
            >
              <Ionicons name="scan" size={16} color={colors.primary} />
              <Text style={[styles.fitAllText, { color: colors.text }]} numberOfLines={1}>
                Fit ({visibleLineCount})
              </Text>
            </GlassPress>
          </GlassPanel>
        )}
      </View>

      {/* Apple iOS 26 Inset Grouped Map Tools Sheet */}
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
              {
                backgroundColor: colors.bg,
                borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
              },
            ]}
          >
            <GlassGrabber />
            <View style={[styles.toolsHeader, { borderBottomColor: colors.separator }]}>
              <BrandLogo size={34} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.toolsTitle, { color: colors.text }]}>
                  Map Tools
                </Text>
                <Text style={[styles.toolsSub, { color: colors.textMuted }]}>
                  Tap any tool to toggle or open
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
                MAP STYLE
              </Text>
              <GlassSegmentedControl
                value={mapType}
                onChange={(next) => {
                  setMapType(next);
                  setToolsSheetVisible(false);
                }}
                options={MAP_TYPES.map((mt) => ({
                  key: mt.key,
                  label: mt.label,
                  icon: mt.icon,
                }))}
                style={{ marginHorizontal: 0, marginBottom: 6 }}
              />

              {(
                [
                  {
                    heading: 'FIELD & VIEW',
                    rows: [
                    {
                      icon: 'analytics-outline' as const,
                      bg: '#30B0C7',
                      title: 'Measure Distance & Area',
                      desc: 'Tap map or towers for span, bearing° & area.',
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
                      bg: '#636366',
                      title: 'Coordinate Crosshair',
                      desc: 'Center reticle with DD/DMS, copy & RL lookup.',
                      active: showCrosshair,
                      statusText: showCrosshair ? 'ON' : 'OFF',
                      onPress: () => {
                        setShowCrosshair((v) => !v);
                        setToolsSheetVisible(false);
                      },
                    },
                    {
                      icon: 'bookmark' as const,
                      bg: '#FF9500',
                      title: `My Saved Places (${savedPlaces.length})`,
                      desc: 'Bookmarked gates, yards & fault spots.',
                      active: false,
                      onPress: () => {
                        setToolsSheetVisible(false);
                        setPlacesVisible(true);
                      },
                    },
                    {
                      icon: 'cube-outline' as const,
                      bg: '#AF52DE',
                      title: '3D Tilt View',
                      desc: 'Toggle 2D (0°) and 3D (55°) perspective (APK build).',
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
                      bg: '#007AFF',
                      title: `Reset North (${cameraTelemetry.bearing}°)`,
                      desc: 'Rotate map compass back to 0° True North.',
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
                  ],
                },
                {
                  heading: 'DATA & OFFLINE',
                  rows: [
                    {
                      icon: 'download-outline' as const,
                      bg: '#34C759',
                      title: 'Export KML / KMZ / GeoJSON / GPX',
                      desc: 'Google Earth, My Maps, Sheets & GPS files.',
                      active: false,
                      onPress: () => {
                        setToolsSheetVisible(false);
                        setExportVisible(true);
                      },
                    },
                    {
                      icon: 'radio-button-on' as const,
                      bg: '#FF3B30',
                      title: 'Approach Road Track Recorder',
                      desc: 'Record jeep/bike route & export .KMZ / .GPX.',
                      active: false,
                      onPress: () => {
                        setToolsSheetVisible(false);
                        setTrackVisible(true);
                      },
                    },
                    {
                      icon: 'cloud-download-outline' as const,
                      bg: '#32ADE6',
                      title: 'Cache Corridor Tiles Offline',
                      desc: 'Pre-save tiles for zero-network areas.',
                      active: false,
                      onPress: () => {
                        setToolsSheetVisible(false);
                        setOfflineTilesVisible(true);
                      },
                    },
                    {
                      icon: 'walk-outline' as const,
                      bg: '#34C759',
                      title: quickWalkTowers.length > 0 ? 'Stop Quick-Walk Patrol' : 'Quick-Walk Patrol Mode',
                      desc: 'One-handed Prev · OK · Issue · Next strip.',
                      active: quickWalkTowers.length > 0,
                      onPress: () => {
                        setToolsSheetVisible(false);
                        if (quickWalkTowers.length > 0) {
                          setQuickWalkTowers([]);
                        } else {
                          startQuickWalk().catch(() => {});
                        }
                      },
                    },
                    {
                      icon: 'compass-outline' as const,
                      bg: '#007AFF',
                      title: showCompassHud ? 'Hide Walk-to-Tower Arrow' : 'Walk-to-Tower Compass Arrow',
                      desc: 'Live bearing arrow & distance to tower/fault.',
                      active: showCompassHud,
                      onPress: () => {
                        setToolsSheetVisible(false);
                        setShowCompassHud((prev) => !prev);
                      },
                    },
                  ],
                },
                {
                  heading: 'APP & HELP',
                  rows: [
                    {
                      icon: (mode === 'dark'
                        ? 'moon'
                        : mode === 'light'
                          ? 'sunny'
                          : 'contrast-outline') as keyof typeof Ionicons.glyphMap,
                      bg: '#FF9500',
                      title: `App Theme (${mode.toUpperCase()})`,
                      desc: 'Cycle Dark, Light & System modes.',
                      active: false,
                      onPress: () => {
                        cycleMode();
                      },
                    },
                    {
                      icon: 'settings-outline' as const,
                      bg: '#8E8E93',
                      title: 'Settings',
                      desc: 'GPS zoom, Simple mode & export defaults.',
                      active: false,
                      onPress: () => {
                        setToolsSheetVisible(false);
                        router.push('/(tabs)/settings');
                      },
                    },
                    {
                      icon: 'help-circle-outline' as const,
                      bg: '#007AFF',
                      title: 'Full Button Guide & Help',
                      desc: 'Plain-English help for every tab & button.',
                      active: false,
                      onPress: () => {
                        setToolsSheetVisible(false);
                        setHelpVisible(true);
                      },
                    },
                    {
                      icon: 'sparkles-outline' as const,
                      bg: '#5856D6',
                      title: 'Replay Welcome Tour',
                      desc: 'Quick 4-slide visual walkthrough.',
                      active: false,
                      onPress: () => {
                        setToolsSheetVisible(false);
                        setTourVisible(true);
                      },
                    },
                    {
                      icon: 'information-circle-outline' as const,
                      bg: '#34C759',
                      title: 'About GridTrace & Developer',
                      desc: 'Architecture, stack & creator info.',
                      active: false,
                      onPress: () => {
                        setToolsSheetVisible(false);
                        setAboutVisible(true);
                      },
                    },
                  ],
                },
              ] as {
                heading: string;
                rows: {
                  icon: keyof typeof Ionicons.glyphMap;
                  bg: string;
                  title: string;
                  desc: string;
                  active: boolean;
                  statusText?: string;
                  onPress: () => void;
                }[];
              }[]).map((section) => (
                <View key={section.heading}>
                  <Text style={[styles.toolsSection, { color: colors.textMuted }]}>
                    {section.heading}
                  </Text>
                  <View
                    style={[
                      styles.toolGroupCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                        borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                      },
                    ]}
                  >
                    {section.rows.map((tool, idx) => (
                      <View key={tool.title}>
                        <TouchableOpacity
                          activeOpacity={0.72}
                          onPress={tool.onPress}
                          style={styles.toolGroupRow}
                        >
                          <IosIconTile icon={tool.icon} bg={tool.bg} size={30} iconSize={16} />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text
                              style={[styles.toolRowTitle, { color: colors.text }]}
                              numberOfLines={1}
                            >
                              {tool.title}
                            </Text>
                            <Text
                              style={[styles.toolRowDesc, { color: colors.textMuted }]}
                              numberOfLines={1}
                            >
                              {tool.desc}
                            </Text>
                          </View>
                          {tool.statusText ? (
                            <View
                              style={[
                                styles.statusPill,
                                {
                                  backgroundColor: tool.active
                                    ? tool.bg
                                    : colors.surfaceAlt,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.statusPillText,
                                  {
                                    color: tool.active
                                      ? '#FFFFFF'
                                      : colors.textSecondary,
                                  },
                                ]}
                              >
                                {tool.statusText}
                              </Text>
                            </View>
                          ) : (
                            <Ionicons
                              name="chevron-forward"
                              size={17}
                              color={colors.textMuted}
                              style={{ opacity: 0.7 }}
                            />
                          )}
                        </TouchableOpacity>
                        {idx < section.rows.length - 1 && (
                          <GlassSeparator insetLeft={56} />
                        )}
                      </View>
                    ))}
                  </View>
                </View>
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
    gap: 7,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6.5,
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
    fontWeight: '700',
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
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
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
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  faultDoneText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  hudCard: {
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 7,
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
    fontWeight: '800',
    letterSpacing: 0.65,
  },
  hudDonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 12,
  },
  hudDoneText: {
    fontSize: 11,
    fontWeight: '700',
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
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  hudSub: {
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 1,
  },
  hudBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudGpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 13,
    height: 38,
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  hudGpsBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  surveyLineScroll: {
    gap: 6,
    marginTop: 2,
  },
  surveyLineChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 180,
  },
  surveyLineChipText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  surveyActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  surveyPlaceBtn: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: '#34C759',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  surveyPlaceText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  layerStrip: {
    padding: 4,
  },
  layerSegmentOverride: {
    marginHorizontal: 0,
    marginBottom: 0,
    height: 36,
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  rightControls: {
    position: 'absolute',
    right: 10,
    alignItems: 'center',
    gap: 9,
    zIndex: 20,
  },
  leftBottom: {
    position: 'absolute',
    left: 10,
    right: 68,
    alignItems: 'flex-start',
    zIndex: 20,
  },
  bottomDock: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    width: '100%',
    maxWidth: 266,
  },
  dockFlex: {
    flex: 1,
    height: '100%',
  },
  dockBtn: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4.5,
    paddingHorizontal: 6,
  },
  dockSep: {
    width: StyleSheet.hairlineWidth,
    height: 22,
  },
  fitAllText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  onboardingCardOuter: {
    width: '100%',
    maxWidth: 256,
  },
  onboardingCard: {
    padding: 13,
  },
  onbHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  onbTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  onbTag: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  onbStepsBox: {
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 10,
    gap: 3,
  },
  onbStep: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '500',
  },
  onbStepNum: {
    fontWeight: '800',
  },
  onbPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 14,
    borderCurve: 'continuous',
    marginTop: 10,
  },
  onbBtnText: {
    fontSize: 13,
    fontWeight: '700',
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
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  onbSecondaryText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  toolsSheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingBottom: 14,
    overflow: 'hidden',
  },
  toolsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toolsTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  toolsSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  toolsCloseBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
  },
  toolsCloseText: {
    fontSize: 13,
    fontWeight: '700',
  },
  toolsBody: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 22,
  },
  toolsSection: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.65,
    marginTop: 12,
    marginBottom: 6,
    marginLeft: 4,
  },
  toolGroupCard: {
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  toolGroupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  toolRowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  toolRowDesc: {
    fontSize: 12,
    marginTop: 1,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
});
