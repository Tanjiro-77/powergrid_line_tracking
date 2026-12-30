import { MapLayerType } from '@/src/types/grid';

/**
 * 100% FREE, zero-API-key MapLibre raster style specifications.
 * No Google Cloud billing or API keys are required from you or your users.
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
            maxzoom: 19,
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
            maxzoom: 19,
            attribution: '© Esri, Maxar, Earthstar Geographics',
          },
          esriLabels: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 19,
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
        name: 'OpenTopoMap Terrain',
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          topo: {
            type: 'raster',
            tiles: ['https://tile.opentopomap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            maxzoom: 17,
            attribution: '© OpenTopoMap (CC-BY-SA) · © OpenStreetMap contributors',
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
        name: isDark ? 'Carto Dark Matter' : 'Carto Voyager Streets',
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          streets: {
            type: 'raster',
            tiles: isDark
              ? [
                  'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
                  'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
                  'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
                ]
              : [
                  'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
                  'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
                  'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
                ],
            tileSize: 256,
            maxzoom: 19,
            attribution: '© CARTO · © OpenStreetMap contributors',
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
