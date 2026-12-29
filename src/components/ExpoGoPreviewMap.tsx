import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Animated,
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
  SavedPlace,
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
  measurePoints: LatLng[];
  savedPlaces: SavedPlace[];
  showCrosshair: boolean;
  showPolylines: boolean;
  onCameraMove: (event: MapCameraMove) => void;
  onMarkerPress: (towerId: string) => void;
  onMapPress?: (coord: LatLng) => void;
  onPlacePress?: (place: SavedPlace) => void;
  onMapLoaded?: () => void;
}

const TILE_SIZE = 256;
const MAX_ZOOM = 21;
const MIN_ZOOM = 3;
const MAX_VISIBLE_LABELS = 28;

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

function getBaseTileUrl(
  mapType: MapLayerType,
  z: number,
  x: number,
  y: number,
  isDark: boolean
): string {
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

function getHybridLabelsUrl(z: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
}

/**
 * High-FPS interactive Expo Go map canvas using ZERO-rerender transform dragging
 * and pinching (`setNativeProps` on a single layer group). React only re-renders
 * ONCE when your fingers lift!
 */
export const ExpoGoPreviewMap = React.memo(function ExpoGoPreviewMap({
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
  measurePoints,
  savedPlaces,
  showCrosshair,
  showPolylines,
  onCameraMove,
  onMarkerPress,
  onMapPress,
  onPlacePress,
  onMapLoaded,
}: ExpoGoPreviewMapProps) {
  const { colors } = useTheme();
  const [size, setSize] = useState({ width: 360, height: 700 });
  const [center, setCenter] = useState<LatLng>(initialCenter);
  const [zoom, setZoom] = useState<number>(Math.round(initialZoom));

  const panX = useRef(new Animated.Value(0)).current;
  const panY = useRef(new Animated.Value(0)).current;
  const pinchScale = useRef(new Animated.Value(1)).current;
  const centerRef = useRef(center);
  const zoomRef = useRef(zoom);
  const sizeRef = useRef(size);
  const onMapPressRef = useRef(onMapPress);
  const onCameraMoveRef = useRef(onCameraMove);

  centerRef.current = center;
  zoomRef.current = zoom;
  sizeRef.current = size;
  onMapPressRef.current = onMapPress;
  onCameraMoveRef.current = onCameraMove;

  // Live gesture delta applied directly to native View transform (0 JS re-renders!)
  const gestureRef = useRef<{
    dx: number;
    dy: number;
    scale: number;
    isPinch: boolean;
    startDist: number;
    startZ: number;
    startWx: number;
    startWy: number;
  }>({
    dx: 0,
    dy: 0,
    scale: 1,
    isPinch: false,
    startDist: 0,
    startZ: zoom,
    startWx: 0,
    startWy: 0,
  });

  const lastTapRef = useRef<number>(0);

  useEffect(() => {
    onMapLoaded?.();
  }, []);

  const applyTransform = (dx: number, dy: number, scale: number) => {
    panX.setValue(dx);
    panY.setValue(dy);
    pinchScale.setValue(scale);
  };

  const resetTransform = () => {
    panX.setValue(0);
    panY.setValue(0);
    pinchScale.setValue(1);
  };

  const emitCamera = (nextCenter: LatLng, nextZoom: number) => {
    const safeZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
    const latDelta = (sizeRef.current.height / (TILE_SIZE * Math.pow(2, safeZoom))) * 180;
    const lngDelta = (sizeRef.current.width / (TILE_SIZE * Math.pow(2, safeZoom))) * 360;
    onCameraMoveRef.current({
      coordinates: nextCenter,
      zoom: safeZoom,
      tilt: 0,
      bearing: 0,
      latitudeDelta: latDelta,
      longitudeDelta: lngDelta,
    });
  };

  const commitGesture = () => {
    const g = gestureRef.current;
    if (g.dx === 0 && g.dy === 0 && g.scale === 1) {
      resetTransform();
      return;
    }

    let nextCenter = centerRef.current;
    let nextZoom = zoomRef.current;

    if (g.isPinch && g.scale !== 1) {
      const deltaZ = Math.log2(Math.max(0.25, Math.min(4, g.scale)));
      nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, g.startZ + deltaZ));
    } else if (g.dx !== 0 || g.dy !== 0) {
      const nextWx = g.startWx - g.dx;
      const nextWy = g.startWy - g.dy;
      nextCenter = {
        latitude: worldYToLat(nextWy, g.startZ),
        longitude: worldXToLng(nextWx, g.startZ),
      };
    }

    g.dx = 0;
    g.dy = 0;
    g.scale = 1;
    g.isPinch = false;

    resetTransform();
    setCenter(nextCenter);
    setZoom(nextZoom);
    emitCamera(nextCenter, nextZoom);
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
          ? Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, config.zoom))
          : zoomRef.current;
      resetTransform();
      setCenter(nextCenter);
      setZoom(nextZoom);
      emitCamera(nextCenter, nextZoom);
    },
  }));

  const getTouchDistance = (touches: readonly any[]) => {
    if (touches.length < 2) return 0;
    const dx = touches[0].pageX - touches[1].pageX;
    const dy = touches[0].pageY - touches[1].pageY;
    return Math.hypot(dx, dy);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (evt) => evt.nativeEvent.touches.length >= 2,
        onMoveShouldSetPanResponder: (evt, gs) =>
          evt.nativeEvent.touches.length >= 2 ||
          Math.abs(gs.dx) > 6 ||
          Math.abs(gs.dy) > 6,
        onPanResponderGrant: (evt) => {
          const touches = evt.nativeEvent.touches;
          const g = gestureRef.current;
          g.dx = 0;
          g.dy = 0;
          g.scale = 1;
          g.startZ = zoomRef.current;
          g.startWx = lngToWorldX(centerRef.current.longitude, zoomRef.current);
          g.startWy = latToWorldY(centerRef.current.latitude, zoomRef.current);
          if (touches.length >= 2) {
            g.isPinch = true;
            g.startDist = Math.max(12, getTouchDistance(touches));
          } else {
            g.isPinch = false;
            g.startDist = 0;
          }
        },
        onPanResponderMove: (evt, gs) => {
          const touches = evt.nativeEvent.touches;
          const g = gestureRef.current;
          if (touches.length >= 2) {
            const dist = Math.max(12, getTouchDistance(touches));
            if (!g.isPinch || g.startDist <= 0) {
              g.isPinch = true;
              g.startDist = dist;
              g.startZ = zoomRef.current;
              return;
            }
            const rawScale = dist / g.startDist;
            const maxScale = Math.pow(2, MAX_ZOOM - g.startZ);
            const minScale = Math.pow(2, MIN_ZOOM - g.startZ);
            g.scale = Math.max(minScale, Math.min(maxScale, rawScale));
            applyTransform(0, 0, g.scale);
            return;
          }

          if (g.isPinch) return;
          g.dx = gs.dx;
          g.dy = gs.dy;
          applyTransform(gs.dx, gs.dy, 1);
        },
        onPanResponderRelease: commitGesture,
        onPanResponderTerminate: commitGesture,
      }),
    []
  );

  const handleCanvasPress = (e: any) => {
    const now = Date.now();
    const { locationX, locationY } = e.nativeEvent;
    const z = zoomRef.current;
    const cx = lngToWorldX(centerRef.current.longitude, z);
    const cy = latToWorldY(centerRef.current.latitude, z);
    const targetWx = cx + (locationX - sizeRef.current.width / 2);
    const targetWy = cy + (locationY - sizeRef.current.height / 2);
    const targetCoord = {
      latitude: worldYToLat(targetWy, z),
      longitude: worldXToLng(targetWx, z),
    };

    if (onMapPressRef.current) {
      onMapPressRef.current(targetCoord);
      return;
    }

    if (now - lastTapRef.current < 280) {
      const nextZoom = Math.min(MAX_ZOOM, z + 1.5);
      setCenter(targetCoord);
      setZoom(nextZoom);
      emitCamera(targetCoord, nextZoom);
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
    }
  };

  // Native tile zoom cap (Esri/CARTO=19, OpenTopo=16). Above cap tiles overscale cleanly to Z21!
  const nativeMaxZoom = mapType === 'TERRAIN' ? 16 : 19;
  const tileZoom = Math.max(MIN_ZOOM, Math.min(nativeMaxZoom, Math.floor(zoom)));
  const scaleFactor = Math.pow(2, zoom - tileZoom);
  const scaledTilePx = TILE_SIZE * scaleFactor;

  const visibleTiles = useMemo(() => {
    const numTiles = Math.pow(2, tileZoom);
    const centerWx = lngToWorldX(center.longitude, tileZoom);
    const centerWy = latToWorldY(center.latitude, tileZoom);
    const halfW = size.width / 2 / scaleFactor;
    const halfH = size.height / 2 / scaleFactor;
    // 1-tile overscan ring so dragging reveals ALREADY-LOADED tiles instead of white gaps!
    const overscan = 1;
    const minTx = Math.floor((centerWx - halfW) / TILE_SIZE) - overscan;
    const maxTx = Math.floor((centerWx + halfW) / TILE_SIZE) + overscan;
    const minTy = Math.max(0, Math.floor((centerWy - halfH) / TILE_SIZE) - overscan);
    const maxTy = Math.min(numTiles - 1, Math.floor((centerWy + halfH) / TILE_SIZE) + overscan);

    const tiles: {
      key: string;
      left: number;
      top: number;
      baseUri: string;
      labelsUri?: string;
    }[] = [];

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
        tiles.push({
          key: `${mapType}_${colors.isDark ? 'd' : 'l'}_${tileZoom}_${wrappedX}_${ty}`,
          left: size.width / 2 + (tx * TILE_SIZE - centerWx) * scaleFactor,
          top: size.height / 2 + (ty * TILE_SIZE - centerWy) * scaleFactor,
          baseUri: getBaseTileUrl(mapType, tileZoom, wrappedX, ty, colors.isDark),
          labelsUri:
            mapType === 'HYBRID' ? getHybridLabelsUrl(tileZoom, wrappedX, ty) : undefined,
        });
      }
    }
    return tiles;
  }, [
    center.latitude,
    center.longitude,
    tileZoom,
    scaleFactor,
    size.width,
    size.height,
    mapType,
    colors.isDark,
  ]);

  // Lightweight parent fallback (no overscan) only when zoomed in close, keeping total image count low
  const parentZoom = Math.max(MIN_ZOOM, tileZoom - 2);
  const parentScale = Math.pow(2, zoom - parentZoom);
  const parentTilePx = TILE_SIZE * parentScale;
  const parentTiles = useMemo(() => {
    if (tileZoom < 12) return [];
    const numTiles = Math.pow(2, parentZoom);
    const centerWx = lngToWorldX(center.longitude, parentZoom);
    const centerWy = latToWorldY(center.latitude, parentZoom);
    const halfW = size.width / 2 / parentScale;
    const halfH = size.height / 2 / parentScale;
    const minTx = Math.floor((centerWx - halfW) / TILE_SIZE);
    const maxTx = Math.floor((centerWx + halfW) / TILE_SIZE);
    const minTy = Math.max(0, Math.floor((centerWy - halfH) / TILE_SIZE));
    const maxTy = Math.min(numTiles - 1, Math.floor((centerWy + halfH) / TILE_SIZE));
    const out: { key: string; left: number; top: number; uri: string }[] = [];
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
        out.push({
          key: `p_${mapType}_${parentZoom}_${wrappedX}_${ty}`,
          left: size.width / 2 + (tx * TILE_SIZE - centerWx) * parentScale,
          top: size.height / 2 + (ty * TILE_SIZE - centerWy) * parentScale,
          uri: getBaseTileUrl(mapType, parentZoom, wrappedX, ty, colors.isDark),
        });
      }
    }
    return out;
  }, [
    center.latitude,
    center.longitude,
    tileZoom,
    parentZoom,
    parentScale,
    size.width,
    size.height,
    mapType,
    colors.isDark,
  ]);

  const cx = lngToWorldX(center.longitude, zoom);
  const cy = latToWorldY(center.latitude, zoom);
  const project = (pt: LatLng) => ({
    x: size.width / 2 + (lngToWorldX(pt.longitude, zoom) - cx),
    y: size.height / 2 + (latToWorldY(pt.latitude, zoom) - cy),
  });

  // Render clean polylines (single crisp layer when many segments for max FPS!)
  const polylineNodes = useMemo(() => {
    const out: React.ReactNode[] = [];
    const totalPts = polylines.reduce((s, p) => s + p.coordinates.length, 0);
    const useCasing = totalPts < 180;

    const pushSegs = (
      coords: LatLng[],
      color: string,
      thickness: number,
      prefix: string,
      casing: boolean
    ) => {
      for (let i = 1; i < coords.length; i++) {
        const p1 = project(coords[i - 1]);
        const p2 = project(coords[i]);
        if (
          Math.max(p1.x, p2.x) < -80 ||
          Math.min(p1.x, p2.x) > size.width + 80 ||
          Math.max(p1.y, p2.y) < -80 ||
          Math.min(p1.y, p2.y) > size.height + 80
        ) {
          continue;
        }
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const len = Math.hypot(dx, dy);
        if (len < 1.5) continue;
        const angle = `${(Math.atan2(dy, dx) * 180) / Math.PI}deg`;
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        if (casing) {
          out.push(
            <View
              key={`${prefix}_c_${i}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: midX - len / 2,
                top: midY - (thickness + 2.5) / 2,
                width: len,
                height: thickness + 2.5,
                backgroundColor: 'rgba(15,23,42,0.75)',
                transform: [{ rotate: angle }],
              }}
            />
          );
        }
        out.push(
          <View
            key={`${prefix}_${i}`}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: midX - len / 2,
              top: midY - thickness / 2,
              width: len,
              height: thickness,
              backgroundColor: color,
              transform: [{ rotate: angle }],
            }}
          />
        );
      }
    };

    if (showPolylines) {
      for (const ply of polylines) {
        pushSegs(ply.coordinates, ply.color || '#0284C7', Math.max(3.5, ply.width), ply.id, useCasing);
      }
    }
    if (faultEstimate) {
      pushSegs(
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
        'fault_span',
        true
      );
    }
    if (roadRouteCoords.length >= 2) {
      pushSegs(roadRouteCoords, '#38BDF8', 5, 'road_route', false);
    }
    if (measurePoints.length >= 2) {
      pushSegs(measurePoints, '#FDE047', 4, 'measure_seg', true);
    }
    if (measurePoints.length >= 3) {
      pushSegs(
        [measurePoints[measurePoints.length - 1], measurePoints[0]],
        'rgba(34,211,238,0.85)',
        2.5,
        'measure_close',
        false
      );
    }
    return out;
  }, [polylines, showPolylines, faultEstimate, roadRouteCoords, measurePoints, center, zoom, size]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  };

  const handleZoomStep = (delta: number) => {
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoomRef.current + delta));
    setZoom(nextZoom);
    emitCamera(centerRef.current, nextZoom);
  };

  const attributionLabel =
    mapType === 'TERRAIN'
      ? '© OpenTopoMap'
      : mapType === 'NORMAL'
        ? '© CARTO · OSM'
        : '© Esri Satellite';

  let labelsShown = 0;

  const isSatBg = mapType === 'HYBRID' || mapType === 'SATELLITE' || colors.isDark;

  return (
    <View
      style={[
        styles.canvas,
        { backgroundColor: isSatBg ? '#14221C' : '#CBD5E1' },
      ]}
      onLayout={onLayout}
      {...panResponder.panHandlers}
    >
      {/* Single transform world container (no hardware texture re-upload stalls!) */}
      <Animated.View
        style={[
          styles.fill,
          {
            transform: [
              { translateX: panX },
              { translateY: panY },
              { scale: pinchScale },
            ],
          },
        ]}
      >
        {/* Parent fallback tiles (instant backdrop while high-res tiles load) */}
        <View pointerEvents="none" style={styles.fill}>
          {parentTiles.map((pt) => (
            <Image
              key={pt.key}
              source={{ uri: pt.uri }}
              recyclingKey={pt.uri}
              style={{
                position: 'absolute',
                left: pt.left,
                top: pt.top,
                width: parentTilePx + 1,
                height: parentTilePx + 1,
              }}
              contentFit="fill"
              cachePolicy="memory-disk"
            />
          ))}
        </View>

        {/* Crisp raster satellite / street tiles with 1-tile preloaded overscan ring */}
        <View pointerEvents="none" style={styles.fill}>
          {visibleTiles.map((tile) => (
            <View
              key={tile.key}
              style={{
                position: 'absolute',
                left: tile.left,
                top: tile.top,
                width: scaledTilePx + 1,
                height: scaledTilePx + 1,
              }}
            >
              <Image
                source={{ uri: tile.baseUri }}
                recyclingKey={tile.baseUri}
                style={styles.tileImg}
                contentFit="fill"
                cachePolicy="memory-disk"
              />
              {tile.labelsUri && (
                <Image
                  source={{ uri: tile.labelsUri }}
                  recyclingKey={tile.labelsUri}
                  style={[styles.tileImg, styles.tileOverlay]}
                  contentFit="fill"
                  cachePolicy="memory-disk"
                />
              )}
            </View>
          ))}
        </View>

        {/* Tap catcher for Survey / Measure / Double-Tap Zoom */}
        <TouchableOpacity
          activeOpacity={1}
          onPress={handleCanvasPress}
          style={styles.fill}
        />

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

        {/* Lines */}
        {polylineNodes}

        {/* Tower & Substation Pins + FULL UNCLIPPED labels (capped for smooth FPS) */}
        {towers.map((t) => {
          const pt = project({ latitude: t.latitude, longitude: t.longitude });
          if (
            pt.x < -70 ||
            pt.x > size.width + 70 ||
            pt.y < -60 ||
            pt.y > size.height + 60
          ) {
            return null;
          }
          const isSelected = selectedTower?.id === t.id;
          const isSub = t.category === 'substation';
          const isCrossing = t.category === 'crossing';
          const isAngle = t.category === 'angle_point';
          const pinColor = t.lineColor || colors.primary;
          const wantLabel =
            (isSelected || isSub || isCrossing || zoom >= 12.5) &&
            labelsShown < MAX_VISIBLE_LABELS;
          if (wantLabel) labelsShown++;

          const shortType = t.towerType ? ` · ${t.towerType.split(' ')[0]}` : '';
          const ext = t.extension ? ` ${t.extension}` : '';
          const labelText = isSub
            ? t.name
            : isCrossing
              ? `⚠ ${t.crossings || t.name}`
              : zoom >= 15.5 || isSelected
                ? `Loc ${t.locNo || t.name}${shortType}${ext}`
                : `Loc ${t.locNo || t.name}`;

          // Pure fast View shapes (no heavy Ionicons font glyph rasterization per marker!)
          const signSize = isSelected ? 22 : isSub ? 17 : isCrossing ? 16 : isAngle ? 14 : 13;
          const signBg = isSelected
            ? '#0EA5E9'
            : isCrossing
              ? '#D97706'
              : isSub
                ? '#0F172A'
                : pinColor;

          return (
            <React.Fragment key={t.id}>
              <TouchableOpacity
                onPress={() => onMarkerPress(t.id)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={[
                  styles.pinWrap,
                  {
                    left: pt.x - 16,
                    top: pt.y - 16,
                    zIndex: isSelected ? 22 : isSub ? 14 : isCrossing ? 12 : 6,
                  },
                ]}
              >
                <View
                  style={{
                    backgroundColor: signBg,
                    borderColor: isSelected ? '#FDE047' : '#FFFFFF',
                    borderWidth: isSelected ? 2.5 : 1.75,
                    borderRadius: isSub ? 4 : isCrossing ? 3 : isAngle ? 2 : signSize / 2,
                    width: signSize,
                    height: signSize,
                    transform: isAngle && !isSelected ? [{ rotate: '45deg' }] : undefined,
                  }}
                />
              </TouchableOpacity>
              {wantLabel && (
                <View
                  pointerEvents="none"
                  style={[
                    styles.labelAnchor,
                    {
                      left: pt.x - 95,
                      top: pt.y - (isSelected ? 38 : 32),
                      zIndex: isSelected ? 24 : 11,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.pinLabel,
                      {
                        backgroundColor: isSelected
                          ? '#0EA5E9'
                          : isSub
                            ? 'rgba(30, 41, 59, 0.92)'
                            : 'rgba(15, 23, 42, 0.88)',
                        borderColor: isSelected ? '#FDE047' : 'rgba(255,255,255,0.28)',
                      },
                    ]}
                  >
                    <Text style={styles.pinLabelText} numberOfLines={1}>
                      {labelText}
                    </Text>
                  </View>
                </View>
              )}
            </React.Fragment>
          );
        })}

        {/* Saved Places pins */}
        {savedPlaces.map((p) => {
          const pt = project({ latitude: p.latitude, longitude: p.longitude });
          if (
            pt.x < -70 ||
            pt.x > size.width + 70 ||
            pt.y < -60 ||
            pt.y > size.height + 60
          ) {
            return null;
          }
          return (
            <React.Fragment key={p.id}>
              <TouchableOpacity
                onPress={() => onPlacePress?.(p)}
                style={[styles.placePin, { left: pt.x - 13, top: pt.y - 13 }]}
              >
                <Ionicons name="bookmark" size={14} color="#FFFFFF" />
              </TouchableOpacity>
              <View
                pointerEvents="none"
                style={[
                  styles.labelAnchor,
                  { left: pt.x - 95, top: pt.y + 15, zIndex: 17 },
                ]}
              >
                <View
                  style={[
                    styles.pinLabel,
                    { backgroundColor: 'rgba(120, 53, 15, 0.92)', borderColor: '#FDE047' },
                  ]}
                >
                  <Text style={styles.pinLabelText} numberOfLines={1}>
                    {p.name}
                  </Text>
                </View>
              </View>
            </React.Fragment>
          );
        })}

        {/* Measurement vertices */}
        {measurePoints.map((mp, idx) => {
          const pt = project(mp);
          return (
            <View
              key={`mp_${idx}`}
              pointerEvents="none"
              style={[styles.measureNode, { left: pt.x - 10, top: pt.y - 10 }]}
            >
              <Text style={styles.measureNodeText}>{idx + 1}</Text>
            </View>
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
      </Animated.View>

      {/* Center Crosshair Target (fixed on screen) */}
      {showCrosshair && (
        <View pointerEvents="none" style={styles.crosshairWrap}>
          <View style={styles.crosshairH} />
          <View style={styles.crosshairV} />
          <View style={styles.crosshairDot} />
        </View>
      )}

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

      {/* Attribution & live close-up zoom badge */}
      <View pointerEvents="none" style={styles.attribPill}>
        <Text style={styles.attribText}>
          {attributionLabel} · Zoom {zoom.toFixed(1)}/{MAX_ZOOM}
          {zoom >= 18.5 ? ' (CLOSE-UP)' : ''}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  canvas: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  fill: {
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
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelAnchor: {
    position: 'absolute',
    width: 190,
    alignItems: 'center',
  },
  pinLabel: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
  },
  pinLabelText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  placePin: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#D97706',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 18,
  },
  measureNode: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#0891B2',
    borderWidth: 2,
    borderColor: '#FEF08A',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 28,
  },
  measureNodeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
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
  crosshairWrap: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 36,
    height: 36,
    marginLeft: -18,
    marginTop: -18,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 25,
  },
  crosshairH: {
    position: 'absolute',
    width: 32,
    height: 2,
    backgroundColor: '#FEF08A',
  },
  crosshairV: {
    position: 'absolute',
    width: 2,
    height: 32,
    backgroundColor: '#FEF08A',
  },
  crosshairDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0EA5E9',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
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
  },
  attribPill: {
    position: 'absolute',
    left: 12,
    bottom: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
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
