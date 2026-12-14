export type ViewMode = 'historical' | 'present' | 'prediction2030';

export type BaseMapId = 'satellite' | 'terrain' | 'street';

export type AdminLevel = 'district' | 'taluk';

export type ObservationType =
  | 'satellite-observation'
  | 'model-prediction'
  | 'static-baseline';

export type ComparePresetId = '2016-vs-2025' | '2020-vs-2025' | '2025-vs-2030';

export type LayerCategoryId =
  | 'lulc'
  | 'soil'
  | 'forest'
  | 'vegetation'
  | 'environment'
  | 'prediction';

export type LayerRenderType = 'categorical' | 'continuous' | 'binary';

export type RasterProtocol = 'xyz' | 'wms' | 'unavailable';

export interface LayerLegendStop {
  label: string;
  color: string;
  code?: number | string;
}

export interface GisLayerDefinition {
  id: string;
  name: string;
  category: LayerCategoryId;
  renderType: LayerRenderType;
  swatchColor: string;
  palette: string[];
  unit?: string;
  rangeLabel?: string;
  datasetSource: string;
  notebookPart: string;
  description: string;
  legendStops?: LayerLegendStop[];
  /** Optional default XYZ tile template URL when connected to GEE / GeoServer / COG tiler */
  tileUrlTemplate?: string;
  /** Optional view mode affinity for highlighting relevant layers */
  recommendedModes?: ViewMode[];
}

export interface LayerCategoryMeta {
  id: LayerCategoryId;
  title: string;
  subtitle: string;
}

export interface BaseMapDefinition {
  id: BaseMapId;
  name: string;
  shortLabel: string;
  tileUrl: string;
  attribution: string;
  maxZoom: number;
  overlayLabelsUrl?: string;
}

export interface AdminUnit {
  id: string;
  name: string;
  level: AdminLevel;
  parentDistrict?: string;
  division: string;
  areaKm2?: number;
  center: [number, number]; // [lat, lon]
  bounds: [[number, number], [number, number]]; // [[south, west], [north, east]]
  /** Real GeoJSON geometry loaded from /api/boundaries/* (or fallback polygon ring) */
  geometry?: GeoJSON.Geometry;
  polygon: [number, number][];
}

export interface ActiveLayerConfig {
  layerId: string;
  visible: boolean;
  opacity: number; // 0.1 .. 1.0
}

export interface ResolvedRasterLayer {
  layerId: string;
  available: boolean;
  protocol: RasterProtocol;
  tileUrl?: string;
  wmsParams?: {
    layers: string;
    format?: string;
    transparent?: boolean;
    version?: string;
    styles?: string;
  };
  maxNativeZoom?: number;
  attribution?: string;
  source?: string;
  reason?: string;
  providerMode?: 'fastapi-gee' | 'public-scientific' | 'custom' | 'unavailable';
  acquisitionDate?: string;
  observationType?: ObservationType;
  isPartialYear?: boolean;
}

/**
 * Real geographical statistics from FastAPI+GEE, live ISRIC/SRTM/ERA5 services,
 * or user-uploaded notebook CSV exports. Undefined fields are never fabricated.
 */
export interface ImportedAdminMetrics {
  unitName: string;
  areaKm2?: number;
  forestPct?: number;
  agriculturePct?: number;
  urbanPct?: number;
  waterPct?: number;
  grasslandPct?: number;
  shrublandPct?: number;
  barrenPct?: number;
  wetlandsPct?: number;
  ndvi?: number;
  evi?: number;
  savi?: number;
  soilPh?: number;
  soilOrganicCarbon?: number;
  soilNitrogen?: number;
  soilCec?: number;
  soilClay?: number;
  soilSand?: number;
  soilPhosphorus?: number;
  soilPotassium?: number;
  soilFertilityIndex?: number;
  soilFertilityClass?: 'Low' | 'Medium' | 'High';
  rainfallMm?: number;
  meanTempC?: number;
  elevationM?: number;
  slopeDeg?: number;
  forestLossPct?: number;
  landStressScore?: number;
  landStressClass?: string;
  acquisitionDate?: string;
  isPartialYear?: boolean;
  sourceFile?: string;
  dataSources?: string[];
  unavailableNotes?: string[];
}

export interface AnnualClimateRecord {
  year: number;
  rainfallMm: number;
  meanTempC: number;
  daysObserved: number;
  latestDate: string;
  isPartialYear: boolean;
}

export interface ClimateSeriesResponse {
  unitId: string;
  unitName: string;
  level: 'state' | AdminLevel;
  source: string;
  latestDate: string;
  records: AnnualClimateRecord[];
}

export interface HistoricalLulcYearRow {
  year: number;
  waterKm2: number;
  treesKm2: number;
  grassKm2: number;
  floodedVegKm2: number;
  cropsKm2: number;
  shrubKm2: number;
  builtUpKm2: number;
  bareKm2: number;
  snowIceKm2: number;
  totalKm2: number;
  isPartialYear?: boolean;
  sourceFile?: string;
}

export interface Prediction2030ClassRow {
  className: string;
  color: string;
  actual2026Km2: number;
  trend2030Km2?: number;
  markov2030Km2?: number;
  rfMap2030Km2?: number;
  sourceFile?: string;
}

export interface District2030ComparisonRow {
  unitKey: string;
  name: string;
  trees2026Pct: number;
  crops2026Pct: number;
  built2026Pct: number;
  trees2030Pct: number;
  crops2030Pct: number;
  built2030Pct: number;
  sourceFile?: string;
}

export interface HistoricalChangeMetric {
  id: string;
  label: string;
  color: string;
  startYear: number;
  endYear: number;
  startKm2: number;
  endKm2: number;
  deltaKm2: number;
  startPct: number;
  endPct: number;
  deltaPctPoints: number;
  relativeChangePct: number;
}

export interface ValidationClassMetric {
  className: string;
  producerAccuracyPct: number;
  userAccuracyPct: number;
  referencePoints: number;
}

export interface ValidationReport {
  available: boolean;
  source: string;
  methodSummary: string;
  overallAccuracyPct?: number;
  kappa?: number;
  totalReferencePoints?: number;
  holdout2026AccuracyPct?: number;
  persistenceBaselinePct?: number;
  holdoutGainPct?: number;
  perClass?: ValidationClassMetric[];
  confusionMatrix?: {
    classNames: string[];
    matrix: number[][];
  };
  unavailableReason?: string;
}

export interface NotebookWorkspaceData {
  historyLulc: HistoricalLulcYearRow[];
  prediction2030: Prediction2030ClassRow[];
  district2030: District2030ComparisonRow[];
  validationReport: ValidationReport | null;
  loadedFiles: string[];
}

export interface CustomTileEndpoint {
  layerId: string;
  tileUrl: string;
  attribution?: string;
}

export interface MapCoordinate {
  lat: number;
  lng: number;
}

export interface SearchResultItem {
  id: string;
  name: string;
  level: AdminLevel | 'coordinate';
  subtitle: string;
  center: [number, number];
  bounds?: [[number, number], [number, number]];
  unit?: AdminUnit;
}
