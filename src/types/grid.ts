export type VoltageClass = 'HVDC' | '765kV' | '400kV' | '220kV' | '132kV' | 'OTHER';

export type CircuitType = 'S/C' | 'D/C' | 'M/C' | 'HVDC' | 'LILO' | 'UNKNOWN';

export type FeatureCategory = 'tower' | 'substation' | 'crossing' | 'angle_point';

export type PatrolStatus =
  | 'OK'
  | 'Tripping/Flashover'
  | 'RoW/Tree'
  | 'Foundation'
  | 'Insulator/Hardware'
  | 'Crossing Check';

export type MapLayerType = 'HYBRID' | 'SATELLITE' | 'TERRAIN' | 'NORMAL';

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export interface MetadataEntry {
  key: string;
  value: string;
}

export interface TransmissionLine {
  id: string;
  name: string;
  fileName: string;
  voltageClass: VoltageClass;
  voltageLabel: string;
  circuitType: CircuitType;
  color: string;
  sourceColor?: string | null;
  visible: boolean;
  isSample: boolean;
  endAName: string;
  endBName: string;
  totalLengthKm: number;
  towerCount: number;
  polylineCount: number;
  polygonCount: number;
  usedFallbackPolyline: boolean;
  importedAt: number;
  updatedAt: number;
  bounds?: BoundingBox | null;
}

export interface Tower {
  id: string;
  lineId: string;
  lineName?: string;
  lineColor?: string;
  voltageClass?: VoltageClass;
  voltageLabel?: string;
  circuitType?: CircuitType;
  seqIndex: number;
  name: string;
  locNo: string;
  locNormalized: string;
  folder: string;
  category: FeatureCategory;
  latitude: number;
  longitude: number;
  elevationM: number | null;
  towerType: string;
  extension: string;
  spanPrevM: number | null;
  spanNextM: number | null;
  cumulativeKm: number;
  deviationAngle: string;
  foundationType: string;
  crossings: string;
  substationEnd: string;
  descriptionClean: string;
  attributes: MetadataEntry[];
  latestPatrolStatus?: PatrolStatus | null;
  latestPatrolAt?: number | null;
}

export interface LinePolyline {
  id: string;
  lineId: string;
  name: string;
  folder: string;
  color: string;
  width: number;
  isFallback: boolean;
  coordinates: LatLng[];
  lengthKm: number;
}

export interface LinePolygon {
  id: string;
  lineId: string;
  name: string;
  folder: string;
  strokeColor: string;
  fillColor: string;
  coordinates: LatLng[];
}

export interface PatrolLog {
  id: string;
  towerId: string;
  lineId: string;
  lineName: string;
  towerLocNo: string;
  voltageLabel: string;
  latitude: number;
  longitude: number;
  cumulativeKm: number;
  status: PatrolStatus;
  remark: string;
  createdAt: number;
}

export interface ParsedLineData {
  name: string;
  fileName: string;
  voltageClass: VoltageClass;
  voltageLabel: string;
  circuitType: CircuitType;
  detectedColor: string | null;
  suggestedColor: string;
  endAName: string;
  endBName: string;
  towers: Omit<Tower, 'lineId'>[];
  polylines: Omit<LinePolyline, 'lineId'>[];
  polygons: Omit<LinePolygon, 'lineId'>[];
  totalLengthKm: number;
  usedFallbackPolyline: boolean;
  hasNativePolyline: boolean;
  skippedPlacemarks: number;
  warnings: string[];
  bounds: BoundingBox | null;
}

export interface ImportFileResult {
  fileName: string;
  status: 'added' | 'replaced' | 'error';
  lineId?: string;
  lineName?: string;
  voltageLabel?: string;
  circuitType?: CircuitType;
  color?: string;
  towers: number;
  polylines: number;
  polygons: number;
  skippedPlacemarks: number;
  usedFallbackPolyline: boolean;
  hasNativePolyline: boolean;
  warnings: string[];
  error?: string;
}

export interface ImportReport {
  timestamp: number;
  results: ImportFileResult[];
  totalAdded: number;
  totalErrors: number;
  totalTowers: number;
  totalPolylines: number;
  totalPolygons: number;
  totalSkipped: number;
}

export interface FaultEstimate {
  lineId: string;
  lineName: string;
  referenceEnd: 'A' | 'B';
  inputDistanceKm: number;
  totalLengthKm: number;
  fromTower: Tower;
  toTower: Tower;
  fromKm: number;
  toKm: number;
  interpolatedCoord: LatLng;
  distanceFromFromTowerM: number;
  distanceFromToTowerM: number;
  spanLengthM: number;
  clamped: boolean;
}

export interface LayerVisibilityOptions {
  towers: boolean;
  polylines: boolean;
  substations: boolean;
  crossings: boolean;
  patrolHeatmap?: boolean;
  rowCorridor?: boolean;
}

export type FaultType =
  | 'L-G'
  | 'L-L'
  | 'L-L-G'
  | '3-Phase'
  | 'Transient'
  | 'Auto-Reclose';

export type WeatherTag = 'Clear' | 'Rain' | 'Fog' | 'Storm/Lightning' | 'High Wind';

export interface FaultEvent {
  id: string;
  lineId: string;
  lineName: string;
  endAKm: number | null;
  endBKm: number | null;
  totalLengthKm: number;
  mismatchKm: number | null;
  faultType: FaultType;
  weather: WeatherTag;
  restorationMin: number | null;
  fromTowerLoc: string;
  toTowerLoc: string;
  latitude: number | null;
  longitude: number | null;
  remark: string;
  occurredAt: number;
}

export interface FaultHotspot {
  lineId: string;
  lineName: string;
  fromTowerLoc: string;
  toTowerLoc: string;
  count: number;
  lastOccurredAt: number;
  latitude: number | null;
  longitude: number | null;
}

export interface TowerPhoto {
  id: string;
  towerId: string;
  patrolLogId: string | null;
  lineId: string;
  locNo: string;
  voltageLabel: string;
  fileUri: string;
  latitude: number | null;
  longitude: number | null;
  caption: string;
  createdAt: number;
}

export interface LinePatrolCoverage {
  lineId: string;
  totalTowers: number;
  patrolledEver: number;
  recent30d: number;
  aged30to90d: number;
  staleOver90d: number;
  openIssues: number;
  pct: number;
}

export interface MapJumpTarget {
  id: string;
  type: 'tower' | 'line' | 'coord' | 'fault';
  towerId?: string;
  lineId?: string;
  latitude?: number;
  longitude?: number;
  zoom?: number;
  tilt?: number;
  fault?: FaultEstimate;
  timestamp: number;
}

export type PlaceCategory =
  | 'Approach Road'
  | 'Fault Spot'
  | 'Substation Gate'
  | 'Material Yard'
  | 'Crossing'
  | 'Custom';

export interface SavedPlace {
  id: string;
  name: string;
  category: PlaceCategory;
  note: string;
  latitude: number;
  longitude: number;
  elevationM: number | null;
  createdAt: number;
}
