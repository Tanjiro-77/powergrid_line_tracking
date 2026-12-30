import React, { useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson';

import { LeafletMap, type RowCorridorShape } from '@/src/components/LeafletMap';
import { getFreeMapStyle } from '@/src/constants/mapStyles';
import { useTheme } from '@/src/context/ThemeContext';
import {
  FaultEstimate,
  FaultHotspot,
  LatLng,
  LinePolygon,
  LinePolyline,
  MapLayerType,
  SavedPlace,
  Tower,
} from '@/src/types/grid';

export type MapCameraMove = {
  coordinates: { latitude?: number; longitude?: number };
  zoom: number;
  tilt: number;
  bearing: number;
  latitudeDelta: number;
  longitudeDelta: number;
};

export type MapViewHandle = {
  setCameraPosition: (config?: {
    coordinates?: { latitude?: number; longitude?: number };
    zoom?: number;
    pitch?: number;
    bearing?: number;
    duration?: number;
  }) => Promise<void>;
};

const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
  Constants.appOwnership === 'expo';

// Lazily load MapLibre ONLY in Development Build / standalone APK so Expo Go
// never crashes trying to resolve missing native views.
let MapLibre: any = null;
if (!isExpoGo && Platform.OS === 'android') {
  try {
    MapLibre = require('@maplibre/maplibre-react-native');
  } catch {
    MapLibre = null;
  }
}

interface TransmissionMapProps {
  mapRef: React.RefObject<MapViewHandle | null>;
  initialCenter: LatLng;
  initialZoom: number;
  mapType: MapLayerType;
  locationGranted: boolean;
  userLocation?: LatLng | null;
  polylines: LinePolyline[];
  polygons: LinePolygon[];
  rowCorridors?: RowCorridorShape[];
  hotspots?: FaultHotspot[];
  patrolHeatmap?: boolean;
  towers: Tower[];
  selectedTower: Tower | null;
  faultEstimate: FaultEstimate | null;
  measurePoints: LatLng[];
  savedPlaces: SavedPlace[];
  showCrosshair: boolean;
  showPolylines: boolean;
  showTowerLabels?: boolean;
  liteMapMode?: boolean;
  surveyPreviewFrom?: LatLng | null;
  onCameraMove: (event: MapCameraMove) => void;
  onMarkerPress: (towerId: string) => void;
  onMapPress?: (coord: LatLng) => void;
  onPlacePress?: (place: SavedPlace) => void;
  onMapLoaded?: () => void;
}

const COMPASS_POSITION = { top: 120, left: 12 };
const ATTRIBUTION_POSITION = { bottom: 6, right: 6 };
const HITBOX_18 = { top: 18, right: 18, bottom: 18, left: 18 };

const NativeMapLibreMap = React.memo(function NativeMapLibreMap({
  mapRef,
  initialCenter,
  initialZoom,
  mapType,
  locationGranted,
  polylines,
  polygons,
  rowCorridors = [],
  patrolHeatmap = false,
  towers,
  selectedTower,
  faultEstimate,
  measurePoints,
  savedPlaces,
  showCrosshair,
  showPolylines,
  showTowerLabels = true,
  surveyPreviewFrom = null,
  onCameraMove,
  onMarkerPress,
  onMapPress,
  onPlacePress,
  onMapLoaded,
}: TransmissionMapProps) {
  const { colors } = useTheme();
  const cameraRef = useRef<any>(null);
  const lastStateRef = useRef<{
    center: [number, number];
    zoom: number;
    pitch: number;
    bearing: number;
  }>({
    center: [initialCenter.longitude, initialCenter.latitude],
    zoom: initialZoom,
    pitch: 0,
    bearing: 0,
  });

  useImperativeHandle(mapRef, () => ({
    setCameraPosition: async (config) => {
      const center: [number, number] =
        config?.coordinates?.longitude !== undefined &&
        config?.coordinates?.latitude !== undefined
          ? [config.coordinates.longitude, config.coordinates.latitude]
          : lastStateRef.current.center;
      const zoom = config?.zoom ?? lastStateRef.current.zoom;
      const pitch = config?.pitch ?? lastStateRef.current.pitch;
      const bearing = config?.bearing ?? lastStateRef.current.bearing;
      const duration = config?.duration ?? 650;

      lastStateRef.current = { center, zoom, pitch, bearing };
      cameraRef.current?.flyTo?.({
        center,
        zoom,
        pitch,
        bearing,
        duration,
      });
    },
  }));

  const mapStyle = useMemo(
    () => getFreeMapStyle(mapType, colors.isDark),
    [mapType, colors.isDark]
  );

  // Polygons (Substations, RoW / forest boundaries)
  const polygonGeoJson = useMemo<FeatureCollection<Polygon>>(
    () => ({
      type: 'FeatureCollection',
      features: [
        ...rowCorridors
          .filter((rc) => rc.coordinates.length >= 3)
          .map((rc, idx): Feature<Polygon> => {
            const ring = rc.coordinates.map((c) => [c.longitude, c.latitude]);
            const first = ring[0];
            const last = ring[ring.length - 1];
            if (first[0] !== last[0] || first[1] !== last[1]) {
              ring.push([first[0], first[1]]);
            }
            return {
              type: 'Feature',
              id: `row_${idx}`,
              properties: {
                strokeColor: rc.color || '#F59E0B',
                fillColor: rc.color || '#F59E0B',
                name: 'RoW Corridor',
              },
              geometry: { type: 'Polygon', coordinates: [ring] },
            };
          }),
        ...polygons
          .filter((pg) => pg.coordinates.length >= 3)
          .map((pg): Feature<Polygon> => {
            const ring = pg.coordinates.map((c) => [c.longitude, c.latitude]);
            const first = ring[0];
            const last = ring[ring.length - 1];
            if (first[0] !== last[0] || first[1] !== last[1]) {
              ring.push([first[0], first[1]]);
            }
            return {
              type: 'Feature',
              id: pg.id,
              properties: {
                strokeColor: pg.strokeColor || '#0284C7',
                fillColor: pg.strokeColor || '#0284C7',
                name: pg.name,
              },
              geometry: { type: 'Polygon', coordinates: [ring] },
            };
          }),
      ],
    }),
    [polygons, rowCorridors]
  );

  // Transmission line paths + fault span + optional OSRM road route
  const lineGeoJson = useMemo<FeatureCollection<LineString>>(() => {
    const features: Feature<LineString>[] = [];

    if (surveyPreviewFrom) {
      features.push({
        type: 'Feature',
        id: 'survey_preview_span',
        properties: {
          color: '#FDE047',
          width: 4,
          kind: 'survey',
        },
        geometry: {
          type: 'LineString',
          coordinates: [
            [surveyPreviewFrom.longitude, surveyPreviewFrom.latitude],
            lastStateRef.current.center,
          ],
        },
      });
    }

    if (showPolylines) {
      for (const p of polylines) {
        if (p.coordinates.length < 2) continue;
        features.push({
          type: 'Feature',
          id: p.id,
          properties: {
            color: p.color || '#0284C7',
            width: Math.max(3, p.width),
            kind: 'corridor',
          },
          geometry: {
            type: 'LineString',
            coordinates: p.coordinates.map((c) => [c.longitude, c.latitude]),
          },
        });
      }
    }

    if (faultEstimate) {
      features.push({
        type: 'Feature',
        id: 'fault_span_highlight',
        properties: {
          color: '#FACC15',
          width: 8,
          kind: 'fault',
        },
        geometry: {
          type: 'LineString',
          coordinates: [
            [faultEstimate.fromTower.longitude, faultEstimate.fromTower.latitude],
            [faultEstimate.toTower.longitude, faultEstimate.toTower.latitude],
          ],
        },
      });
    }

    return { type: 'FeatureCollection', features };
  }, [polylines, showPolylines, faultEstimate, surveyPreviewFrom]);

  // Tower, Substation & Crossing pins (GPU-rendered for crisp 60fps performance)
  const towersGeoJson = useMemo<FeatureCollection<Point>>(() => {
    const features: Feature<Point>[] = [];
    const seen = new Set<string>();

    const pushTower = (t: Tower) => {
      seen.add(t.id);
      const isSelected = selectedTower?.id === t.id;
      const isSub = t.category === 'substation';
      const isCrossing = t.category === 'crossing';
      const isAngle = t.category === 'angle_point';
      const heatColor = (() => {
        if (!patrolHeatmap || isSub) return null;
        if (t.latestPatrolStatus && t.latestPatrolStatus !== 'OK') return '#FF2D55';
        if (!t.latestPatrolAt) return '#FF3B30';
        const ageDays = (Date.now() - t.latestPatrolAt) / 86400_000;
        if (ageDays <= 30) return '#34C759';
        if (ageDays <= 90) return '#FF9500';
        return '#FF3B30';
      })();
      const markerColor = isSelected
        ? '#0EA5E9'
        : heatColor
          ? heatColor
          : isCrossing
            ? '#D97706'
            : isSub
              ? '#0F172A'
              : t.lineColor || '#0284C7';
      features.push({
        type: 'Feature',
        id: t.id,
        properties: {
          id: t.id,
          category: t.category || 'tower',
          locNo:
            isSub
              ? t.name
              : isCrossing
                ? `⚠ ${t.crossings || t.name}`
                : `Loc ${t.locNo || t.name}${t.towerType ? ` (${t.towerType.split(' ')[0]})` : ''}`,
          color: markerColor,
          strokeColor: isSelected ? '#FFFFFF' : isAngle ? '#E9D5FF' : '#FFFFFF',
          radius: isSelected ? 10.5 : isSub ? 9.5 : isCrossing ? 8.5 : isAngle ? 8 : 6.5,
          strokeWidth: isSelected ? 2.5 : isSub || isAngle ? 3 : 2,
          isSelected: isSelected ? 1 : 0,
          isSub: isSub ? 1 : 0,
        },
        geometry: { type: 'Point', coordinates: [t.longitude, t.latitude] },
      });
    };

    // Push unselected towers first so the selected tower always paints cleanly on top
    let selectedMatch: Tower | null = null;
    for (const t of towers) {
      if (selectedTower && t.id === selectedTower.id) {
        selectedMatch = t;
        continue;
      }
      pushTower(t);
    }
    if (selectedMatch) {
      pushTower(selectedMatch);
    } else if (selectedTower && !seen.has(selectedTower.id)) {
      pushTower(selectedTower);
    }

    return { type: 'FeatureCollection', features };
  }, [towers, selectedTower]);

  // Estimated TWFL fault point marker
  const faultGeoJson = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: faultEstimate
        ? [
            {
              type: 'Feature',
              id: '__twfl_fault_pin__',
              properties: {
                label: `FAULT ${faultEstimate.inputDistanceKm.toFixed(2)} km`,
              },
              geometry: {
                type: 'Point',
                coordinates: [
                  faultEstimate.interpolatedCoord.longitude,
                  faultEstimate.interpolatedCoord.latitude,
                ],
              },
            },
          ]
        : [],
    }),
    [faultEstimate]
  );

  // Measurement Ruler GeoJSON (line + closed area fill + numbered vertices)
  const measureLineGeoJson = useMemo<FeatureCollection<LineString>>(
    () => ({
      type: 'FeatureCollection',
      features:
        measurePoints.length >= 2
          ? [
              {
                type: 'Feature',
                id: 'measure_line',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: measurePoints.map((c) => [c.longitude, c.latitude]),
                },
              },
            ]
          : [],
    }),
    [measurePoints]
  );

  const measureAreaGeoJson = useMemo<FeatureCollection<Polygon>>(
    () => ({
      type: 'FeatureCollection',
      features:
        measurePoints.length >= 3
          ? [
              {
                type: 'Feature',
                id: 'measure_area',
                properties: {},
                geometry: {
                  type: 'Polygon',
                  coordinates: [
                    [
                      ...measurePoints.map((c) => [c.longitude, c.latitude]),
                      [measurePoints[0].longitude, measurePoints[0].latitude],
                    ],
                  ],
                },
              },
            ]
          : [],
    }),
    [measurePoints]
  );

  const measurePointsGeoJson = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: measurePoints.map((pt, idx) => {
        const isStart = idx === 0;
        const isEnd = idx === measurePoints.length - 1 && measurePoints.length > 1;
        return {
          type: 'Feature',
          id: `m_pt_${idx}`,
          properties: {
            label: String(idx + 1),
            color: isStart ? '#059669' : isEnd ? '#DC2626' : '#0E7490',
            strokeColor: isEnd ? '#FEF08A' : '#FFFFFF',
            radius: isStart || isEnd ? 10.5 : 8.5,
            strokeWidth: isStart || isEnd ? 2.5 : 2,
            casingRadius: isStart || isEnd ? 12.2 : 10,
          },
          geometry: { type: 'Point', coordinates: [pt.longitude, pt.latitude] },
        };
      }),
    }),
    [measurePoints]
  );

  // Saved Places GeoJSON ("My Places" golden pins)
  const placesGeoJson = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: savedPlaces.map((p) => ({
        type: 'Feature',
        id: p.id,
        properties: { id: p.id, name: p.name },
        geometry: { type: 'Point', coordinates: [p.longitude, p.latitude] },
      })),
    }),
    [savedPlaces]
  );

  const { Map, Camera, GeoJSONSource, Layer, UserLocation } = MapLibre;

  return (
    <View style={StyleSheet.absoluteFill}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        dragPan
        touchZoom
        doubleTapZoom
        touchRotate
        touchPitch
        compass
        compassHiddenFacingNorth={false}
        compassPosition={COMPASS_POSITION}
        attribution
        attributionPosition={ATTRIBUTION_POSITION}
        logo={false}
        onDidFinishLoadingMap={() => onMapLoaded?.()}
        onPress={(e: any) => {
          const coords = e?.nativeEvent?.lngLat;
          if (Array.isArray(coords) && coords.length >= 2 && onMapPress) {
            onMapPress({ latitude: coords[1], longitude: coords[0] });
          }
        }}
      onRegionDidChange={(e: any) => {
        const vs = e?.nativeEvent;
        if (!vs?.center) return;
        const [lng, lat] = vs.center;
        const b = vs.bounds;
        let latDelta = 0.05;
        let lngDelta = 0.05;
        if (Array.isArray(b)) {
          if (b.length === 4 && typeof b[0] === 'number') {
            lngDelta = Math.abs(b[2] - b[0]);
            latDelta = Math.abs(b[3] - b[1]);
          } else if (b.length === 2 && Array.isArray(b[0]) && Array.isArray(b[1])) {
            lngDelta = Math.abs(b[1][0] - b[0][0]);
            latDelta = Math.abs(b[1][1] - b[0][1]);
          }
        }
        lastStateRef.current = {
          center: [lng, lat],
          zoom: vs.zoom ?? lastStateRef.current.zoom,
          pitch: vs.pitch ?? 0,
          bearing: vs.bearing ?? 0,
        };
        onCameraMove({
          coordinates: { latitude: lat, longitude: lng },
          zoom: vs.zoom ?? initialZoom,
          tilt: vs.pitch ?? 0,
          bearing: vs.bearing ?? 0,
          latitudeDelta: latDelta,
          longitudeDelta: lngDelta,
        });
      }}
    >
      <Camera
        ref={cameraRef}
        initialViewState={{
          center: [initialCenter.longitude, initialCenter.latitude],
          zoom: initialZoom,
          pitch: 0,
          bearing: 0,
        }}
        minZoom={3}
        maxZoom={19}
      />

      {/* Live GPS blue dot gated strictly behind granted runtime permission */}
      {locationGranted && <UserLocation animated accuracy heading />}

      {/* Substation / Boundary Polygons */}
      <GeoJSONSource id="grid-polygons-src" data={polygonGeoJson}>
        <Layer
          id="grid-polygons-fill"
          type="fill"
          paint={{
            'fill-color': ['get', 'fillColor'],
            'fill-opacity': 0.22,
          }}
        />
        <Layer
          id="grid-polygons-outline"
          type="line"
          paint={{
            'line-color': ['get', 'strokeColor'],
            'line-width': 2.5,
          }}
        />
      </GeoJSONSource>

      {/* Transmission Line Corridors + Fault Span + Road Route */}
      <GeoJSONSource id="grid-lines-src" data={lineGeoJson}>
        <Layer
          id="grid-lines-casing"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': 'rgba(2,6,23,0.84)',
            'line-width': ['+', ['get', 'width'], 3.2],
          }}
        />
        <Layer
          id="grid-lines-core"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': ['get', 'color'],
            'line-width': ['get', 'width'],
          }}
        />
      </GeoJSONSource>

      {/* Tower & Substation Pins + Loc Labels */}
      <GeoJSONSource
        id="grid-towers-src"
        data={towersGeoJson}
        hitbox={HITBOX_18}
        onPress={(e: any) => {
          const feature = e?.nativeEvent?.features?.[0];
          const id = feature?.properties?.id ?? feature?.id;
          if (id) {
            e.stopPropagation?.();
            onMarkerPress(String(id));
          }
        }}
      >
        {/* Selected tower crisp concentric highlight ring */}
        <Layer
          id="grid-towers-selected-halo-outer"
          type="circle"
          filter={['==', ['get', 'isSelected'], 1]}
          paint={{
            'circle-color': 'rgba(14,165,233,0.18)',
            'circle-radius': 19.5,
            'circle-stroke-color': 'rgba(2,6,23,0.88)',
            'circle-stroke-width': 2,
          }}
        />
        <Layer
          id="grid-towers-selected-halo"
          type="circle"
          filter={['==', ['get', 'isSelected'], 1]}
          paint={{
            'circle-color': 'rgba(253,224,71,0.12)',
            'circle-radius': 17,
            'circle-stroke-color': '#FDE047',
            'circle-stroke-width': 2.8,
          }}
        />
        <Layer
          id="grid-towers-circle"
          type="circle"
          paint={{
            'circle-color': ['get', 'color'],
            'circle-radius': ['get', 'radius'],
            'circle-stroke-color': ['get', 'strokeColor'],
            'circle-stroke-width': ['get', 'strokeWidth'],
          }}
        />
        {showTowerLabels && (
          <>
            <Layer
              id="grid-towers-label"
              type="symbol"
              minzoom={13}
              filter={['all', ['==', ['get', 'isSub'], 0], ['!=', ['get', 'isSelected'], 1]]}
              layout={{
                'text-field': ['get', 'locNo'],
                'text-size': 11,
                'text-offset': [0, -1.25],
                'text-anchor': 'bottom',
                'text-allow-overlap': false,
              }}
              paint={{
                'text-color': '#FFFFFF',
                'text-halo-color': '#020617',
                'text-halo-width': 2.4,
                'text-halo-blur': 0.25,
              }}
            />
            <Layer
              id="grid-towers-sub-label"
              type="symbol"
              minzoom={11}
              filter={['all', ['==', ['get', 'isSub'], 1], ['!=', ['get', 'isSelected'], 1]]}
              layout={{
                'text-field': ['get', 'locNo'],
                'text-size': 11.5,
                'text-offset': [0, -1.35],
                'text-anchor': 'bottom',
                'text-allow-overlap': false,
              }}
              paint={{
                'text-color': '#F8FAFC',
                'text-halo-color': '#020617',
                'text-halo-width': 2.6,
                'text-halo-blur': 0.25,
              }}
            />
          </>
        )}
        <Layer
          id="grid-towers-selected-label"
          type="symbol"
          filter={['==', ['get', 'isSelected'], 1]}
          layout={{
            'text-field': ['get', 'locNo'],
            'text-size': 12.5,
            'text-offset': [0, -1.95],
            'text-anchor': 'bottom',
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          }}
          paint={{
            'text-color': '#FEF08A',
            'text-halo-color': '#020617',
            'text-halo-width': 2.8,
            'text-halo-blur': 0.25,
          }}
        />
      </GeoJSONSource>

      {/* Saved Places ("My Places") Pins */}
      <GeoJSONSource
        id="grid-places-src"
        data={placesGeoJson}
        hitbox={HITBOX_18}
        onPress={(e: any) => {
          const fid = e?.nativeEvent?.features?.[0]?.properties?.id;
          const place = savedPlaces.find((p) => p.id === fid);
          if (place && onPlacePress) {
            e.stopPropagation?.();
            onPlacePress(place);
          }
        }}
      >
        <Layer
          id="grid-places-circle"
          type="circle"
          paint={{
            'circle-color': '#F59E0B',
            'circle-radius': 8.5,
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 2.5,
          }}
        />
        <Layer
          id="grid-places-label"
          type="symbol"
          minzoom={11}
          layout={{
            'text-field': ['get', 'name'],
            'text-size': 11,
            'text-offset': [0, 1.35],
            'text-anchor': 'top',
          }}
          paint={{
            'text-color': '#FEF3C7',
            'text-halo-color': '#020617',
            'text-halo-width': 2.4,
            'text-halo-blur': 0.25,
          }}
        />
      </GeoJSONSource>

      {/* Google Earth-style Measurement Ruler Overlay */}
      <GeoJSONSource id="grid-measure-area-src" data={measureAreaGeoJson}>
        <Layer
          id="grid-measure-area-fill"
          type="fill"
          paint={{ 'fill-color': '#22D3EE', 'fill-opacity': 0.2 }}
        />
        <Layer
          id="grid-measure-area-outline"
          type="line"
          paint={{
            'line-color': '#22D3EE',
            'line-width': 1.5,
            'line-opacity': 0.78,
            'line-dasharray': [2, 2],
          }}
        />
      </GeoJSONSource>
      <GeoJSONSource id="grid-measure-line-src" data={measureLineGeoJson}>
        <Layer
          id="grid-measure-line-casing"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': 'rgba(2,6,23,0.88)',
            'line-width': 6.5,
          }}
        />
        <Layer
          id="grid-measure-line-layer"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': '#FDE047',
            'line-width': 3.5,
            'line-dasharray': [2, 1.4],
          }}
        />
      </GeoJSONSource>
      <GeoJSONSource id="grid-measure-pts-src" data={measurePointsGeoJson}>
        <Layer
          id="grid-measure-pts-casing"
          type="circle"
          paint={{
            'circle-color': 'rgba(2,6,23,0.75)',
            'circle-radius': ['get', 'casingRadius'],
          }}
        />
        <Layer
          id="grid-measure-pts-circle"
          type="circle"
          paint={{
            'circle-color': ['get', 'color'],
            'circle-radius': ['get', 'radius'],
            'circle-stroke-color': ['get', 'strokeColor'],
            'circle-stroke-width': ['get', 'strokeWidth'],
          }}
        />
        <Layer
          id="grid-measure-pts-label"
          type="symbol"
          layout={{
            'text-field': ['get', 'label'],
            'text-size': 10.5,
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          }}
          paint={{
            'text-color': '#FFFFFF',
            'text-halo-color': '#020617',
            'text-halo-width': 1.1,
          }}
        />
      </GeoJSONSource>

      {/* TWFL Fault Pin */}
      <GeoJSONSource id="grid-fault-src" data={faultGeoJson}>
        <Layer
          id="grid-fault-halo"
          type="circle"
          paint={{
            'circle-color': 'rgba(220,38,38,0.22)',
            'circle-radius': 17,
            'circle-stroke-color': 'rgba(2,6,23,0.8)',
            'circle-stroke-width': 1.5,
          }}
        />
        <Layer
          id="grid-fault-circle"
          type="circle"
          paint={{
            'circle-color': '#DC2626',
            'circle-radius': 11,
            'circle-stroke-color': '#FEF08A',
            'circle-stroke-width': 3,
          }}
        />
        <Layer
          id="grid-fault-label"
          type="symbol"
          layout={{
            'text-field': ['get', 'label'],
            'text-size': 11.5,
            'text-offset': [0, -1.75],
            'text-anchor': 'bottom',
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          }}
          paint={{
            'text-color': '#FEF08A',
            'text-halo-color': '#450A0A',
            'text-halo-width': 2.6,
            'text-halo-blur': 0.25,
          }}
        />
      </GeoJSONSource>
    </Map>
    {showCrosshair && (
      <View pointerEvents="none" style={styles.crosshairWrap}>
        <View style={styles.crosshairRingOuter} />
        <View style={styles.crosshairRingInner} />
        <View style={[styles.crosshairArmHBack, styles.crosshairLeftBack]} />
        <View style={[styles.crosshairArmHBack, styles.crosshairRightBack]} />
        <View style={[styles.crosshairArmVBack, styles.crosshairTopBack]} />
        <View style={[styles.crosshairArmVBack, styles.crosshairBottomBack]} />
        <View style={[styles.crosshairArmH, styles.crosshairLeftFore]} />
        <View style={[styles.crosshairArmH, styles.crosshairRightFore]} />
        <View style={[styles.crosshairArmV, styles.crosshairTopFore]} />
        <View style={[styles.crosshairArmV, styles.crosshairBottomFore]} />
      </View>
    )}
    </View>
  );
});

