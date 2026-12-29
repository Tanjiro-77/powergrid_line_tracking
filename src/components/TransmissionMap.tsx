import React, { useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson';

import { ExpoGoPreviewMap } from '@/src/components/ExpoGoPreviewMap';
import { getFreeMapStyle } from '@/src/constants/mapStyles';
import { useTheme } from '@/src/context/ThemeContext';
import {
  FaultEstimate,
  LatLng,
  LinePolygon,
  LinePolyline,
  MapLayerType,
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
  polylines: LinePolyline[];
  polygons: LinePolygon[];
  towers: Tower[];
  selectedTower: Tower | null;
  faultEstimate: FaultEstimate | null;
  roadRouteCoords: LatLng[];
  showPolylines: boolean;
  onCameraMove: (event: MapCameraMove) => void;
  onMarkerPress: (towerId: string) => void;
  onMapLoaded?: () => void;
}

function NativeMapLibreMap({
  mapRef,
  initialCenter,
  initialZoom,
  mapType,
  locationGranted,
  polylines,
  polygons,
  towers,
  selectedTower,
  faultEstimate,
  roadRouteCoords,
  showPolylines,
  onCameraMove,
  onMarkerPress,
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
      features: polygons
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
    }),
    [polygons]
  );

  // Transmission line paths + fault span + optional OSRM road route
  const lineGeoJson = useMemo<FeatureCollection<LineString>>(() => {
    const features: Feature<LineString>[] = [];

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

    if (roadRouteCoords.length >= 2) {
      features.push({
        type: 'Feature',
        id: 'road_route_preview',
        properties: {
          color: '#38BDF8',
          width: 5,
          kind: 'route',
        },
        geometry: {
          type: 'LineString',
          coordinates: roadRouteCoords.map((c) => [c.longitude, c.latitude]),
        },
      });
    }

    return { type: 'FeatureCollection', features };
  }, [polylines, showPolylines, faultEstimate, roadRouteCoords]);

  // Tower, Substation & Crossing pins (GPU-rendered for crisp 60fps performance)
  const towersGeoJson = useMemo<FeatureCollection<Point>>(() => {
    const features: Feature<Point>[] = [];
    const seen = new Set<string>();

    const pushTower = (t: Tower) => {
      seen.add(t.id);
      const isSelected = selectedTower?.id === t.id;
      const isSub = t.category === 'substation';
      features.push({
        type: 'Feature',
        id: t.id,
        properties: {
          id: t.id,
          locNo: t.locNo || t.name,
          color: isSelected ? '#0EA5E9' : t.lineColor || '#0284C7',
          strokeColor: isSelected ? '#FDE047' : '#FFFFFF',
          radius: isSelected ? 10 : isSub ? 8 : 6.5,
          strokeWidth: isSelected ? 3.5 : 2,
          isSelected: isSelected ? 1 : 0,
          isSub: isSub ? 1 : 0,
        },
        geometry: { type: 'Point', coordinates: [t.longitude, t.latitude] },
      });
    };

    for (const t of towers) pushTower(t);
    if (selectedTower && !seen.has(selectedTower.id)) {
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

  const { Map, Camera, GeoJSONSource, Layer, UserLocation } = MapLibre;

  return (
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
      compassPosition={{ top: 120, left: 12 }}
      attribution
      attributionPosition={{ bottom: 6, right: 6 }}
      logo={false}
      onDidFinishLoadingMap={() => onMapLoaded?.()}
      onRegionDidChange={(e: any) => {
        const vs = e?.nativeEvent;
        if (!vs?.center) return;
        const [lng, lat] = vs.center;
        const bounds = vs.bounds;
        const latDelta = bounds ? Math.abs(bounds[3] - bounds[1]) : 0.05;
        const lngDelta = bounds ? Math.abs(bounds[2] - bounds[0]) : 0.05;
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
            'line-color': 'rgba(15,23,42,0.75)',
            'line-width': ['+', ['get', 'width'], 3],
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
        hitbox={{ top: 18, right: 18, bottom: 18, left: 18 }}
        onPress={(e: any) => {
          const feature = e?.nativeEvent?.features?.[0];
          const id = feature?.properties?.id ?? feature?.id;
          if (id) {
            e.stopPropagation?.();
            onMarkerPress(String(id));
          }
        }}
      >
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
        <Layer
          id="grid-towers-label"
          type="symbol"
          minzoom={13}
          layout={{
            'text-field': ['get', 'locNo'],
            'text-size': 11,
            'text-offset': [0, -1.35],
            'text-anchor': 'bottom',
            'text-allow-overlap': false,
          }}
          paint={{
            'text-color': '#FFFFFF',
            'text-halo-color': '#0F172A',
            'text-halo-width': 1.8,
          }}
        />
      </GeoJSONSource>

      {/* TWFL Fault Pin */}
      <GeoJSONSource id="grid-fault-src" data={faultGeoJson}>
        <Layer
          id="grid-fault-circle"
          type="circle"
          paint={{
            'circle-color': '#DC2626',
            'circle-radius': 11,
            'circle-stroke-color': '#FEF08A',
            'circle-stroke-width': 3.5,
          }}
        />
        <Layer
          id="grid-fault-label"
          type="symbol"
          layout={{
            'text-field': ['get', 'label'],
            'text-size': 11.5,
            'text-offset': [0, -1.6],
            'text-anchor': 'bottom',
          }}
          paint={{
            'text-color': '#FEF08A',
            'text-halo-color': '#7F1D1D',
            'text-halo-width': 2,
          }}
        />
      </GeoJSONSource>
    </Map>
  );
}

export function TransmissionMap(props: TransmissionMapProps) {
  const { colors } = useTheme();

  if (MapLibre && !isExpoGo && Platform.OS === 'android') {
    return <NativeMapLibreMap {...props} />;
  }

  // Automatic Expo Go preview fallback so every non-native feature works immediately
  if (Platform.OS === 'android' || isExpoGo) {
    return <ExpoGoPreviewMap {...props} />;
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
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  fallbackTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 8,
  },
  fallbackSub: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
  },
});
