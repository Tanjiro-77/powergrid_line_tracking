import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/src/context/ThemeContext';
import {
  FaultEstimate,
  LatLng,
  LinePolygon,
  LinePolyline,
  MapLayerType,
  Tower,
} from '@/src/types/grid';
import type { MapCameraMove, MapViewHandle } from '@/src/components/TransmissionMap';

interface ExpoGoPreviewMapProps {
  mapRef: React.RefObject<MapViewHandle | null>;
  initialCenter: LatLng;
  initialZoom: number;
  mapType: MapLayerType;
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

const TILE_SIZE = 256;

function lngToWorldX(lng: number, zoom: number): number {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  return ((lng + 180) / 360) * scale;
}

function latToWorldY(lat: number, zoom: number): number {
  const safeLat = Math.max(-85, Math.min(85, lat));
  const rad = (safeLat * Math.PI) / 180;
  const scale = TILE_SIZE * Math.pow(2, zoom);
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * scale
  );
}

function worldXToLng(wx: number, zoom: number): number {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  return (wx / scale) * 360 - 180;
}

function worldYToLat(wy: number, zoom: number): number {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const n = Math.PI - (2 * Math.PI * wy) / scale;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function getBaseTileUrl(mapType: MapLayerType, z: number, x: number, y: number, isDark: boolean): string {
  switch (mapType) {
    case 'SATELLITE':
    case 'HYBRID':
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    case 'TERRAIN':
      return `https://tile.opentopomap.org/${z}/${x}/${y}.png`;
    case 'NORMAL':
    default:
      return isDark
        ? `https://a.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`
        : `https://a.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png`;
  }
}

function getHybridOverlayUrl(z: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
}

function getHybridRoadsUrl(z: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/${z}/${y}/${x}`;
}

/**
 * 100% FREE interactive slippy tile map that runs right inside Expo Go
 * (no native MapLibre build or API key needed!). Renders real Esri satellite,
 * hybrid labels, OpenTopoMap terrain, and CARTO street tiles behind the
 * transmission lines, substation boundaries, tower pins, and fault marker.
 *
 * When built as a standalone APK (`eas build -p android --profile preview`),
 * the app automatically upgrades to GPU-accelerated MapLibre with 3D tilt.
 */
export function ExpoGoPreviewMap({
  mapRef,
  initialCenter,
  initialZoom,
  mapType,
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
}: ExpoGoPreviewMapProps) {
  const { colors } = useTheme();
  const [size, setSize] = useState({ width: 360, height: 700 });
  const [center, setCenter] = useState<LatLng>(initialCenter);
  const [zoom, setZoom] = useState<number>(Math.round(initialZoom));

  const centerRef = useRef(center);
  const zoomRef = useRef(zoom);
  centerRef.current = center;
  zoomRef.current = zoom;

  const panStartRef = useRef<{ wx: number; wy: number } | null>(null);

  useEffect(() => {
    onMapLoaded?.();
  }, []);

  const emitCamera = (nextCenter: LatLng, nextZoom: number) => {
    const safeZoom = Math.max(3, Math.min(18, nextZoom));
    const latDelta = (size.height / (TILE_SIZE * Math.pow(2, safeZoom))) * 180;
    const lngDelta = (size.width / (TILE_SIZE * Math.pow(2, safeZoom))) * 360;
    onCameraMove({
      coordinates: nextCenter,
      zoom: safeZoom,
      tilt: 0,
      bearing: 0,
      latitudeDelta: latDelta,
      longitudeDelta: lngDelta,
    });
  };

  useImperativeHandle(mapRef, () => ({
    setCameraPosition: async (config) => {
      const nextCenter = config?.coordinates
        ? {
            latitude: config.coordinates.latitude ?? centerRef.current.latitude,
            longitude: config.coordinates.longitude ?? centerRef.current.longitude,
          }
        : centerRef.current;
      const nextZoom =
        config?.zoom !== undefined
          ? Math.max(3, Math.min(18, config.zoom))
          : zoomRef.current;
      setCenter(nextCenter);
      setZoom(nextZoom);
      emitCamera(nextCenter, nextZoom);
    },
  }));

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4,
        onPanResponderGrant: () => {
          panStartRef.current = {
            wx: lngToWorldX(centerRef.current.longitude, zoomRef.current),
            wy: latToWorldY(centerRef.current.latitude, zoomRef.current),
          };
        },
        onPanResponderMove: (_, g) => {
          if (!panStartRef.current) return;
          const nextWx = panStartRef.current.wx - g.dx;
          const nextWy = panStartRef.current.wy - g.dy;
          setCenter({
            latitude: worldYToLat(nextWy, zoomRef.current),
            longitude: worldXToLng(nextWx, zoomRef.current),
          });
        },
        onPanResponderRelease: (_, g) => {
          if (!panStartRef.current) return;
          const nextWx = panStartRef.current.wx - g.dx;
          const nextWy = panStartRef.current.wy - g.dy;
          const nextCenter = {
            latitude: worldYToLat(nextWy, zoomRef.current),
            longitude: worldXToLng(nextWx, zoomRef.current),
          };
          panStartRef.current = null;
          setCenter(nextCenter);
          emitCamera(nextCenter, zoomRef.current);
        },
      }),
    [size.width, size.height]
  );

  // Compute visible raster tiles at integer tileZoom (scales smoothly for fractional zoom)
  const tileZoom = Math.max(
    3,
    Math.min(mapType === 'TERRAIN' ? 16 : 18, Math.floor(zoom))
  );
  const scaleFactor = Math.pow(2, zoom - tileZoom);
  const scaledTilePx = TILE_SIZE * scaleFactor;

  const visibleTiles = useMemo(() => {
    const numTiles = Math.pow(2, tileZoom);
    const centerWx = lngToWorldX(center.longitude, tileZoom);
    const centerWy = latToWorldY(center.latitude, tileZoom);

    const halfW = size.width / 2 / scaleFactor;
    const halfH = size.height / 2 / scaleFactor;

    const minTx = Math.floor((centerWx - halfW) / TILE_SIZE);
    const maxTx = Math.floor((centerWx + halfW) / TILE_SIZE);
    const minTy = Math.max(0, Math.floor((centerWy - halfH) / TILE_SIZE));
    const maxTy = Math.min(numTiles - 1, Math.floor((centerWy + halfH) / TILE_SIZE));

    const tiles: {
      key: string;
      x: number;
      y: number;
      left: number;
      top: number;
      baseUri: string;
      roadsUri?: string;
      labelsUri?: string;
    }[] = [];

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
        const left = size.width / 2 + (tx * TILE_SIZE - centerWx) * scaleFactor;
        const top = size.height / 2 + (ty * TILE_SIZE - centerWy) * scaleFactor;
        tiles.push({
          key: `${mapType}_${colors.isDark ? 'd' : 'l'}_${tileZoom}_${tx}_${ty}`,
          x: wrappedX,
          y: ty,
          left,
          top,
          baseUri: getBaseTileUrl(mapType, tileZoom, wrappedX, ty, colors.isDark),
          roadsUri: mapType === 'HYBRID' ? getHybridRoadsUrl(tileZoom, wrappedX, ty) : undefined,
          labelsUri: mapType === 'HYBRID' ? getHybridOverlayUrl(tileZoom, wrappedX, ty) : undefined,
        });
      }
    }
    return tiles;
  }, [center.latitude, center.longitude, tileZoom, scaleFactor, size.width, size.height, mapType, colors.isDark]);

  const project = (pt: LatLng) => {
    const cx = lngToWorldX(center.longitude, zoom);
    const cy = latToWorldY(center.latitude, zoom);
    return {
      x: size.width / 2 + (lngToWorldX(pt.longitude, zoom) - cx),
      y: size.height / 2 + (latToWorldY(pt.latitude, zoom) - cy),
    };
  };

  const renderSegments = (
    coords: LatLng[],
    color: string,
    thickness: number,
    keyPrefix: string,
    withCasing = true
  ) => {
    const out: React.ReactNode[] = [];
    for (let i = 1; i < coords.length; i++) {
      const p1 = project(coords[i - 1]);
      const p2 = project(coords[i]);
      if (
        Math.max(p1.x, p2.x) < -120 ||
        Math.min(p1.x, p2.x) > size.width + 120 ||
        Math.max(p1.y, p2.y) < -120 ||
        Math.min(p1.y, p2.y) > size.height + 120
      ) {
        continue;
      }
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      if (withCasing) {
        out.push(
          <View
            key={`${keyPrefix}_c_${i}`}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: midX - len / 2,
              top: midY - (thickness + 3) / 2,
              width: len,
              height: thickness + 3,
              borderRadius: (thickness + 3) / 2,
              backgroundColor: 'rgba(15, 23, 42, 0.72)',
              transform: [{ rotate: `${angleDeg}deg` }],
            }}
          />
        );
      }
      out.push(
        <View
          key={`${keyPrefix}_${i}`}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: midX - len / 2,
            top: midY - thickness / 2,
            width: len,
            height: thickness,
            borderRadius: thickness / 2,
            backgroundColor: color,
            transform: [{ rotate: `${angleDeg}deg` }],
          }}
        />
      );
    }
    return out;
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setSize({ width, height });
    }
  };

  const handleZoomStep = (delta: number) => {
    const nextZoom = Math.max(3, Math.min(18, Math.round(zoomRef.current) + delta));
    setZoom(nextZoom);
    emitCamera(centerRef.current, nextZoom);
  };

  const attributionLabel =
    mapType === 'TERRAIN'
      ? '© OpenTopoMap · OSM'
      : mapType === 'NORMAL'
        ? '© CARTO · OSM'
        : '© Esri World Imagery';

  return (
    <View
      style={[
        styles.canvas,
        { backgroundColor: colors.isDark ? '#0D1B2A' : '#DDE7F0' },
      ]}
      onLayout={onLayout}
      {...panResponder.panHandlers}
    >
      {/* Real free raster map tiles */}
      <View pointerEvents="none" style={styles.tilesLayer}>
        {visibleTiles.map((tile) => (
          <View
            key={tile.key}
            style={{
              position: 'absolute',
              left: tile.left,
              top: tile.top,
              width: scaledTilePx + 0.5,
              height: scaledTilePx + 0.5,
            }}
          >
            <Image
              source={{ uri: tile.baseUri }}
              style={styles.tileImg}
              contentFit="fill"
              cachePolicy="memory-disk"
              transition={120}
            />
            {tile.roadsUri && (
              <Image
                source={{ uri: tile.roadsUri }}
                style={[styles.tileImg, styles.tileOverlay]}
                contentFit="fill"
                cachePolicy="memory-disk"
              />
            )}
            {tile.labelsUri && (
              <Image
                source={{ uri: tile.labelsUri }}
                style={[styles.tileImg, styles.tileOverlay]}
                contentFit="fill"
                cachePolicy="memory-disk"
              />
            )}
          </View>
        ))}
      </View>

      {/* Substation / boundary polygons */}
      {polygons.map((pg) => {
        if (pg.coordinates.length < 3) return null;
        const pts = pg.coordinates.map(project);
        const minX = Math.min(...pts.map((p) => p.x));
        const maxX = Math.max(...pts.map((p) => p.x));
        const minY = Math.min(...pts.map((p) => p.y));
        const maxY = Math.max(...pts.map((p) => p.y));
        return (
          <View
            key={pg.id}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: minX,
              top: minY,
              width: Math.max(12, maxX - minX),
              height: Math.max(12, maxY - minY),
              backgroundColor: pg.fillColor || 'rgba(220,38,38,0.22)',
              borderColor: pg.strokeColor || '#DC2626',
              borderWidth: 2,
              borderRadius: 4,
            }}
          />
        );
      })}

      {/* Transmission line corridors */}
      {showPolylines &&
        polylines.map((ply) =>
          renderSegments(
            ply.coordinates,
            ply.color || '#0284C7',
            Math.max(3.5, ply.width),
            ply.id
          )
        )}

      {/* TWFL Fault span highlight */}
      {faultEstimate &&
        renderSegments(
          [
            {
              latitude: faultEstimate.fromTower.latitude,
              longitude: faultEstimate.fromTower.longitude,
            },
            {
              latitude: faultEstimate.toTower.latitude,
              longitude: faultEstimate.toTower.longitude,
            },
          ],
          '#FACC15',
          7,
          'fault_span'
        )}

      {/* Optional OSRM driving road route */}
      {roadRouteCoords.length >= 2 &&
        renderSegments(roadRouteCoords, '#38BDF8', 5, 'road_route')}

      {/* Clickable tower & substation pins */}
      {towers.map((t) => {
        const pt = project({ latitude: t.latitude, longitude: t.longitude });
        if (
          pt.x < -40 ||
          pt.x > size.width + 40 ||
          pt.y < -40 ||
          pt.y > size.height + 40
        ) {
          return null;
        }
        const isSelected = selectedTower?.id === t.id;
        const isSub = t.category === 'substation';
        const pinColor = t.lineColor || colors.primary;
        return (
          <TouchableOpacity
            key={t.id}
            onPress={() => onMarkerPress(t.id)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={[
              styles.pinWrap,
              {
                left: pt.x - 16,
                top: pt.y - 16,
                zIndex: isSelected ? 20 : isSub ? 10 : 5,
              },
            ]}
          >
            <View
              style={[
                styles.pinDot,
                {
                  backgroundColor: isSelected ? '#0EA5E9' : pinColor,
                  borderColor: isSelected ? '#FDE047' : '#FFFFFF',
                  borderWidth: isSelected ? 3 : 2,
                  borderRadius: isSub ? 5 : 10,
                  width: isSelected ? 20 : isSub ? 18 : 14,
                  height: isSelected ? 20 : isSub ? 18 : 14,
                },
              ]}
            />
            {(zoom >= 13 || isSelected || isSub) && (
              <View
                style={[
                  styles.pinLabel,
                  {
                    backgroundColor: isSelected
                      ? '#0EA5E9'
                      : 'rgba(15, 23, 42, 0.86)',
                  },
                ]}
              >
                <Text style={styles.pinLabelText} numberOfLines={1}>
                  {t.locNo || t.name}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        );
      })}

      {/* TWFL fault pin */}
      {faultEstimate &&
        (() => {
          const pt = project(faultEstimate.interpolatedCoord);
          return (
            <View
              pointerEvents="none"
              style={[styles.faultPin, { left: pt.x - 16, top: pt.y - 16 }]}
            >
              <Ionicons name="flash" size={16} color="#FEF08A" />
            </View>
          );
        })()}

      {/* Zoom +/- controls */}
      <View style={styles.zoomBox}>
        <TouchableOpacity
          onPress={() => handleZoomStep(1)}
          style={[
            styles.zoomBtn,
            { backgroundColor: colors.surfaceFloating, borderColor: colors.border },
          ]}
        >
          <Ionicons name="add" size={20} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => handleZoomStep(-1)}
          style={[
            styles.zoomBtn,
            { backgroundColor: colors.surfaceFloating, borderColor: colors.border },
          ]}
        >
          <Ionicons name="remove" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      {/* Free tile attribution pill */}
      <View pointerEvents="none" style={styles.attribPill}>
        <Text style={styles.attribText}>
          {attributionLabel} · Z{Math.round(zoom)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  tilesLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  tileImg: {
    width: '100%',
    height: '100%',
  },
  tileOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  pinWrap: {
    position: 'absolute',
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDot: {
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  pinLabel: {
    position: 'absolute',
    top: -19,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  pinLabelText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  faultPin: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#DC2626',
    borderWidth: 2,
    borderColor: '#FEF08A',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 30,
  },
  zoomBox: {
    position: 'absolute',
    left: 12,
    bottom: 84,
    gap: 6,
  },
  zoomBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  attribPill: {
    position: 'absolute',
    left: 12,
    bottom: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  attribText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#F1F5F9',
  },
});
