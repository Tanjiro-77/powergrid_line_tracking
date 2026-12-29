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
          esriRoads: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 19,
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
          { id: 'esri-imagery-layer', type: 'raster', source: 'esriImagery' },
          {
            id: 'esri-roads-layer',
            type: 'raster',
            source: 'esriRoads',
            paint: { 'raster-opacity': 0.85 },
          },
          {
            id: 'esri-labels-layer',
            type: 'raster',
            source: 'esriLabels',
            paint: { 'raster-opacity': 0.95 },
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
          },
        ],
      };

    case 'NORMAL':
    default:
      return {
        version: 8,
        name: isDark ? 'Carto Dark Matter' : 'OpenStreetMap',
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          streets: {
            type: 'raster',
            tiles: isDark
              ? ['https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png']
              : ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            maxzoom: 19,
            attribution: isDark
              ? '© CARTO · © OpenStreetMap contributors'
              : '© OpenStreetMap contributors',
          },
        },
        layers: [
          {
            id: 'streets-layer',
            type: 'raster',
            source: 'streets',
          },
        ],
      };
  }
}
