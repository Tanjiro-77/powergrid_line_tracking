import { MapLayerType } from '@/src/types/grid';

/**
 * 100% FREE, zero-API-key MapLibre raster style specifications.
 * All maxzoom caps verified against live rural UP / Meerut / Mataur tile responses:
 * - Esri World_Imagery: real pixels through Z18 (Z19+ is blank placeholder)
 * - Esri Boundaries_and_Places: real labels through Z17
 * - Esri World_Topo_Map: real topo contours through Z17
 * - Esri World_Street_Map: real streets through Z17
 * - Esri World_Dark_Gray_Base: real dark base through Z16
 */
export function getFreeMapStyle(mapType: MapLayerType, isDark: boolean): any {
  switch (mapType) {
    case 'SATELLITE':
      return {
        version: 8,
        name: 'Esri Satellite',
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          esriImagery: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 18,
            attribution: '© Esri, Maxar, Earthstar Geographics',
          },
        },
        layers: [
          {
            id: 'esri-imagery-layer',
            type: 'raster',
            source: 'esriImagery',
            paint: { 'raster-fade-duration': 0 },
          },
        ],
      };

    case 'HYBRID':
      return {
        version: 8,
        name: 'Esri Satellite Hybrid',
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          esriImagery: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 18,
            attribution: '© Esri, Maxar, Earthstar Geographics',
          },
          esriLabels: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 17,
          },
        },
        layers: [
          {
            id: 'esri-imagery-layer',
            type: 'raster',
            source: 'esriImagery',
            paint: { 'raster-fade-duration': 0 },
          },
          {
            id: 'esri-labels-layer',
            type: 'raster',
            source: 'esriLabels',
            paint: { 'raster-opacity': 0.95, 'raster-fade-duration': 0 },
          },
        ],
      };

    case 'TERRAIN':
      return {
        version: 8,
        name: 'Esri World Topo',
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          topo: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 17,
            attribution: '© Esri, USGS, OpenStreetMap contributors',
          },
        },
        layers: [
          {
            id: 'topo-layer',
            type: 'raster',
            source: 'topo',
            paint: { 'raster-fade-duration': 0 },
          },
        ],
      };

    case 'NORMAL':
    default:
      return {
        version: 8,
        name: isDark ? 'Esri Dark Gray Canvas' : 'Esri World Street Map',
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          streets: {
            type: 'raster',
            tiles: isDark
              ? [
                  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
                ]
              : [
                  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
                ],
            tileSize: 256,
            maxzoom: isDark ? 16 : 17,
            attribution: '© Esri, HERE, Garmin, OpenStreetMap contributors',
          },
        },
        layers: [
          {
            id: 'streets-layer',
            type: 'raster',
            source: 'streets',
            paint: { 'raster-fade-duration': 0 },
          },
        ],
      };
  }
}