export const TransmissionMap = React.memo(function TransmissionMap(props: TransmissionMapProps) {
  const { colors } = useTheme();

  if (MapLibre && !isExpoGo && Platform.OS === 'android') {
    return <NativeMapLibreMap {...props} />;
  }

  // Use GPU-accelerated Leaflet 1.9.4 WebView map in Expo Go (60 FPS pan/pinch + Esri Z18!)
  if (Platform.OS === 'android' || isExpoGo) {
    return <LeafletMap {...props} />;
  }

  return (
    <View style={[styles.fallback, { backgroundColor: colors.bg }]}>
      <Text style={[styles.fallbackTitle, { color: colors.text }]}>
        Android-Only Map Engine
      </Text>
      <Text style={[styles.fallbackSub, { color: colors.textSecondary }]}>
        GridTrace uses free, open-source MapLibre React Native on Android devices (no paid API
        key required).
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  fallbackTitle: {
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginBottom: 8,
  },
  fallbackSub: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  crosshairWrap: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 52,
    height: 52,
    marginLeft: -26,
    marginTop: -26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crosshairRingOuter: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 3.5,
    borderColor: 'rgba(2, 6, 23, 0.72)',
  },
  crosshairRingInner: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#FEF08A',
  },
  crosshairArmHBack: {
    position: 'absolute',
    top: 24,
    height: 4,
    width: 13,
    borderRadius: 2,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
  },
  crosshairArmVBack: {
    position: 'absolute',
    left: 24,
    width: 4,
    height: 13,
    borderRadius: 2,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
  },
  crosshairArmH: {
    position: 'absolute',
    top: 25,
    height: 2,
    width: 11,
    borderRadius: 1,
    backgroundColor: '#FFFFFF',
  },
  crosshairArmV: {
    position: 'absolute',
    left: 25,
    width: 2,
    height: 11,
    borderRadius: 1,
    backgroundColor: '#FFFFFF',
  },
  crosshairLeftBack: { left: 1 },
  crosshairRightBack: { right: 1 },
  crosshairTopBack: { top: 1 },
  crosshairBottomBack: { bottom: 1 },
  crosshairLeftFore: { left: 2 },
  crosshairRightFore: { right: 2 },
  crosshairTopFore: { top: 2 },
  crosshairBottomFore: { bottom: 2 },
});
