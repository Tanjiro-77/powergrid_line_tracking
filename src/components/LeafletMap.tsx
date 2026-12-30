import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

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
import type { MapCameraMove, MapViewHandle } from '@/src/components/TransmissionMap';
import { readCachedTileDataUrl } from '@/src/utils/offlineTileCache';

export interface RowCorridorShape {
  color: string;
  coordinates: LatLng[];
}

interface LeafletMapProps {
  mapRef: React.RefObject<MapViewHandle | null>;
  initialCenter: LatLng;
  initialZoom: number;
  mapType: MapLayerType;
  locationGranted?: boolean;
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

const LEAFLET_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #0B1220; font-family: -apple-system, Roboto, sans-serif; }
  .leaflet-container { background: #0B1220; font-family: -apple-system, Roboto, sans-serif; }
  .leaflet-control-attribution {
    background: rgba(20, 20, 22, 0.72) !important;
    backdrop-filter: blur(18px) saturate(180%);
    -webkit-backdrop-filter: blur(18px) saturate(180%);
    color: rgba(235, 235, 245, 0.85) !important;
    font-size: 9px !important;
    padding: 2px 7px !important;
    border-radius: 8px 0 0 0 !important;
    border-top: 0.5px solid rgba(255, 255, 255, 0.16);
    border-left: 0.5px solid rgba(255, 255, 255, 0.16);
    margin: 0 !important;
  }
  .leaflet-control-attribution a { color: rgba(100, 181, 246, 0.95) !important; }
  .leaflet-control-zoom {
    border: 0.5px solid rgba(255, 255, 255, 0.22) !important;
    border-top: 1px solid rgba(255, 255, 255, 0.34) !important;
    border-radius: 19px !important;
    overflow: hidden;
    backdrop-filter: blur(22px) saturate(180%);
    -webkit-backdrop-filter: blur(22px) saturate(180%);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.22) !important;
    margin: 0 0 68px 10px !important;
  }
  .leaflet-control-zoom a {
    width: 38px !important;
    height: 38px !important;
    line-height: 37px !important;
    font-size: 18px !important;
    font-weight: 600 !important;
    background: rgba(28, 28, 30, 0.78) !important;
    color: #FFFFFF !important;
    border-bottom: 0.5px solid rgba(255, 255, 255, 0.14) !important;
  }
  .leaflet-control-zoom a:last-child { border-bottom: none !important; }
  .light-ui .leaflet-control-zoom {
    border: 0.5px solid rgba(0, 0, 0, 0.12) !important;
    border-top: 1px solid rgba(255, 255, 255, 0.96) !important;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.14) !important;
  }
  .light-ui .leaflet-control-zoom a {
    background: rgba(255, 255, 255, 0.84) !important;
    color: #000000 !important;
    border-bottom: 0.5px solid rgba(60, 60, 67, 0.16) !important;
  }
  .light-ui, .light-ui .leaflet-container { background: #E2E8F0; }

  .gt-pin-wrap { position: relative; display: flex; align-items: center; justify-content: center; }
  .gt-dot {
    border: 2px solid #FFFFFF;
    border-radius: 50%;
    box-shadow: 0 2px 5px rgba(0,0,0,0.45);
  }
  .gt-sub {
    border: 2px solid #FFFFFF;
    border-radius: 4px;
    background: #0F172A;
    box-shadow: 0 2px 6px rgba(0,0,0,0.55);
  }
  .gt-angle {
    border: 2px solid #E9D5FF;
    border-radius: 3px;
    transform: rotate(45deg);
    box-shadow: 0 2px 5px rgba(0,0,0,0.45);
  }
  .gt-cross {
    border: 2px solid #FEF3C7;
    border-radius: 4px;
    background: #D97706;
    box-shadow: 0 2px 6px rgba(0,0,0,0.5);
  }
  .gt-sel-ring {
    position: absolute;
    width: 34px; height: 34px;
    border-radius: 50%;
    border: 2.5px solid #FDE047;
    background: rgba(14,165,233,0.18);
    box-shadow: 0 0 0 2px rgba(2,6,23,0.8);
    animation: gtPulse 1.8s ease-out infinite;
  }
  .gt-lbl {
    position: absolute;
    bottom: calc(100% + 4px);
    left: 50%;
    transform: translateX(-50%);
    white-space: nowrap;
    background: rgba(2,6,23,0.9);
    color: #FFFFFF;
    border: 1px solid rgba(255,255,255,0.4);
    border-radius: 6px;
    padding: 1px 6px;
    font-size: 10px;
    font-weight: 800;
    line-height: 14px;
    box-shadow: 0 2px 6px rgba(0,0,0,0.38);
    pointer-events: none;
  }
  .gt-lbl-sel {
    color: #FEF08A;
    border: 1.5px solid #FDE047;
    font-size: 10.5px;
    padding: 2px 7px;
  }
  .gt-lbl-sub { background: rgba(15,23,42,0.95); border-color: rgba(226,232,240,0.8); }
  .gt-lbl-cross { background: rgba(120,53,15,0.95); border-color: #FCD34D; color: #FEF3C7; }
  .gt-place-pin {
    width: 24px; height: 24px; border-radius: 50%;
    background: #D97706; border: 2px solid #FFFFFF;
    color: #FFFFFF; font-size: 11px; font-weight: 900;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 2px 6px rgba(0,0,0,0.45);
  }
  .gt-place-lbl {
    position: absolute; top: calc(100% + 3px); left: 50%; transform: translateX(-50%);
    white-space: nowrap; background: rgba(69,26,3,0.94); color: #FEF3C7;
    border: 1px solid #FDE047; border-radius: 5px; padding: 1px 5px;
    font-size: 9.5px; font-weight: 800; pointer-events: none;
  }
  .gt-fault-pin {
    width: 28px; height: 28px; border-radius: 50%;
    background: #DC2626; border: 2.5px solid #FEF08A;
    color: #FEF08A; font-size: 14px; font-weight: 900;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 0 0 5px rgba(220,38,38,0.35), 0 3px 10px rgba(0,0,0,0.5);
    animation: gtPulse 1.4s ease-out infinite;
  }
  .gt-measure-pt {
    border-radius: 50%; border: 2px solid #FFFFFF;
    color: #FFFFFF; font-size: 10px; font-weight: 900;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 0 0 1.5px rgba(2,6,23,0.75);
  }
  .gt-gps {
    width: 16px; height: 16px; border-radius: 50%;
    background: #2563EB; border: 2.5px solid #FFFFFF;
    box-shadow: 0 0 0 7px rgba(37,99,235,0.28), 0 2px 6px rgba(0,0,0,0.35);
    animation: gtPulse 2s ease-out infinite;
  }
  @keyframes gtPulse {
    0% { box-shadow: 0 0 0 0 rgba(56,189,248,0.55); }
    70% { box-shadow: 0 0 0 12px rgba(56,189,248,0); }
    100% { box-shadow: 0 0 0 0 rgba(56,189,248,0); }
  }
  /* Fixed Google-Earth-style center crosshair reticle */
  #crosshair {
    display: none;
    position: fixed;
    left: 50%; top: 50%;
    width: 44px; height: 44px;
    transform: translate(-50%, -50%);
    pointer-events: none;
    z-index: 900;
  }
  #crosshair.show { display: block; }
  .ch-ring {
    position: absolute; left: 50%; top: 50%;
    width: 18px; height: 18px; border-radius: 50%;
    transform: translate(-50%, -50%);
    border: 2px solid #FDE047;
    box-shadow: 0 0 0 1.5px rgba(2,6,23,0.85), inset 0 0 0 1px rgba(2,6,23,0.65);
  }
  .ch-dot {
    position: absolute; left: 50%; top: 50%;
    width: 5px; height: 5px; border-radius: 50%;
    transform: translate(-50%, -50%);
    background: #FDE047;
    box-shadow: 0 0 0 1.5px #020617;
  }
  .ch-h, .ch-v {
    position: absolute; background: #FFFFFF;
    box-shadow: 0 0 2px #020617;
  }
  .ch-h { top: 50%; width: 10px; height: 2px; transform: translateY(-50%); }
  .ch-h.l { left: 0; } .ch-h.r { right: 0; }
  .ch-v { left: 50%; width: 2px; height: 10px; transform: translateX(-50%); }
  .ch-v.t { top: 0; } .ch-v.b { bottom: 0; }
</style>
</head>
<body>
<div id="map"></div>
<div id="crosshair">
  <div class="ch-h l"></div><div class="ch-h r"></div>
  <div class="ch-v t"></div><div class="ch-v b"></div>
  <div class="ch-ring"></div>
  <div class="ch-dot"></div>
</div>
<script>
  function _gtInit(p) {
    if (window.GT_UPDATE && typeof L !== 'undefined') window.GT_UPDATE(p);
  }
</script>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" onerror="var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';s.onload=function(){if(window._gtPending){window.GT_UPDATE&&window.GT_UPDATE(window._gtPending);}};s.onerror=function(){var m=document.getElementById('map');if(m){m.innerHTML='<div style=&quot;color:#CBD5E1;font-size:13px;font-weight:600;padding:36px 24px;text-align:center;line-height:1.5&quot;>Offline on first launch.<br/><br/>Connect once to cache the Expo Go map engine — or install the standalone GridTrace APK for built-in offline MapLibre maps.</div>';}};document.head.appendChild(s);"></script>
<script>
(function () {
  var map = null;
  var baseLayer = null;
  var labelLayer = null;
  var currentStyleKey = '';
  var surveyFrom = null;
  var surveyLine = null;
  var state = { showTowerLabels: true, showCrosshair: false, maxLabels: 18 };
  var towerMarkers = [];

  var polyGroup = null;
  var lineGroup = null;
  var markerGroup = null;
  var placeGroup = null;
  var measureGroup = null;
  var faultGroup = null;
  var gpsMarker = null;
  var prevKeys = { poly: '', row: '', line: '', measure: '', place: '', tower: '', fault: '', hotspot: '' };
  var pendingTiles = {};

  window.GT_TILE_DATA = function (reqId, dataUrl) {
    var img = pendingTiles[reqId];
    if (img) {
      delete pendingTiles[reqId];
      if (dataUrl) {
        img.setAttribute('data-gt-fallback', '1');
        img.src = dataUrl;
      }
    }
  };

  function post(obj) {
    try {
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(obj));
    } catch (e) {}
  }

  function esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function makeCachedTileLayer(url, styleKey, opts) {
    var layer = L.tileLayer(url, opts);
    layer.on('tileerror', function (ev) {
      var img = ev && ev.tile;
      var coords = ev && ev.coords;
      if (!img || !coords || img.getAttribute('data-gt-fallback') === '1') return;
      var reqId = styleKey + '_' + coords.z + '_' + coords.x + '_' + coords.y;
      pendingTiles[reqId] = img;
      post({ type: 'tileReq', reqId: reqId, style: styleKey, z: coords.z, x: coords.x, y: coords.y });
    });
    return layer;
  }

  function setTiles(mapType, isDark) {
    var key = mapType + '_' + (isDark ? 'd' : 'l');
    if (key === currentStyleKey) return;
    currentStyleKey = key;

    document.body.className = (mapType === 'NORMAL' && !isDark) ? 'light-ui' : '';
    if (baseLayer) { map.removeLayer(baseLayer); baseLayer = null; }
    if (labelLayer) { map.removeLayer(labelLayer); labelLayer = null; }

    var opts = { maxZoom: 20, keepBuffer: 3, updateWhenIdle: false, updateWhenZooming: false };
    if (mapType === 'SATELLITE' || mapType === 'HYBRID') {
      baseLayer = makeCachedTileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        'SATELLITE',
        Object.assign({}, opts, { maxNativeZoom: 18, attribution: '© Esri Satellite' })
      ).addTo(map);
      if (mapType === 'HYBRID') {
        labelLayer = L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          Object.assign({}, opts, { maxNativeZoom: 17, opacity: 0.95 })
        ).addTo(map);
      }
    } else if (mapType === 'TERRAIN') {
      baseLayer = makeCachedTileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        'TERRAIN',
        Object.assign({}, opts, { maxNativeZoom: 17, attribution: '© Esri Topo' })
      ).addTo(map);
    } else {
      var url = isDark
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
        : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
      baseLayer = makeCachedTileLayer(
        url,
        'NORMAL',
        Object.assign({}, opts, { maxNativeZoom: isDark ? 16 : 17, attribution: '© Esri Streets' })
      ).addTo(map);
    }
  }

  function refreshSurveyLine() {
    if (!map) return;
    if (!surveyFrom) {
      if (surveyLine) { map.removeLayer(surveyLine); surveyLine = null; }
      return;
    }
    var c = map.getCenter();
    var pts = [[surveyFrom.latitude, surveyFrom.longitude], [c.lat, c.lng]];
    if (!surveyLine) {
      surveyLine = L.polyline(pts, {
        color: '#FDE047',
        weight: 4,
        dashArray: '8,6',
        opacity: 0.95,
        interactive: false
      }).addTo(map);
    } else {
      surveyLine.setLatLngs(pts);
    }
  }

  function emitCamera() {
    if (!map) return;
    var c = map.getCenter();
    var b = map.getBounds();
    post({
      type: 'camera',
      lat: c.lat,
      lng: c.lng,
      zoom: map.getZoom(),
      latDelta: Math.abs(b.getNorth() - b.getSouth()),
      lngDelta: Math.abs(b.getEast() - b.getWest())
    });
  }

  function ensureMap(lat, lng, zoom) {
    if (map) return;
    map = L.map('map', {
      center: [lat, lng],
      zoom: zoom,
      minZoom: 3,
      maxZoom: 19,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      preferCanvas: true,
      zoomControl: true,
      attributionControl: true,
      inertia: true,
      inertiaDeceleration: 2800
    });
    map.zoomControl.setPosition('bottomleft');

    polyGroup = L.layerGroup().addTo(map);
    lineGroup = L.layerGroup().addTo(map);
    measureGroup = L.layerGroup().addTo(map);
    placeGroup = L.layerGroup().addTo(map);
    markerGroup = L.layerGroup().addTo(map);
    faultGroup = L.layerGroup().addTo(map);

    map.on('move', refreshSurveyLine);
    map.on('moveend', function () {
      refreshSurveyLine();
      emitCamera();
      updateLabelVisibility();
    });
    map.on('zoomend', updateLabelVisibility);
    map.on('click', function (e) {
      post({ type: 'tap', lat: e.latlng.lat, lng: e.latlng.lng });
    });

    post({ type: 'ready' });
  }

  function updateLabelVisibility() {
    if (!map) return;
    var z = map.getZoom();
    var bounds = map.getBounds().pad(0.08);
    var shown = 0;
    for (var i = 0; i < towerMarkers.length; i++) {
      var item = towerMarkers[i];
      var el = item.el;
      if (!el) continue;
      var lbl = el.querySelector('.gt-lbl');
      if (!lbl) continue;
      if (item.always) {
        lbl.style.display = '';
        continue;
      }
      if (!state.showTowerLabels || z < 14) {
        lbl.style.display = 'none';
        continue;
      }
      if (shown < state.maxLabels && bounds.contains(item.latlng)) {
        lbl.style.display = '';
        shown++;
      } else {
        lbl.style.display = 'none';
      }
    }
  }

  window.GT_UPDATE = function (p) {
    if (typeof L === 'undefined') {
      window._gtPending = p;
      return;
    }
    ensureMap(p.initialCenter.latitude, p.initialCenter.longitude, p.initialZoom);
    setTiles(p.mapType, p.isDark);

    state.showTowerLabels = p.showTowerLabels !== false;
    state.maxLabels = p.liteMapMode ? 14 : 30;

    var ch = document.getElementById('crosshair');
    if (ch) ch.className = p.showCrosshair ? 'show' : '';

    surveyFrom = p.surveyPreviewFrom || null;
    refreshSurveyLine();

    // GPS pulsing blue dot
    if (p.userLocation) {
      var gl = [p.userLocation.latitude, p.userLocation.longitude];
      if (!gpsMarker) {
        gpsMarker = L.marker(gl, {
          interactive: false,
          zIndexOffset: 700,
          icon: L.divIcon({
            className: '',
            html: '<div class="gt-gps"></div>',
            iconSize: [16, 16],
            iconAnchor: [8, 8]
          })
        }).addTo(map);
      } else {
        gpsMarker.setLatLng(gl);
      }
    } else if (gpsMarker) {
      map.removeLayer(gpsMarker);
      gpsMarker = null;
    }

    // Polygons + RoW Safety Corridors (diff-checked)
    var polyKey = JSON.stringify([p.polygons || [], p.rowCorridors || []]);
    if (polyKey !== prevKeys.poly) {
      prevKeys.poly = polyKey;
      polyGroup.clearLayers();
      (p.rowCorridors || []).forEach(function (rc) {
        if (!rc.coords || rc.coords.length < 3) return;
        L.polygon(rc.coords, {
          color: rc.color || '#F59E0B',
          fillColor: rc.color || '#F59E0B',
          fillOpacity: 0.18,
          weight: 1.5,
          dashArray: '6,5',
          interactive: false
        }).addTo(polyGroup);
      });
      (p.polygons || []).forEach(function (pg) {
        if (!pg.coords || pg.coords.length < 3) return;
        L.polygon(pg.coords, {
          color: pg.strokeColor || '#DC2626',
          fillColor: pg.strokeColor || '#DC2626',
          fillOpacity: 0.22,
          weight: 2,
          interactive: false
        }).addTo(polyGroup);
      });
    }

    // Transmission Lines + Fault Span (diff-checked)
    var lineKey = JSON.stringify([p.showPolylines, p.polylines || [], p.faultSpan || null]);
    if (lineKey !== prevKeys.line) {
      prevKeys.line = lineKey;
      lineGroup.clearLayers();
      if (p.showPolylines) {
        (p.polylines || []).forEach(function (pl) {
          if (!pl.coords || pl.coords.length < 2) return;
          var w = Math.max(3, pl.width || 3.5);
          L.polyline(pl.coords, { color: 'rgba(2,6,23,0.86)', weight: w + 3.2, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(lineGroup);
          L.polyline(pl.coords, { color: pl.color || '#0A84FF', weight: w, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(lineGroup);
        });
      }
      if (p.faultSpan && p.faultSpan.length === 2) {
        L.polyline(p.faultSpan, { color: '#020617', weight: 10.5, lineCap: 'round', interactive: false }).addTo(lineGroup);
        L.polyline(p.faultSpan, { color: '#FACC15', weight: 7, lineCap: 'round', interactive: false }).addTo(lineGroup);
      }
    }

    // Measurement overlay (diff-checked)
    var measureKey = JSON.stringify(p.measure || []);
    if (measureKey !== prevKeys.measure) {
      prevKeys.measure = measureKey;
      measureGroup.clearLayers();
      if (p.measure && p.measure.length >= 3) {
        L.polygon(p.measure, { color: '#22D3EE', weight: 1.5, dashArray: '5,5', fillColor: '#22D3EE', fillOpacity: 0.18, interactive: false }).addTo(measureGroup);
      }
      if (p.measure && p.measure.length >= 2) {
        L.polyline(p.measure, { color: 'rgba(2,6,23,0.85)', weight: 6.5, lineCap: 'round', interactive: false }).addTo(measureGroup);
        L.polyline(p.measure, { color: '#FDE047', weight: 3.5, dashArray: '7,5', lineCap: 'round', interactive: false }).addTo(measureGroup);
      }
      (p.measure || []).forEach(function (pt, idx) {
        var isStart = idx === 0;
        var isEnd = idx === p.measure.length - 1 && p.measure.length > 1;
        var bg = isStart ? '#059669' : isEnd ? '#DC2626' : '#0E7490';
        var sz = isStart || isEnd ? 22 : 18;
        L.marker(pt, {
          interactive: false,
          zIndexOffset: 600,
          icon: L.divIcon({
            className: '',
            html: '<div class="gt-measure-pt" style="width:' + sz + 'px;height:' + sz + 'px;background:' + bg + '">' + (idx + 1) + '</div>',
            iconSize: [sz, sz],
            iconAnchor: [sz / 2, sz / 2]
          })
        }).addTo(measureGroup);
      });
    }

    // Saved places (diff-checked)
    var placeKey = JSON.stringify(p.places || []);
    if (placeKey !== prevKeys.place) {
      prevKeys.place = placeKey;
      placeGroup.clearLayers();
      (p.places || []).forEach(function (pl) {
        var m = L.marker([pl.lat, pl.lng], {
          zIndexOffset: 400,
          icon: L.divIcon({
            className: '',
            html: '<div class="gt-pin-wrap"><div class="gt-place-pin">★</div><div class="gt-place-lbl">' + esc(pl.name) + '</div></div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
          })
        }).addTo(placeGroup);
        m.on('click', function (ev) {
          L.DomEvent.stopPropagation(ev);
          post({ type: 'place', id: pl.id });
        });
      });
    }

    // Towers / Substations / Crossings / Angle points (diff-checked so 200+ DOM markers never rebuild unnecessarily!)
    var towerKey = JSON.stringify([state.showTowerLabels, p.towers || []]);
    if (towerKey !== prevKeys.tower) {
      prevKeys.tower = towerKey;
      markerGroup.clearLayers();
      towerMarkers = [];
      (p.towers || []).forEach(function (t) {
        var isSel = t.sel === 1;
        var isSub = t.cat === 'substation';
        var isCross = t.cat === 'crossing';
        var isAngle = t.cat === 'angle_point';
        var sz = isSel ? 19 : isSub ? 16 : isCross ? 15 : isAngle ? 13 : 12;
        var cls = isSub ? 'gt-sub' : isCross ? 'gt-cross' : isAngle && !isSel ? 'gt-angle' : 'gt-dot';
        var bg = isSel ? '#0A84FF' : isSub ? '#1C1C1E' : isCross ? '#D97706' : (t.color || '#0A84FF');
        var lblCls = 'gt-lbl' + (isSel ? ' gt-lbl-sel' : isSub ? ' gt-lbl-sub' : isCross ? ' gt-lbl-cross' : '');
        var showLbl = isSel || (state.showTowerLabels && (isSub || isCross));
        var html =
          '<div class="gt-pin-wrap" style="width:28px;height:28px">' +
          (isSel ? '<div class="gt-sel-ring"></div>' : '') +
          '<div class="' + cls + '" style="width:' + sz + 'px;height:' + sz + 'px;background:' + bg + '"></div>' +
          ((isSel || isSub || isCross || state.showTowerLabels)
            ? '<div class="' + lblCls + '" style="' + (showLbl ? '' : 'display:none') + '">' + esc(t.lbl) + '</div>'
            : '') +
          '</div>';

        var mk = L.marker([t.lat, t.lng], {
          zIndexOffset: isSel ? 800 : isSub ? 500 : isCross ? 450 : 100,
          icon: L.divIcon({ className: '', html: html, iconSize: [28, 28], iconAnchor: [14, 14] })
        }).addTo(markerGroup);
        mk.on('click', function (ev) {
          L.DomEvent.stopPropagation(ev);
          post({ type: 'marker', id: t.id });
        });
        towerMarkers.push({ latlng: [t.lat, t.lng], always: isSel || (state.showTowerLabels && (isSub || isCross)), el: mk.getElement() });
      });
    }

    // TWFL Fault Beacon & Repeat-Fault Hotspots (diff-checked)
    var faultKey = JSON.stringify([p.faultPin || null, p.hotspots || []]);
    if (faultKey !== prevKeys.fault) {
      prevKeys.fault = faultKey;
      faultGroup.clearLayers();
      (p.hotspots || []).forEach(function (hs) {
        L.marker([hs.lat, hs.lng], {
          interactive: false,
          zIndexOffset: 750,
          icon: L.divIcon({
            className: '',
            html: '<div class="gt-pin-wrap"><div class="gt-fault-pin" style="background:#EA580C;width:22px;height:22px;font-size:10px">' + hs.cnt + '</div><div class="gt-lbl" style="background:#9A3412;border-color:#FDBA74;color:#FFF">🔥 ' + esc(hs.lbl) + '</div></div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
          })
        }).addTo(faultGroup);
      });
      if (p.faultPin) {
        L.marker([p.faultPin.lat, p.faultPin.lng], {
          interactive: false,
          zIndexOffset: 900,
          icon: L.divIcon({
            className: '',
            html: '<div class="gt-pin-wrap"><div class="gt-fault-pin">⚡</div><div class="gt-lbl gt-lbl-sel" style="background:#991B1B;border-color:#FCA5A5">' + esc(p.faultPin.lbl) + '</div></div>',
            iconSize: [28, 28],
            iconAnchor: [14, 14]
          })
        }).addTo(faultGroup);
      }
    }

    updateLabelVisibility();
  };

  window.GT_FLY = function (lat, lng, zoom, durationSec) {
    if (!map) return;
    map.flyTo([lat, lng], zoom, { animate: durationSec > 0, duration: durationSec || 0.45 });
  };
  window.addEventListener('load', function () {
    if (window._gtPending && typeof L !== 'undefined') {
      var pending = window._gtPending;
      window._gtPending = null;
      window.GT_UPDATE(pending);
    }
  });
})();
</script>
</body>
</html>`;

const AnyWebView = WebView as unknown as React.ComponentType<any>;

export const LeafletMap = React.memo(function LeafletMap({
  mapRef,
  initialCenter,
  initialZoom,
  mapType,
  locationGranted = false,
  userLocation = null,
  polylines,
  polygons,
  rowCorridors = [],
  hotspots = [],
  patrolHeatmap = false,
  towers,
  selectedTower,
  faultEstimate,
  measurePoints,
  savedPlaces,
  showCrosshair,
  showPolylines,
  showTowerLabels = true,
  liteMapMode = true,
  surveyPreviewFrom = null,
  onCameraMove,
  onMarkerPress,
  onMapPress,
  onPlacePress,
  onMapLoaded,
}: LeafletMapProps) {
  const { colors } = useTheme();
  const webRef = useRef<any>(null);
  const [ready, setReady] = useState(false);

  const onCameraMoveRef = useRef(onCameraMove);
  const onMarkerPressRef = useRef(onMarkerPress);
  const onMapPressRef = useRef(onMapPress);
  const onPlacePressRef = useRef(onPlacePress);
  const savedPlacesRef = useRef(savedPlaces);
  onCameraMoveRef.current = onCameraMove;
  onMarkerPressRef.current = onMarkerPress;
  onMapPressRef.current = onMapPress;
  onPlacePressRef.current = onPlacePress;
  savedPlacesRef.current = savedPlaces;

  useImperativeHandle(mapRef, () => ({
    setCameraPosition: async (config) => {
      const lat = config?.coordinates?.latitude ?? initialCenter.latitude;
      const lng = config?.coordinates?.longitude ?? initialCenter.longitude;
      const zoom = Math.max(3, Math.min(19, config?.zoom ?? initialZoom));
      const sec = config?.duration !== undefined ? Math.max(0, config.duration / 1000) : 0.45;
      webRef.current?.injectJavaScript(`window.GT_FLY && window.GT_FLY(${lat}, ${lng}, ${zoom}, ${sec}); true;`);
    },
  }));

  const payload = useMemo(() => {
    const nowMs = Date.now();
    const getHeatColor = (t: Tower): string => {
      if (t.latestPatrolStatus && t.latestPatrolStatus !== 'OK') return '#FF2D55'; // Open issue
      if (!t.latestPatrolAt) return '#FF3B30'; // Never patrolled
      const ageDays = (nowMs - t.latestPatrolAt) / 86400_000;
      if (ageDays <= 30) return '#34C759'; // Fresh <30d
      if (ageDays <= 90) return '#FF9500'; // Due 30-90d
      return '#FF3B30'; // Overdue >90d
    };

    const tList = towers.slice(0, liteMapMode ? 220 : 450).map((t) => {
      const isSub = t.category === 'substation';
      const isCross = t.category === 'crossing';
      const shortType = t.towerType ? ` (${t.towerType.split(' ')[0]})` : '';
      return {
        id: t.id,
        lat: t.latitude,
        lng: t.longitude,
        cat: t.category || 'tower',
        color: patrolHeatmap && !isSub ? getHeatColor(t) : t.lineColor || '#0284C7',
        sel: selectedTower?.id === t.id ? 1 : 0,
        lbl: isSub
          ? t.name
          : isCross
            ? `⚠ ${t.crossings || t.name}`
            : `Loc ${t.locNo || t.name}${shortType}`,
      };
    });

    if (selectedTower && !tList.some((x) => x.id === selectedTower.id)) {
      tList.push({
        id: selectedTower.id,
        lat: selectedTower.latitude,
        lng: selectedTower.longitude,
        cat: selectedTower.category || 'tower',
        color: selectedTower.lineColor || '#0284C7',
        sel: 1,
        lbl: `Loc ${selectedTower.locNo || selectedTower.name}`,
      });
    }

    return {
      initialCenter,
      initialZoom: Math.max(3, Math.min(19, initialZoom)),
      mapType,
      isDark: colors.isDark,
      showCrosshair,
      showPolylines,
      showTowerLabels,
      liteMapMode,
      surveyPreviewFrom,
      userLocation: locationGranted && userLocation ? userLocation : null,
      polygons: polygons.map((pg) => ({
        strokeColor: pg.strokeColor,
        coords: pg.coordinates.map((c) => [c.latitude, c.longitude]),
      })),
      rowCorridors: rowCorridors.map((rc) => ({
        color: rc.color,
        coords: rc.coordinates.map((c) => [c.latitude, c.longitude]),
      })),
      hotspots: hotspots
        .filter((h) => h.latitude !== null && h.longitude !== null)
        .map((h) => ({
          lat: h.latitude as number,
          lng: h.longitude as number,
          cnt: h.count,
          lbl: `${h.fromTowerLoc}–${h.toTowerLoc}`,
        })),
      polylines: polylines.map((pl) => ({
        color: pl.color,
        width: pl.width,
        coords: pl.coordinates.map((c) => [c.latitude, c.longitude]),
      })),
      faultSpan: faultEstimate
        ? [
            [faultEstimate.fromTower.latitude, faultEstimate.fromTower.longitude],
            [faultEstimate.toTower.latitude, faultEstimate.toTower.longitude],
          ]
        : null,
      faultPin: faultEstimate
        ? {
            lat: faultEstimate.interpolatedCoord.latitude,
            lng: faultEstimate.interpolatedCoord.longitude,
            lbl: `FAULT ${faultEstimate.inputDistanceKm.toFixed(2)} km`,
          }
        : null,
      measure: measurePoints.map((c) => [c.latitude, c.longitude]),
      places: savedPlaces.map((p) => ({
        id: p.id,
        name: p.name,
        lat: p.latitude,
        lng: p.longitude,
      })),
      towers: tList,
    };
  }, [
    initialCenter,
    initialZoom,
    mapType,
    colors.isDark,
    showCrosshair,
    showPolylines,
    showTowerLabels,
    liteMapMode,
    surveyPreviewFrom,
    locationGranted,
    userLocation,
    polygons,
    rowCorridors,
    hotspots,
    patrolHeatmap,
    polylines,
    faultEstimate,
    measurePoints,
    savedPlaces,
    towers,
    selectedTower,
  ]);

  const payloadRef = useRef(payload);
  const lastJsonRef = useRef('');
  payloadRef.current = payload;

  useEffect(() => {
    if (!ready) return;
    const json = JSON.stringify(payload);
    if (json === lastJsonRef.current) return;
    lastJsonRef.current = json;
    webRef.current?.injectJavaScript(`window.GT_UPDATE && window.GT_UPDATE(${json}); true;`);
  }, [ready, payload]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'ready') {
        setReady(true);
        onMapLoaded?.();
        const json = JSON.stringify(payloadRef.current);
        webRef.current?.injectJavaScript(`window.GT_UPDATE && window.GT_UPDATE(${json}); true;`);
      } else if (msg.type === 'camera') {
        onCameraMoveRef.current({
          coordinates: { latitude: msg.lat, longitude: msg.lng },
          zoom: msg.zoom,
          tilt: 0,
          bearing: 0,
          latitudeDelta: msg.latDelta,
          longitudeDelta: msg.lngDelta,
        });
      } else if (msg.type === 'marker') {
        onMarkerPressRef.current(String(msg.id));
      } else if (msg.type === 'place') {
        const hit = savedPlacesRef.current.find((p) => p.id === msg.id);
        if (hit && onPlacePressRef.current) onPlacePressRef.current(hit);
      } else if (msg.type === 'tap' && onMapPressRef.current) {
        onMapPressRef.current({ latitude: msg.lat, longitude: msg.lng });
      } else if (msg.type === 'tileReq') {
        const reqStyle = (msg.style === 'NORMAL' || msg.style === 'TERRAIN' ? msg.style : 'SATELLITE') as MapLayerType;
        readCachedTileDataUrl(reqStyle, Number(msg.z), Number(msg.x), Number(msg.y))
          .then((dataUrl) => {
            if (!dataUrl) return;
            webRef.current?.injectJavaScript(
              `window.GT_TILE_DATA && window.GT_TILE_DATA(${JSON.stringify(String(msg.reqId))}, ${JSON.stringify(dataUrl)}); true;`
            );
          })
          .catch(() => {});
      }
    } catch {
      // Ignore malformed messages
    }
  };

  const bgColor = mapType === 'NORMAL' && !colors.isDark ? '#E2E8F0' : '#0B1220';

  return (
    <View style={[styles.wrap, { backgroundColor: bgColor }]}>
      <AnyWebView
        ref={webRef}
        source={{ html: LEAFLET_HTML, baseUrl: 'https://unpkg.com/' }}
        style={[styles.web, { backgroundColor: bgColor }]}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        mixedContentMode="always"
        overScrollMode="never"
        bounces={false}
        scrollEnabled={false}
        setBuiltInZoomControls={false}
        setDisplayZoomControls={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        cacheEnabled
        onLoadEnd={() => {
          setReady(true);
          const json = JSON.stringify(payloadRef.current);
          webRef.current?.injectJavaScript(`window.GT_UPDATE && window.GT_UPDATE(${json}); true;`);
        }}
        onMessage={handleMessage}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  web: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
});
