import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FaultLocatorModal } from '@/src/components/FaultLocatorModal';
import { LayersSheet } from '@/src/components/LayersSheet';
import { PlacesModal } from '@/src/components/PlacesModal';
import { SearchBar } from '@/src/components/SearchBar';
import { SurveyModal } from '@/src/components/SurveyModal';
import { TowerSheet } from '@/src/components/TowerSheet';
import {
  MapCameraMove,
  MapViewHandle,
  TransmissionMap,
} from '@/src/components/TransmissionMap';
import { useGrid } from '@/src/context/GridContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  deleteTowerById,
  findNearestTower,
  getAdjacentTower,
  getSavedPlaces,
  getTowerById,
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
import { fetchRoadRoutePreview } from '@/src/utils/navigation';

// Default center: Meerut / Western UP POWERGRID EHV hub
const DEFAULT_CENTER: LatLng = { latitude: 29.085, longitude: 77.715 };
const DEFAULT_ZOOM = 12;

const MAP_TYPES: { key: MapLayerType; label: string }[] = [
  { key: 'HYBRID', label: 'Hybrid' },
  { key: 'SATELLITE', label: 'Sat' },
  { key: 'TERRAIN', label: 'Terrain' },
  { key: 'NORMAL', label: 'Map' },
];

export default function MapScreen() {
  const { colors, cycleMode, mode } = useTheme();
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

  const [mapType, setMapType] = useState<MapLayerType>('HYBRID');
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

  const [roadRouteCoords, setRoadRouteCoords] = useState<LatLng[]>([]);
  const [routeSummary, setRouteSummary] = useState<{
    distanceText: string;
    durationText: string;
  } | null>(null);

  const [cameraTelemetry, setCameraTelemetry] = useState({ zoom: DEFAULT_ZOOM, tilt: 0, bearing: 0 });
  const [centerCoord, setCenterCoord] = useState<LatLng>(DEFAULT_CENTER);
  const [hintText, setHintText] = useState<string | null>(null);
  const [isTilted, setIsTilted] = useState(false);

  // Google Earth-style BEAST tools state
  const [mapMenuOpen, setMapMenuOpen] = useState(false);
  const [measureActive, setMeasureActive] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<LatLng[]>([]);
  const [showCrosshair, setShowCrosshair] = useState(false);
  const [crosshairElev, setCrosshairElev] = useState<number | null>(null);
  const [elevLoading, setElevLoading] = useState(false);
  const [placesVisible, setPlacesVisible] = useState(false);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);

  // Self-Mapping / Field Survey Builder state
  const [surveyMode, setSurveyMode] = useState(false);
  const [surveyCoord, setSurveyCoord] = useState<LatLng | null>(null);
  const [editingTower, setEditingTower] = useState<Tower | null>(null);
  const [surveyLineId, setSurveyLineId] = useState('');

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

  const showToastHint = useCallback((msg: string) => {
    setHintText(msg);
    setTimeout(() => {
      setHintText((cur) => (cur === msg ? null : cur));
    }, 3200);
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
        setCameraTelemetry({
          zoom: Math.round(event.zoom * 10) / 10,
          tilt: Math.round(event.tilt),
          bearing: Math.round(((event.bearing % 360) + 360) % 360),
        });
        setCenterCoord({ latitude: lat, longitude: lng });
        setCrosshairElev(null);
        loadViewportTowers({ latitude: lat, longitude: lng }, event.zoom).catch(() => {});
      }, 240);
    },
    [loadViewportTowers]
  );

  const ensureLocationPermission = useCallback(async (): Promise<LatLng | null> => {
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
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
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
      const coord = await ensureLocationPermission();
      if (coord) {
        await flyTo(coord, 16, 650);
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
        17,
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

  const handlePreviewRoute = useCallback(
    async (tower: Tower) => {
      const origin = userLocation || (await ensureLocationPermission());
      if (!origin) return;
      const route = await fetchRoadRoutePreview(origin, {
        latitude: tower.latitude,
        longitude: tower.longitude,
      });
      setRoadRouteCoords(route.coordinates);
      setRouteSummary({
        distanceText: route.distanceText,
        durationText: route.durationText,
      });
      showToastHint(`Route: ${route.distanceText} · ${route.durationText}`);
    },
    [userLocation, ensureLocationPermission, showToastHint]
  );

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

  const cycleMapType = () => {
    const idx = MAP_TYPES.findIndex((m) => m.key === mapType);
    const next = MAP_TYPES[(idx + 1) % MAP_TYPES.length];
    setMapType(next.key);
  };

  return (
    <View style={styles.root}>
      <TransmissionMap
        mapRef={mapRef}
        initialCenter={DEFAULT_CENTER}
        initialZoom={DEFAULT_ZOOM}
        mapType={mapType}
        locationGranted={locationGranted}
        polylines={polylines}
        polygons={polygons}
        towers={visibleTowers}
        selectedTower={selectedTower}
        faultEstimate={faultEstimate}
        roadRouteCoords={roadRouteCoords}
        measurePoints={measurePoints}
        savedPlaces={savedPlaces}
        showCrosshair={showCrosshair}
        showPolylines={layerOptions.polylines}
        onCameraMove={handleCameraMove}
        onMarkerPress={handleMarkerPress}
        onMapPress={surveyMode || measureActive ? handleMapPress : undefined}
        onPlacePress={(place) => {
          flyTo({ latitude: place.latitude, longitude: place.longitude }, 16.5, 600);
          showToastHint(`${place.name} (${place.category})`);
        }}
        onMapLoaded={() => {
          loadViewportTowers(lastCameraRef.current.center, lastCameraRef.current.zoom).catch(
            () => {}
          );
        }}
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

        {faultEstimate && (
          <View
            style={[
              styles.faultBanner,
              { backgroundColor: colors.danger, borderColor: '#FEF08A' },
            ]}
          >
            <Ionicons name="flash" size={16} color="#FEF08A" />
            <Text style={styles.faultBannerText} numberOfLines={1}>
              TWFL {faultEstimate.inputDistanceKm.toFixed(2)} km: Loc{' '}
              {faultEstimate.fromTower.locNo} ↔ {faultEstimate.toTower.locNo}
            </Text>
            <TouchableOpacity
              onPress={() => setFaultEstimate(null)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={19} color="#FFFFFF" />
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
            <View style={{ flex: 1 }}>
              <Text style={[styles.hudCoord, { color: colors.text }]}>
                {formatDD(centerCoord.latitude, centerCoord.longitude, 6)}
              </Text>
              <Text style={[styles.hudSub, { color: colors.textSecondary }]}>
                {formatDMS(centerCoord.latitude, centerCoord.longitude)}
                {crosshairElev !== null ? ` · RL ${Math.round(crosshairElev)} m` : ''}
              </Text>
            </View>
            <TouchableOpacity
              onPress={handleCrosshairElevation}
              disabled={elevLoading}
              style={[styles.hudBtn, { backgroundColor: colors.surfaceAlt }]}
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
              style={[styles.hudBtn, { backgroundColor: colors.surfaceAlt }]}
            >
              <Ionicons name="copy-outline" size={16} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setPlacesVisible(true)}
              style={[styles.hudBtn, { backgroundColor: colors.warningSoft }]}
            >
              <Ionicons name="bookmark" size={16} color={colors.warning} />
            </TouchableOpacity>
          </View>
        )}

        {surveyMode && (
          <View
            style={[
              styles.hudCard,
              { backgroundColor: colors.successSoft, borderColor: colors.success },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.hudCoord, { color: colors.text }]}>
                Survey Mode ON — Tap Map to Add Tower
              </Text>
              <Text style={[styles.hudSub, { color: colors.textSecondary }]}>
                Or drop a tower at your live GPS position right now
              </Text>
            </View>
            <TouchableOpacity
              onPress={async () => {
                const pos = await ensureLocationPermission();
                if (pos) setSurveyCoord(pos);
              }}
              style={[styles.hudBtn, { backgroundColor: '#059669', width: 58 }]}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>My GPS</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setSurveyMode(false)}
              style={[styles.hudBtn, { backgroundColor: colors.surfaceAlt }]}
            >
              <Ionicons name="close" size={17} color={colors.text} />
            </TouchableOpacity>
          </View>
        )}

        {measureActive && (
          <View
            style={[
              styles.hudCard,
              { backgroundColor: colors.surfaceFloating, borderColor: '#FDE047' },
            ]}
          >
            <View style={{ flex: 1 }}>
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
            <TouchableOpacity
              onPress={() => setMeasurePoints((prev) => prev.slice(0, -1))}
              style={[styles.hudBtn, { backgroundColor: colors.surfaceAlt }]}
            >
              <Ionicons name="arrow-undo" size={16} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setMeasurePoints([])}
              style={[styles.hudBtn, { backgroundColor: colors.dangerSoft }]}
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
            >
              <Ionicons name="copy-outline" size={16} color={colors.primary} />
            </TouchableOpacity>
          </View>
        )}

        {mapMenuOpen && (
          <View
            style={[
              styles.layerStrip,
              { backgroundColor: colors.surfaceFloating, borderColor: colors.border },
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

        {hintText && (
          <View style={[styles.hintPill, { backgroundColor: colors.surfaceFloating }]}>
            <Text style={[styles.hintText, { color: colors.text }]}>{hintText}</Text>
          </View>
        )}
      </SafeAreaView>

      {/* Right-side floating field controls */}
      <View style={[styles.rightControls, { bottom: 26 }]}>
        <TouchableOpacity
          onPress={() => setMapMenuOpen((v) => !v)}
          style={[
            styles.fab,
            {
              backgroundColor: mapMenuOpen ? colors.primary : colors.surfaceFloating,
              borderColor: colors.border,
            },
          ]}
          accessibilityLabel="Choose Map Layer"
        >
          <Ionicons
            name="globe-outline"
            size={20}
            color={mapMenuOpen ? colors.primaryText : colors.primary}
          />
          <Text
            style={[
              styles.fabMiniText,
              { color: mapMenuOpen ? colors.primaryText : colors.text },
            ]}
          >
            {MAP_TYPES.find((m) => m.key === mapType)?.label}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            setSurveyMode((prev) => {
              const next = !prev;
              if (next) {
                setMeasureActive(false);
                showToastHint('Survey ON: tap satellite map or press My GPS to add a tower!');
              }
              return next;
            });
          }}
          style={[
            styles.fab,
            {
              backgroundColor: surveyMode ? '#059669' : colors.surfaceFloating,
              borderColor: surveyMode ? '#FEF08A' : colors.border,
            },
          ]}
          accessibilityLabel="Self-Map Survey Mode"
        >
          <Ionicons
            name="add-circle"
            size={20}
            color={surveyMode ? '#FFFFFF' : '#059669'}
          />
          <Text
            style={[
              styles.fabMiniText,
              { color: surveyMode ? '#FFFFFF' : colors.textMuted },
            ]}
          >
            Add Tower
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            setMeasureActive((prev) => {
              const next = !prev;
              if (next) {
                setSurveyMode(false);
                showToastHint('Measure ON: tap map or towers to measure distance & area');
              }
              return next;
            });
          }}
          style={[
            styles.fab,
            {
              backgroundColor: measureActive ? '#0891B2' : colors.surfaceFloating,
              borderColor: measureActive ? '#FDE047' : colors.border,
            },
          ]}
          accessibilityLabel="Measure Distance and Area"
        >
          <Ionicons
            name="analytics-outline"
            size={20}
            color={measureActive ? '#FEF08A' : colors.text}
          />
          <Text
            style={[
              styles.fabMiniText,
              { color: measureActive ? '#FFFFFF' : colors.textMuted },
            ]}
          >
            Measure
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setShowCrosshair((v) => !v)}
          style={[
            styles.fab,
            {
              backgroundColor: showCrosshair ? colors.primary : colors.surfaceFloating,
              borderColor: colors.border,
            },
          ]}
          accessibilityLabel="Toggle Coordinate Crosshair"
        >
          <Ionicons
            name="add-circle-outline"
            size={20}
            color={showCrosshair ? colors.primaryText : colors.text}
          />
          <Text
            style={[
              styles.fabMiniText,
              { color: showCrosshair ? colors.primaryText : colors.textMuted },
            ]}
          >
            Crosshair
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setPlacesVisible(true)}
          style={[
            styles.fab,
            { backgroundColor: colors.surfaceFloating, borderColor: colors.border },
          ]}
          accessibilityLabel="My Saved Places"
        >
          <Ionicons name="bookmark" size={19} color="#F59E0B" />
          <Text style={[styles.fabMiniText, { color: colors.textMuted }]}>Places</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={async () => {
            const nextPitch = isTilted ? 0 : 55;
            setIsTilted(!isTilted);
            await mapRef.current?.setCameraPosition({
              coordinates: lastCameraRef.current.center,
              zoom: lastCameraRef.current.zoom,
              pitch: nextPitch,
              duration: 500,
            });
          }}
          style={[
            styles.fab,
            {
              backgroundColor: isTilted ? colors.primary : colors.surfaceFloating,
              borderColor: colors.border,
            },
          ]}
          accessibilityLabel="Toggle 3D Tilt"
        >
          <Ionicons
            name="cube-outline"
            size={20}
            color={isTilted ? colors.primaryText : colors.text}
          />
          <Text
            style={[
              styles.fabMiniText,
              { color: isTilted ? colors.primaryText : colors.textMuted },
            ]}
          >
            {isTilted ? '3D 55°' : '2D 0°'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={async () => {
            await mapRef.current?.setCameraPosition({
              coordinates: lastCameraRef.current.center,
              zoom: lastCameraRef.current.zoom,
              bearing: 0,
              duration: 450,
            });
            showToastHint('Compass reset to North (0°)');
          }}
          style={[
            styles.fab,
            { backgroundColor: colors.surfaceFloating, borderColor: colors.border },
          ]}
          accessibilityLabel="Reset North"
        >
          <Ionicons name="compass-outline" size={20} color={colors.text} />
          <Text style={[styles.fabMiniText, { color: colors.textMuted }]}>
            {cameraTelemetry.bearing}° N
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={cycleMode}
          style={[
            styles.fab,
            { backgroundColor: colors.surfaceFloating, borderColor: colors.border },
          ]}
          accessibilityLabel="Toggle Light/Dark Theme"
        >
          <Ionicons
            name={
              mode === 'dark' ? 'moon' : mode === 'light' ? 'sunny' : 'contrast-outline'
            }
            size={19}
            color={colors.text}
          />
          <Text style={[styles.fabMiniText, { color: colors.textMuted }]}>Theme</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setFaultModalVisible(true)}
          style={[styles.fab, { backgroundColor: '#DC2626', borderColor: '#FCA5A5' }]}
          accessibilityLabel="Fault Locator TWFL"
        >
          <Ionicons name="flash" size={20} color="#FFFFFF" />
          <Text style={[styles.fabMiniText, { color: '#FEF08A' }]}>Fault</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleNearestTower}
          disabled={nearestLoading}
          style={[
            styles.fab,
            { backgroundColor: colors.surfaceFloating, borderColor: colors.border },
          ]}
          accessibilityLabel="Find Nearest Tower"
        >
          {nearestLoading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="pin" size={20} color="#059669" />
          )}
          <Text style={[styles.fabMiniText, { color: colors.textMuted }]}>Nearest</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleLocateMe}
          disabled={locating}
          style={[
            styles.fab,
            {
              backgroundColor: locationGranted ? colors.primary : colors.surfaceFloating,
              borderColor: colors.border,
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
              color={locationGranted ? colors.primaryText : colors.text}
            />
          )}
          <Text
            style={[
              styles.fabMiniText,
              { color: locationGranted ? colors.primaryText : colors.textMuted },
            ]}
          >
            My GPS
          </Text>
        </TouchableOpacity>
      </View>

      {/* Left-side quick fit / empty-state action */}
      <View style={[styles.leftBottom, { bottom: 26 }]}>
        {lines.length === 0 ? (
          <View
            style={[
              styles.onboardingCard,
              { backgroundColor: colors.surfaceFloating, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.onbTitle, { color: colors.text }]}>No Lines Loaded</Text>
            <Text style={[styles.onbSub, { color: colors.textSecondary }]}>
              Load 2 Indian EHV sample lines or bulk import 15+ .kml / .kmz files offline.
            </Text>
            <View style={styles.onbBtns}>
              <TouchableOpacity
                onPress={handleLoadQuickSamples}
                style={[styles.onbBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.onbBtnText, { color: colors.primaryText }]}>
                  Load Samples
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/lines')}
                style={[styles.onbBtn, { backgroundColor: colors.surfaceAlt }]}
              >
                <Text style={[styles.onbBtnText, { color: colors.text }]}>Import KML</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            onPress={fitAllVisibleLines}
            style={[
              styles.fitAllBtn,
              { backgroundColor: colors.surfaceFloating, borderColor: colors.border },
            ]}
          >
            <Ionicons name="scan" size={17} color={colors.primary} />
            <Text style={[styles.fitAllText, { color: colors.text }]}>
              Fit ({visibleLineCount})
            </Text>
          </TouchableOpacity>
        )}
      </View>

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
        onPreviewRoute={handlePreviewRoute}
        hasActiveRoute={roadRouteCoords.length > 0}
        onClearRoute={() => {
          setRoadRouteCoords([]);
          setRouteSummary(null);
        }}
        routeSummary={routeSummary}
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
    left: 12,
    right: 12,
    paddingTop: 8,
    gap: 7,
    zIndex: 30,
  },
  warnBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  warnBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  faultBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  faultBannerText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  hintPill: {
    alignSelf: 'center',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 18,
    elevation: 4,
  },
  hintText: {
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  hudCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.25,
    elevation: 5,
  },
  hudCoord: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  hudSub: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  hudBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layerStrip: {
    flexDirection: 'row',
    alignSelf: 'flex-end',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
    elevation: 6,
  },
  layerStripBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  layerStripText: {
    fontSize: 12,
    fontWeight: '800',
  },
  rightControls: {
    position: 'absolute',
    right: 12,
    alignItems: 'flex-end',
    gap: 9,
    zIndex: 20,
  },
  fab: {
    minWidth: 66,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  fabMiniText: {
    fontSize: 10,
    fontWeight: '800',
    marginTop: 2,
  },
  fabIconOnly: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  leftBottom: {
    position: 'absolute',
    left: 12,
    maxWidth: '72%',
    zIndex: 20,
  },
  fitAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    elevation: 4,
  },
  fitAllText: {
    fontSize: 13,
    fontWeight: '800',
  },
  onboardingCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    elevation: 5,
  },
  onbTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  onbSub: {
    fontSize: 12,
    marginTop: 3,
    lineHeight: 17,
  },
  onbBtns: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  onbBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  onbBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
});
