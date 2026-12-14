import {
  ActiveLayerConfig,
  AdminLevel,
  AdminUnit,
  AnnualClimateRecord,
  District2030ComparisonRow,
  HistoricalChangeMetric,
  HistoricalLulcYearRow,
  ImportedAdminMetrics,
  Prediction2030ClassRow,
  ResolvedRasterLayer,
  SearchResultItem,
  ValidationClassMetric,
  ValidationReport,
  ViewMode,
} from '../types/gis';

export type Point2D = [number, number]; // [lon, lat]

export const DYNAMIC_WORLD_CLASSES: { name: string; color: string }[] = [
  { name: 'Water', color: '#419bdf' },
  { name: 'Trees', color: '#397d49' },
  { name: 'Grass', color: '#88b053' },
  { name: 'Flooded vegetation', color: '#7a87c6' },
  { name: 'Crops', color: '#e49635' },
  { name: 'Shrub and scrub', color: '#dfc35a' },
  { name: 'Built-up', color: '#c4281b' },
  { name: 'Bare', color: '#a59b8f' },
  { name: 'Snow and ice', color: '#b39fe1' },
];

export const ESA_WORLDCOVER_CLASSES: { name: string; color: string; code: number }[] = [
  { name: 'Tree cover', color: '#006400', code: 10 },
  { name: 'Shrubland', color: '#ffbb22', code: 20 },
  { name: 'Grassland', color: '#ffff4c', code: 30 },
  { name: 'Cropland', color: '#f096ff', code: 40 },
  { name: 'Built-up', color: '#fa0000', code: 50 },
  { name: 'Bare / sparse', color: '#b4b4b4', code: 60 },
  { name: 'Water', color: '#0064c8', code: 80 },
  { name: 'Wetland', color: '#0096a0', code: 90 },
  { name: 'Mangroves', color: '#00cf75', code: 95 },
];

/**
 * Clips a polygon against a half-plane defined by:
 *   nx * x + ny * y <= d
 * using Sutherland-Hodgman clipping.
 */
export function clipPolygonHalfPlane(
  polygon: Point2D[],
  nx: number,
  ny: number,
  d: number,
): Point2D[] {
  if (polygon.length === 0) return [];
  const out: Point2D[] = [];
  const EPS = 1e-10;

  for (let i = 0; i < polygon.length; i++) {
    const curr = polygon[i];
    const prev = polygon[(i + polygon.length - 1) % polygon.length];
    const currVal = nx * curr[0] + ny * curr[1] - d;
    const prevVal = nx * prev[0] + ny * prev[1] - d;
    const currInside = currVal <= EPS;
    const prevInside = prevVal <= EPS;

    if (currInside !== prevInside) {
      const denom = prevVal - currVal;
      if (Math.abs(denom) > EPS) {
        const t = prevVal / denom;
        out.push([prev[0] + t * (curr[0] - prev[0]), prev[1] + t * (curr[1] - prev[1])]);
      }
    }
    if (currInside) {
      out.push(curr);
    }
  }
  return out;
}

/**
 * Computes Voronoi cells clipped strictly inside a bounding outer polygon.
 */
export function buildClippedVoronoiPolygons(
  outerPolygon: Point2D[],
  sites: { id: string; lon: number; lat: number }[],
): Record<string, Point2D[]> {
  const result: Record<string, Point2D[]> = {};

  for (const site of sites) {
    let cell: Point2D[] = outerPolygon.map((pt) => [pt[0], pt[1]]);
    for (const other of sites) {
      if (other.id === site.id) continue;
      const nx = other.lon - site.lon;
      const ny = other.lat - site.lat;
      const mx = (site.lon + other.lon) * 0.5;
      const my = (site.lat + other.lat) * 0.5;
      const d = nx * mx + ny * my;
      cell = clipPolygonHalfPlane(cell, nx, ny, d);
      if (cell.length < 3) break;
    }
    result[site.id] = cell;
  }

  return result;
}

/**
 * Computes Leaflet LatLngBounds [[south, west], [north, east]] from a [lon, lat] polygon ring.
 */
export function computePolygonBounds(
  polygon: Point2D[],
  fallbackCenter: [number, number],
): [[number, number], [number, number]] {
  if (polygon.length === 0) {
    return [
      [fallbackCenter[0] - 0.35, fallbackCenter[1] - 0.35],
      [fallbackCenter[0] + 0.35, fallbackCenter[1] + 0.35],
    ];
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const [lon, lat] of polygon) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }
  return [
    [minLat, minLon],
    [maxLat, maxLon],
  ];
}

/**
 * Formats decimal degrees with N/S and E/W hemisphere notation.
 */
export function formatCoordinate(lat: number, lng: number, precision = 4): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(precision)}° ${latDir}, ${Math.abs(lng).toFixed(precision)}° ${lngDir}`;
}

/**
 * Parses a coordinate query like "12.9716, 77.5946" or "15.36 75.12".
 */
export function parseCoordinateQuery(query: string): [number, number] | null {
  const cleaned = query.trim();
  const match = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number.parseFloat(match[1]);
  const lng = Number.parseFloat(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return [lat, lng];
}

/**
 * Filters Karnataka districts and taluks (plus direct lat, lon coordinates) for top bar search.
 */
export function searchLocations(
  query: string,
  districts: AdminUnit[],
  taluks: AdminUnit[],
  limit = 10,
): SearchResultItem[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return districts.slice(0, Math.min(6, limit)).map((d) => ({
      id: d.id,
      name: d.name,
      level: 'district',
      subtitle: d.areaKm2
        ? `District · ${d.areaKm2.toLocaleString()} km²`
        : `District · ${d.division} Division`,
      center: d.center,
      bounds: d.bounds,
      unit: d,
    }));
  }

  const results: SearchResultItem[] = [];
  const parsedCoords = parseCoordinateQuery(trimmed);
  if (parsedCoords) {
    results.push({
      id: `coord-${parsedCoords[0]}-${parsedCoords[1]}`,
      name: formatCoordinate(parsedCoords[0], parsedCoords[1], 4),
      level: 'coordinate',
      subtitle: 'Go to geographic coordinates',
      center: parsedCoords,
    });
  }

  const q = trimmed.toLowerCase();
  const scored: { item: SearchResultItem; score: number }[] = [];

  for (const unit of [...districts, ...taluks]) {
    const nameLower = unit.name.toLowerCase();
    const parentLower = (unit.parentDistrict ?? '').toLowerCase();
    const divLower = unit.division.toLowerCase();

    let score = 0;
    if (nameLower === q) score = 100;
    else if (nameLower.startsWith(q)) score = 80;
    else if (nameLower.includes(q)) score = 60;
    else if (parentLower.includes(q)) score = 40;
    else if (divLower.includes(q)) score = 20;

    if (score > 0) {
      if (unit.level === 'district') score += 5;
      scored.push({
        score,
        item: {
          id: unit.id,
          name: unit.name,
          level: unit.level,
          subtitle:
            unit.level === 'district'
              ? unit.areaKm2
                ? `District · ${unit.areaKm2.toLocaleString()} km²`
                : `District · ${unit.division} Division`
              : `Taluk · ${unit.parentDistrict} District`,
          center: unit.center,
          bounds: unit.bounds,
          unit,
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return [...results, ...scored.slice(0, limit - results.length).map((s) => s.item)];
}

/**
 * Pure timeline year stepping with boundary clamping or optional looping during animation playback.
 */
export function stepTimelineYear(
  currentYear: number,
  delta: number,
  minYear = 2016,
  maxYear = 2025,
  wrap = false,
): number {
  const next = currentYear + delta;
  if (wrap) {
    if (next > maxYear) return minYear;
    if (next < minYear) return maxYear;
    return next;
  }
  return Math.max(minYear, Math.min(maxYear, next));
}

/**
 * Reorders an active layer stack (topmost rendered last in array, displayed first in UI).
 */
export function reorderLayerList(
  layers: ActiveLayerConfig[],
  layerId: string,
  direction: 'up' | 'down',
): ActiveLayerConfig[] {
  const idx = layers.findIndex((l) => l.layerId === layerId);
  if (idx === -1) return layers;
  const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= layers.length) return layers;
  const copy = [...layers];
  const [moved] = copy.splice(idx, 1);
  copy.splice(targetIdx, 0, moved);
  return copy;
}

/**
 * Exact Part 4 notebook depth-weighted 0–30 cm soil property mean:
 *   (d0_5 * 5 + d5_15 * 10 + d15_30 * 15) / 30 / factor
 */
export function computeSoilDepthMean(
  d0_5: number | null | undefined,
  d5_15: number | null | undefined,
  d15_30: number | null | undefined,
  factor: number,
): number | undefined {
  const weights: [number | null | undefined, number][] = [
    [d0_5, 5],
    [d5_15, 10],
    [d15_30, 15],
  ];
  let weightedSum = 0;
  let weightTotal = 0;
  for (const [val, w] of weights) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      weightedSum += val * w;
      weightTotal += w;
    }
  }
  if (weightTotal === 0 || factor <= 0) return undefined;
  return Number((weightedSum / weightTotal / factor).toFixed(3));
}

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

function linearScore(val: number, low: number, high: number): number {
  return clamp01((val - low) / (high - low));
}

/**
 * Exact Part 4 notebook Soil Fertility Index screening score (0–1):
 *   0.30*score(soc, 5, 25) + 0.25*score(nit, 0.5, 2.5) + 0.20*score(cec, 10, 40)
 *   + 0.15*min(score(ph, 5.0, 6.5), score(ph, 9.0, 7.5))
 *   + 0.10*min(score(clay, 5, 20), score(clay, 60, 40))
 */
export function computeNotebookSoilFertility(params: {
  ph?: number;
  soc?: number;
  nitrogen?: number;
  cec?: number;
  clay?: number;
}): { score: number; classification: 'Low' | 'Medium' | 'High' } | undefined {
  const { ph, soc, nitrogen, cec, clay } = params;
  if (
    ph === undefined ||
    soc === undefined ||
    nitrogen === undefined ||
    cec === undefined ||
    clay === undefined
  ) {
    return undefined;
  }

  const phScore = Math.min(linearScore(ph, 5.0, 6.5), linearScore(ph, 9.0, 7.5));
  const clayScore = Math.min(linearScore(clay, 5, 20), linearScore(clay, 60, 40));
  const fertility =
    linearScore(soc, 5, 25) * 0.3 +
    linearScore(nitrogen, 0.5, 2.5) * 0.25 +
    linearScore(cec, 10, 40) * 0.2 +
    phScore * 0.15 +
    clayScore * 0.1;

  const rounded = Number(clamp01(fertility).toFixed(3));
  const classification: 'Low' | 'Medium' | 'High' =
    rounded > 0.6 ? 'High' : rounded > 0.4 ? 'Medium' : 'Low';
  return { score: rounded, classification };
}

/**
 * Converts a GeoJSON FeatureCollection from /api/boundaries/* into AdminUnit[].
 */
export function geojsonToAdminUnits(
  fc: GeoJSON.FeatureCollection,
  fallbackLevel: AdminLevel,
): AdminUnit[] {
  if (!fc || fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
    return [];
  }

  return fc.features
    .filter((f) => Boolean(f.geometry && f.properties))
    .map((f, idx) => {
      const props = (f.properties ?? {}) as Record<string, unknown>;
      const name = String(props.name ?? props.shapeName ?? `Region ${idx + 1}`);
      const id = String(props.id ?? `${fallbackLevel}-${idx}`);
      const level = (props.level === 'taluk' || props.level === 'district'
        ? props.level
        : fallbackLevel) as AdminLevel;

      const rawCenter = Array.isArray(props.center) ? props.center : [15.0, 76.2];
      const center: [number, number] = [Number(rawCenter[0]) || 15.0, Number(rawCenter[1]) || 76.2];

      const rawBounds = Array.isArray(props.bounds) ? props.bounds : null;
      const bounds: [[number, number], [number, number]] =
        rawBounds &&
        Array.isArray(rawBounds[0]) &&
        Array.isArray(rawBounds[1])
          ? [
              [Number(rawBounds[0][0]), Number(rawBounds[0][1])],
              [Number(rawBounds[1][0]), Number(rawBounds[1][1])],
            ]
          : [
              [center[0] - 0.3, center[1] - 0.3],
              [center[0] + 0.3, center[1] + 0.3],
            ];

      const areaKm2 =
        typeof props.area_km2 === 'number' && Number.isFinite(props.area_km2)
          ? props.area_km2
          : undefined;

      return {
        id,
        name,
        level,
        parentDistrict: props.parentDistrict ? String(props.parentDistrict) : undefined,
        division: props.division ? String(props.division) : 'Karnataka',
        areaKm2,
        center,
        bounds,
        geometry: f.geometry,
        polygon: [],
      };
    });
}

/**
 * Resolves authentic public scientific WMS/XYZ raster layer descriptors matching the
 * notebook datasets when FastAPI+GEE is not active.
 * Explicitly reports acquisition dates, distinguishes satellite observations from 2030
 * model predictions, and marks 2026 observations as partial-year (year-to-date).
 */
export function resolvePublicRasterDescriptor(
  layerId: string,
  year: number,
  mode: ViewMode,
): ResolvedRasterLayer {
  const isPresent2026 = mode === 'present';
  const safeHistYear = Math.max(2016, Math.min(2025, Math.round(year)));
  const modisLulcYear = isPresent2026 ? 2024 : Math.min(2024, safeHistYear);
  // Verified HTTP 200 NASA GIBS dates for 2026 YTD vs 2016–2025 historical
  const gibsObsDate = isPresent2026 ? '2026-03-06' : `${safeHistYear}-02-02`;
  const imergObsDate = isPresent2026 ? '2026-03-01' : `${safeHistYear}-07-15`;

  // 1. LULC layers
  if (layerId === 'lulc-forest') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl:
        'https://tiles.globalforestwatch.org/umd_tree_cover_density_2000/v1.8/tcd_30/{z}/{x}/{y}.png',
      maxNativeZoom: 12,
      source: 'UMD/Hansen Tree Cover ≥30% (via Global Forest Watch)',
      attribution: 'Hansen/UMD/Google/USGS/NASA · Global Forest Watch',
      providerMode: 'public-scientific',
      acquisitionDate: '2000 Baseline (v1.13 through 2025)',
      observationType: 'static-baseline',
      isPartialYear: false,
    };
  }
  if (layerId === 'lulc-water') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl:
        'https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/{z}/{x}/{y}.png',
      maxNativeZoom: 13,
      source: 'EC JRC/GSW1_4 Global Surface Water Occurrence',
      attribution: 'EC JRC / Google Global Surface Water',
      providerMode: 'public-scientific',
      acquisitionDate: '1984–2021 Occurrence Composite',
      observationType: 'static-baseline',
      isPartialYear: false,
    };
  }
  if (
    layerId === 'lulc-agriculture' ||
    layerId === 'lulc-builtup' ||
    layerId === 'lulc-grassland' ||
    layerId === 'lulc-shrubland' ||
    layerId === 'lulc-barren' ||
    layerId === 'lulc-wetlands'
  ) {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual/default/${modisLulcYear}-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`,
      maxNativeZoom: 8,
      source: isPresent2026
        ? `NASA MODIS Combined L3 Annual LULC (${modisLulcYear} latest completed annual · connect FastAPI+GEE for 2026 YTD Dynamic World)`
        : `NASA MODIS Combined L3 Annual LULC (${modisLulcYear}) · Upgrades to 10 m Dynamic World via FastAPI+GEE`,
      attribution: 'NASA EOSDIS GIBS · MODIS MCD12Q1',
      providerMode: 'public-scientific',
      acquisitionDate: isPresent2026
        ? `${modisLulcYear} Annual (2026 YTD LULC via GEE)`
        : `${modisLulcYear}-01-01 Annual Composite`,
      observationType: 'satellite-observation',
      isPartialYear: false,
    };
  }

  // 2. Soil & Fertility layers (Official ISRIC SoilGrids WMS)
  if (layerId === 'soil-ph') {
    return {
      layerId,
      available: true,
      protocol: 'wms',
      tileUrl: 'https://maps.isric.org/mapserv?map=/map/phh2o.map',
      wmsParams: {
        layers: 'phh2o_0-5cm_mean',
        format: 'image/png',
        transparent: true,
        version: '1.1.1',
      },
      source: 'ISRIC SoilGrids v2.0 WMS (phh2o 0–5 cm mean)',
      attribution: 'ISRIC — World Soil Information (SoilGrids 2.0)',
      providerMode: 'public-scientific',
      acquisitionDate: 'SoilGrids v2.0 Static Baseline',
      observationType: 'static-baseline',
      isPartialYear: false,
    };
  }
  if (layerId === 'soil-soc') {
    return {
      layerId,
      available: true,
      protocol: 'wms',
      tileUrl: 'https://maps.isric.org/mapserv?map=/map/soc.map',
      wmsParams: {
        layers: 'soc_0-5cm_mean',
        format: 'image/png',
        transparent: true,
        version: '1.1.1',
      },
      source: 'ISRIC SoilGrids v2.0 WMS (SOC 0–5 cm mean)',
      attribution: 'ISRIC — World Soil Information (SoilGrids 2.0)',
      providerMode: 'public-scientific',
      acquisitionDate: 'SoilGrids v2.0 Static Baseline',
      observationType: 'static-baseline',
      isPartialYear: false,
    };
  }
  if (layerId === 'soil-nitrogen') {
    return {
      layerId,
      available: true,
      protocol: 'wms',
      tileUrl: 'https://maps.isric.org/mapserv?map=/map/nitrogen.map',
      wmsParams: {
        layers: 'nitrogen_0-5cm_mean',
        format: 'image/png',
        transparent: true,
        version: '1.1.1',
      },
      source: 'ISRIC SoilGrids v2.0 WMS (Total Nitrogen 0–5 cm mean)',
      attribution: 'ISRIC — World Soil Information (SoilGrids 2.0)',
      providerMode: 'public-scientific',
      acquisitionDate: 'SoilGrids v2.0 Static Baseline',
      observationType: 'static-baseline',
      isPartialYear: false,
    };
  }
  if (layerId === 'soil-phosphorus' || layerId === 'soil-potassium') {
    return {
      layerId,
      available: false,
      protocol: 'unavailable',
      providerMode: 'unavailable',
      observationType: 'static-baseline',
      reason:
        'Not included in ISRIC SoilGrids v2.0 or Karnataka_LULC_Analysis_2026_2030.ipynb. Connect a Soil Health Card raster tile URL or upload a CSV dataset.',
    };
  }
  if (layerId === 'soil-fertility-index') {
    return {
      layerId,
      available: false,
      protocol: 'unavailable',
      providerMode: 'unavailable',
      observationType: 'static-baseline',
      reason:
        'Composite Soil Fertility Index raster requires the FastAPI + Google Earth Engine backend (Part 4). Regional fertility index scores are computed live in the right panel when you click a district or taluk.',
    };
  }

  // 3. Forest layers (Hansen Global Forest Change)
  if (layerId === 'forest-cover' || layerId === 'forest-density') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl:
        'https://tiles.globalforestwatch.org/umd_tree_cover_density_2000/v1.8/tcd_30/{z}/{x}/{y}.png',
      maxNativeZoom: 12,
      source: 'UMD/Hansen Tree Cover Density (≥30% threshold)',
      attribution: 'Hansen/UMD/Google/USGS/NASA · Global Forest Watch',
      providerMode: 'public-scientific',
      acquisitionDate: '2000 Canopy Baseline (GFC v1.13)',
      observationType: 'static-baseline',
      isPartialYear: false,
    };
  }
  if (layerId === 'forest-loss') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl:
        'https://tiles.globalforestwatch.org/umd_tree_cover_loss/latest/dynamic/{z}/{x}/{y}.png',
      maxNativeZoom: 12,
      source: 'UMD/Hansen Global Forest Change — Annual Tree Cover Loss (2001–2024/25)',
      attribution: 'Hansen/UMD/Google/USGS/NASA · Global Forest Watch',
      providerMode: 'public-scientific',
      acquisitionDate: '2001–2025 Cumulative Loss',
      observationType: 'satellite-observation',
      isPartialYear: false,
    };
  }
  if (layerId === 'forest-gain') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl:
        'https://tiles.globalforestwatch.org/umd_tree_cover_gain_from_height/latest/dynamic/{z}/{x}/{y}.png',
      maxNativeZoom: 12,
      source: 'UMD/GLAD Tree Cover Gain (Global Forest Watch)',
      attribution: 'Potapov et al. / UMD GLAD · Global Forest Watch',
      providerMode: 'public-scientific',
      acquisitionDate: '2000–2020 Tree Height Gain',
      observationType: 'satellite-observation',
      isPartialYear: false,
    };
  }

  // 4. Vegetation layers (MODIS MOD13Q1 via NASA GIBS)
  if (layerId === 'veg-ndvi') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_L3_NDVI_16Day/default/${gibsObsDate}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png`,
      maxNativeZoom: 9,
      source: `NASA MODIS Terra 16-Day NDVI (${gibsObsDate}${isPresent2026 ? ' · 2026 YTD' : ''})`,
      attribution: 'NASA EOSDIS GIBS · MODIS MOD13Q1',
      providerMode: 'public-scientific',
      acquisitionDate: gibsObsDate,
      observationType: 'satellite-observation',
      isPartialYear: isPresent2026,
    };
  }
  if (layerId === 'veg-evi') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_L3_EVI_16Day/default/${gibsObsDate}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png`,
      maxNativeZoom: 9,
      source: `NASA MODIS Terra 16-Day EVI (${gibsObsDate}${isPresent2026 ? ' · 2026 YTD' : ''})`,
      attribution: 'NASA EOSDIS GIBS · MODIS MOD13Q1',
      providerMode: 'public-scientific',
      acquisitionDate: gibsObsDate,
      observationType: 'satellite-observation',
      isPartialYear: isPresent2026,
    };
  }
  if (layerId === 'veg-savi') {
    return {
      layerId,
      available: false,
      protocol: 'unavailable',
      providerMode: 'unavailable',
      observationType: 'satellite-observation',
      reason:
        'Sentinel-2 SAVI raster requires on-the-fly band computation via the FastAPI + Google Earth Engine backend.',
    };
  }

  // 5. Environmental layers
  if (layerId === 'env-rainfall') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/${imergObsDate}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
      maxNativeZoom: 6,
      source: `NASA GPM IMERG Precipitation (${imergObsDate}${isPresent2026 ? ' · 2026 YTD' : ''}) · Upgrades to CHIRPS via FastAPI+GEE`,
      attribution: 'NASA EOSDIS GIBS · GPM IMERG',
      providerMode: 'public-scientific',
      acquisitionDate: imergObsDate,
      observationType: 'satellite-observation',
      isPartialYear: isPresent2026,
    };
  }
  if (layerId === 'env-elevation') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl:
        'https://services.arcgisonline.com/arcgis/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}',
      maxNativeZoom: 15,
      source: 'SRTM / Global Elevation Shaded Relief (Esri Elevation)',
      attribution: 'Esri, Airbus DS, USGS, NGA, NASA, CGIAR',
      providerMode: 'public-scientific',
      acquisitionDate: 'SRTM 30 m Static DEM',
      observationType: 'static-baseline',
      isPartialYear: false,
    };
  }
  if (layerId === 'env-slope') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl:
        'https://services.arcgisonline.com/arcgis/rest/services/Elevation/World_Hillshade_Dark/MapServer/tile/{z}/{y}/{x}',
      maxNativeZoom: 15,
      source: 'SRTM Terrain Slope Relief · Upgrades to degree-classified slope via FastAPI+GEE',
      attribution: 'Esri, USGS, NASA SRTM',
      providerMode: 'public-scientific',
      acquisitionDate: 'SRTM 30 m Static DEM',
      observationType: 'static-baseline',
      isPartialYear: false,
    };
  }
  if (layerId === 'env-water-resources') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl:
        'https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/{z}/{x}/{y}.png',
      maxNativeZoom: 13,
      source: 'EC JRC/GSW1_4 Global Surface Water Occurrence (%)',
      attribution: 'EC JRC / Google Global Surface Water',
      providerMode: 'public-scientific',
      acquisitionDate: '1984–2021 Occurrence Composite',
      observationType: 'static-baseline',
      isPartialYear: false,
    };
  }
  if (layerId === 'env-lst') {
    return {
      layerId,
      available: true,
      protocol: 'xyz',
      tileUrl: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_Land_Surface_Temp_Day/default/${gibsObsDate}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`,
      maxNativeZoom: 7,
      source: `NASA MODIS Terra Daytime Land Surface Temperature (${gibsObsDate}${isPresent2026 ? ' · 2026 YTD' : ''})`,
      attribution: 'NASA EOSDIS GIBS · MODIS MOD11A2',
      providerMode: 'public-scientific',
      acquisitionDate: gibsObsDate,
      observationType: 'satellite-observation',
      isPartialYear: isPresent2026,
    };
  }

  // 6. GeoAI 2030 Prediction layers (strictly model-prediction provenance)
  if (layerId.startsWith('pred-')) {
    return {
      layerId,
      available: false,
      protocol: 'unavailable',
      providerMode: 'unavailable',
      observationType: 'model-prediction',
      acquisitionDate: '2030 Forecast (RF + 500 m CA-Neighborhood / Markov)',
      isPartialYear: false,
      reason:
        'GeoAI 2030 model-prediction raster requires FastAPI + Google Earth Engine pointing to Cell 25 asset projects/{PROJECT_ID}/assets/ka_lulc_2030_from2026 (or attach an exported Cloud Optimized GeoTIFF / XYZ tile URL in Data & Tiles). Upload Karnataka_LULC_outputs.zip (Cell 36) for 2030 tabular charts.',
    };
  }

  return {
    layerId,
    available: false,
    protocol: 'unavailable',
    providerMode: 'unavailable',
    reason: 'No raster tile service is configured for this layer yet.',
  };
}

/**
 * Aggregates daily ERA5 reanalysis time-series into annual rainfall totals and mean temperatures.
 * Explicitly flags partial years (< 360 observed days, e.g. 2026 year-to-date) so incomplete
 * 2026 observations are never treated as a completed annual dataset.
 */
export function aggregateDailyClimateByYear(
  dates: string[],
  precipMm: (number | null | undefined)[],
  tempMeanC: (number | null | undefined)[],
): AnnualClimateRecord[] {
  const buckets = new Map<
    number,
    {
      rainSum: number;
      tempSum: number;
      tempCount: number;
      days: number;
      latestDate: string;
    }
  >();

  for (let i = 0; i < dates.length; i++) {
    const dateStr = dates[i];
    if (!dateStr || dateStr.length < 4) continue;
    const year = Number.parseInt(dateStr.slice(0, 4), 10);
    if (!Number.isFinite(year) || year < 2016 || year > 2026) continue;

    const rainVal = precipMm[i];
    const tempVal = tempMeanC[i];
    const hasRain = typeof rainVal === 'number' && Number.isFinite(rainVal);
    const hasTemp = typeof tempVal === 'number' && Number.isFinite(tempVal);
    if (!hasRain && !hasTemp) continue;

    const bucket = buckets.get(year) ?? {
      rainSum: 0,
      tempSum: 0,
      tempCount: 0,
      days: 0,
      latestDate: dateStr,
    };

    if (hasRain) bucket.rainSum += rainVal;
    if (hasTemp) {
      bucket.tempSum += tempVal;
      bucket.tempCount += 1;
    }
    bucket.days += 1;
    if (dateStr > bucket.latestDate) {
      bucket.latestDate = dateStr;
    }
    buckets.set(year, bucket);
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, b]) => ({
      year,
      rainfallMm: Number(b.rainSum.toFixed(1)),
      meanTempC: b.tempCount > 0 ? Number((b.tempSum / b.tempCount).toFixed(2)) : 0,
      daysObserved: b.days,
      latestDate: b.latestDate,
      isPartialYear: b.days < 360,
    }));
}

/**
 * Normalizes a district or taluk name for matching imported CSV rows from GEE notebook outputs.
 */
export function normalizeAdminKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function parseNumericCell(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^"|"$/g, '');
  if (!cleaned || cleaned.toLowerCase() === 'nan' || cleaned.toLowerCase() === 'null') {
    return undefined;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses district/taluk CSV exports generated by Karnataka_LULC_Analysis_2026_2030.ipynb
 * (table_land_types.csv, table_forest.csv, table_soil_fertility.csv, table_environment.csv, table_hotspot.csv).
 */
export function parseNotebookCsvMetrics(
  csvText: string,
  sourceFile = 'uploaded.csv',
): Record<string, ImportedAdminMetrics> {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return {};

  const headers = splitCsvLine(lines[0]).map((h) => h.replace(/^"|"$/g, ''));
  const lowerHeaders = headers.map((h) => h.toLowerCase());

  const findCol = (candidates: string[]): number => {
    for (const c of candidates) {
      const idx = lowerHeaders.findIndex((h) => h === c || h.includes(c));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const nameIdx = findCol(['name', 'district', 'taluk', 'kgistalukn', 'gaul2_name']);
  if (nameIdx === -1) return {};

  // Do not accidentally treat district_2026_vs_2030 comparison CSV as static present stats
  if (lowerHeaders.some((h) => h.includes('2030'))) {
    return {};
  }

  const colMap = {
    areaKm2: findCol(['area_km2', 'area']),
    forestPct: findCol(['tree cover', 'forest_pct', 'forest']),
    agriculturePct: findCol(['cropland', 'agriculture', 'crops']),
    urbanPct: findCol(['built-up', 'builtup', 'urban']),
    waterPct: findCol(['water']),
    grasslandPct: findCol(['grassland', 'grass']),
    shrublandPct: findCol(['shrubland', 'shrub']),
    barrenPct: findCol(['bare', 'barren']),
    wetlandsPct: findCol(['wetland']),
    ndvi: findCol(['ndvi']),
    evi: findCol(['evi']),
    savi: findCol(['savi']),
    soilPh: findCol(['phh2o', 'soil_ph', 'ph']),
    soilOrganicCarbon: findCol(['soc', 'organic_carbon']),
    soilNitrogen: findCol(['nitrogen', 'nit']),
    soilCec: findCol(['cec']),
    soilClay: findCol(['clay']),
    soilSand: findCol(['sand']),
    soilPhosphorus: findCol(['phosphorus']),
    soilPotassium: findCol(['potassium']),
    soilFertilityIndex: findCol(['fertility']),
    rainfallMm: findCol(['rain_mm', 'rainfall']),
    meanTempC: findCol(['temp_c', 'mean_temp', 'lst_c']),
    elevationM: findCol(['elevation']),
    slopeDeg: findCol(['slope']),
    forestLossPct: findCol(['loss_pct', 'forest_loss']),
    landStressScore: findCol(['stress']),
  };
  const stressClassIdx = findCol(['class', 'stress_class']);

  const out: Record<string, ImportedAdminMetrics> = {};

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const unitName = cells[nameIdx]?.replace(/^"|"$/g, '');
    if (!unitName) continue;
    const key = normalizeAdminKey(unitName);
    if (!key) continue;

    const record: ImportedAdminMetrics = {
      unitName,
      sourceFile,
    };

    (Object.keys(colMap) as (keyof typeof colMap)[]).forEach((field) => {
      const idx = colMap[field];
      if (idx !== -1 && idx < cells.length) {
        const val = parseNumericCell(cells[idx]);
        if (val !== undefined) {
          record[field] = val;
        }
      }
    });

    if (stressClassIdx !== -1 && cells[stressClassIdx]) {
      const rawClass = cells[stressClassIdx].replace(/^"|"$/g, '');
      if (['Low', 'Moderate', 'High', 'Very high'].includes(rawClass)) {
        record.landStressClass = rawClass;
      }
    }

    out[key] = record;
  }

  return out;
}

/**
 * Parses Cell 22 / Cell 36 historical Dynamic World CSV:
 *   table_history_2016_2026.csv or karnataka_lulc_2016_2026.csv
 * Columns: Year, Water, Trees, Grass, Flooded vegetation, Crops, Shrub and scrub, Built-up, Bare, Snow and ice
 */
export function parseHistoryLulcCsv(
  csvText: string,
  sourceFile = 'table_history_2016_2026.csv',
): HistoricalLulcYearRow[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const yearIdx = headers.findIndex((h) => h === 'year' || h.includes('year'));
  const treesIdx = headers.findIndex((h) => h === 'trees' || h.includes('tree'));
  const cropsIdx = headers.findIndex((h) => h === 'crops' || h.includes('crop'));
  if (yearIdx === -1 || (treesIdx === -1 && cropsIdx === -1)) return [];

  const find = (names: string[]) => headers.findIndex((h) => names.some((n) => h === n || h.includes(n)));
  const waterIdx = find(['water']);
  const grassIdx = find(['grass']);
  const floodedIdx = find(['flooded']);
  const shrubIdx = find(['shrub']);
  const builtIdx = find(['built-up', 'builtup', 'built']);
  const bareIdx = find(['bare', 'barren']);
  const snowIdx = find(['snow']);

  const rows: HistoricalLulcYearRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const year = parseNumericCell(cells[yearIdx]);
    if (year === undefined || year < 2015 || year > 2030) continue;

    const waterKm2 = parseNumericCell(cells[waterIdx]) ?? 0;
    const treesKm2 = parseNumericCell(cells[treesIdx]) ?? 0;
    const grassKm2 = parseNumericCell(cells[grassIdx]) ?? 0;
    const floodedVegKm2 = parseNumericCell(cells[floodedIdx]) ?? 0;
    const cropsKm2 = parseNumericCell(cells[cropsIdx]) ?? 0;
    const shrubKm2 = parseNumericCell(cells[shrubIdx]) ?? 0;
    const builtUpKm2 = parseNumericCell(cells[builtIdx]) ?? 0;
    const bareKm2 = parseNumericCell(cells[bareIdx]) ?? 0;
    const snowIceKm2 = parseNumericCell(cells[snowIdx]) ?? 0;
    const totalKm2 = Number(
      (
        waterKm2 +
        treesKm2 +
        grassKm2 +
        floodedVegKm2 +
        cropsKm2 +
        shrubKm2 +
        builtUpKm2 +
        bareKm2 +
        snowIceKm2
      ).toFixed(2),
    );
    if (totalKm2 <= 0) continue;

    rows.push({
      year: Math.round(year),
      waterKm2,
      treesKm2,
      grassKm2,
      floodedVegKm2,
      cropsKm2,
      shrubKm2,
      builtUpKm2,
      bareKm2,
      snowIceKm2,
      totalKm2,
      isPartialYear: Math.round(year) === 2026,
      sourceFile,
    });
  }

  return rows.sort((a, b) => a.year - b.year);
}

/**
 * Parses Cell 27 / Cell 36 2030 prediction summary CSV:
 *   table_prediction_2030.csv or karnataka_lulc_2030_prediction.csv
 * Columns: Class (or unnamed index), Actual_2026, Trend_2030, Markov_2030, RF_map_2030
 */
export function parsePrediction2030Csv(
  csvText: string,
  sourceFile = 'table_prediction_2030.csv',
): Prediction2030ClassRow[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const actualIdx = headers.findIndex((h) => h.includes('actual_2026') || h.includes('actual_2025'));
  const trendIdx = headers.findIndex((h) => h.includes('trend_2030'));
  const markovIdx = headers.findIndex((h) => h.includes('markov_2030'));
  const rfIdx = headers.findIndex((h) => h.includes('rf_map_2030') || h.includes('rf_2030'));

  if (actualIdx === -1 && rfIdx === -1 && markovIdx === -1) return [];

  const classIdx = Math.max(
    0,
    headers.findIndex((h) => h === 'class' || h === '' || h.includes('land')),
  );

  const colorMap = new Map(
    DYNAMIC_WORLD_CLASSES.map((c) => [c.name.toLowerCase(), c.color]),
  );

  const rows: Prediction2030ClassRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const className = cells[classIdx]?.replace(/^"|"$/g, '');
    if (!className || className.toLowerCase() === 'total') continue;
    const actual2026Km2 = parseNumericCell(cells[actualIdx]);
    const trend2030Km2 = parseNumericCell(cells[trendIdx]);
    const markov2030Km2 = parseNumericCell(cells[markovIdx]);
    const rfMap2030Km2 = parseNumericCell(cells[rfIdx]);

    if (
      actual2026Km2 === undefined &&
      trend2030Km2 === undefined &&
      markov2030Km2 === undefined &&
      rfMap2030Km2 === undefined
    ) {
      continue;
    }

    rows.push({
      className,
      color: colorMap.get(className.toLowerCase()) ?? '#64748b',
      actual2026Km2: actual2026Km2 ?? 0,
      trend2030Km2,
      markov2030Km2,
      rfMap2030Km2,
      sourceFile,
    });
  }
  return rows;
}

/**
 * Parses Cell 28 / Cell 36 district-wise 2026 vs 2030 comparison CSV:
 *   table_district_2026_vs_2030.csv
 */
export function parseDistrict2030Csv(
  csvText: string,
  sourceFile = 'table_district_2026_vs_2030.csv',
): District2030ComparisonRow[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const nameIdx = headers.findIndex((h) => h === 'name' || h.includes('district'));
  const t26Idx = headers.findIndex((h) => h.includes('trees 2026'));
  const c26Idx = headers.findIndex((h) => h.includes('crops 2026'));
  const b26Idx = headers.findIndex((h) => h.includes('built 2026'));
  const t30Idx = headers.findIndex((h) => h.includes('trees 2030'));
  const c30Idx = headers.findIndex((h) => h.includes('crops 2030'));
  const b30Idx = headers.findIndex((h) => h.includes('built 2030'));

  if (nameIdx === -1 || t30Idx === -1 || b30Idx === -1) return [];

  const rows: District2030ComparisonRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const name = cells[nameIdx]?.replace(/^"|"$/g, '');
    if (!name) continue;
    rows.push({
      unitKey: normalizeAdminKey(name),
      name,
      trees2026Pct: parseNumericCell(cells[t26Idx]) ?? 0,
      crops2026Pct: parseNumericCell(cells[c26Idx]) ?? 0,
      built2026Pct: parseNumericCell(cells[b26Idx]) ?? 0,
      trees2030Pct: parseNumericCell(cells[t30Idx]) ?? 0,
      crops2030Pct: parseNumericCell(cells[c30Idx]) ?? 0,
      built2030Pct: parseNumericCell(cells[b30Idx]) ?? 0,
      sourceFile,
    });
  }
  return rows;
}

/**
 * Exact TypeScript port of Notebook Cell 32 `accuracy_report(cm, title)`:
 * Computes Overall Accuracy (%), Cohen's Kappa, and per-class Producer's Accuracy (PA %)
 * and User's Accuracy (UA %) from an N×N confusion matrix (rows = reference, cols = predicted).
 */
export function computeAccuracyFromConfusionMatrix(
  matrix: number[][],
  classNames: string[],
): {
  overallAccuracyPct: number;
  kappa: number;
  totalReferencePoints: number;
  perClass: ValidationClassMetric[];
} {
  const n = Math.min(matrix.length, classNames.length);
  if (n === 0) {
    return { overallAccuracyPct: 0, kappa: 0, totalReferencePoints: 0, perClass: [] };
  }

  let total = 0;
  let diagSum = 0;
  const rowSums = new Array<number>(n).fill(0);
  const colSums = new Array<number>(n).fill(0);

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const val = Number(matrix[r]?.[c] ?? 0);
      const safeVal = Number.isFinite(val) && val > 0 ? val : 0;
      total += safeVal;
      rowSums[r] += safeVal;
      colSums[c] += safeVal;
      if (r === c) diagSum += safeVal;
    }
  }

  if (total === 0) {
    return { overallAccuracyPct: 0, kappa: 0, totalReferencePoints: 0, perClass: [] };
  }

  const po = diagSum / total;
  let pe = 0;
  for (let i = 0; i < n; i++) {
    pe += (rowSums[i] * colSums[i]) / (total * total);
  }
  const kappa = pe < 1 ? (po - pe) / (1 - pe) : 1;

  const perClass: ValidationClassMetric[] = [];
  for (let i = 0; i < n; i++) {
    const diag = Number(matrix[i]?.[i] ?? 0);
    const pa = rowSums[i] > 0 ? (diag / rowSums[i]) * 100 : 0;
    const ua = colSums[i] > 0 ? (diag / colSums[i]) * 100 : 0;
    perClass.push({
      className: classNames[i],
      producerAccuracyPct: Number(pa.toFixed(1)),
      userAccuracyPct: Number(ua.toFixed(1)),
      referencePoints: rowSums[i],
    });
  }

  return {
    overallAccuracyPct: Number((po * 100).toFixed(2)),
    kappa: Number(kappa.toFixed(4)),
    totalReferencePoints: total,
    perClass,
  };
}

/**
 * Parses a user-uploaded confusion matrix JSON or CSV exported from Cell 24 / Cell 32.
 */
export function parseValidationInput(text: string, sourceFile: string): ValidationReport | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // JSON format: { classNames?, matrix, holdout2026AccuracyPct?, persistenceBaselinePct? }
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        classNames?: string[];
        matrix?: number[][];
        holdout2026AccuracyPct?: number;
        persistenceBaselinePct?: number;
        methodSummary?: string;
      };
      if (Array.isArray(parsed.matrix) && parsed.matrix.length > 0) {
        const names =
          Array.isArray(parsed.classNames) && parsed.classNames.length >= parsed.matrix.length
            ? parsed.classNames
            : ESA_WORLDCOVER_CLASSES.map((c) => c.name).slice(0, parsed.matrix.length);
        const computed = computeAccuracyFromConfusionMatrix(parsed.matrix, names);
        const holdout =
          typeof parsed.holdout2026AccuracyPct === 'number'
            ? parsed.holdout2026AccuracyPct
            : undefined;
        const baseline =
          typeof parsed.persistenceBaselinePct === 'number'
            ? parsed.persistenceBaselinePct
            : undefined;
        return {
          available: true,
          source: sourceFile,
          methodSummary:
            parsed.methodSummary ??
            'Spatial-block cross-validation (0.25° held-out blocks, Cell 32)',
          ...computed,
          holdout2026AccuracyPct: holdout,
          persistenceBaselinePct: baseline,
          holdoutGainPct:
            holdout !== undefined && baseline !== undefined
              ? Number((holdout - baseline).toFixed(2))
              : undefined,
          confusionMatrix: { classNames: names, matrix: parsed.matrix },
        };
      }
      if (typeof parsed.holdout2026AccuracyPct === 'number') {
        const baseline = parsed.persistenceBaselinePct;
        return {
          available: true,
          source: sourceFile,
          methodSummary:
            parsed.methodSummary ??
            'Historical holdout validation: 2018→2022 model predicting 2026 (Cell 24)',
          holdout2026AccuracyPct: parsed.holdout2026AccuracyPct,
          persistenceBaselinePct: baseline,
          holdoutGainPct:
            baseline !== undefined
              ? Number((parsed.holdout2026AccuracyPct - baseline).toFixed(2))
              : undefined,
        };
      }
    } catch {
      return null;
    }
  }

  // CSV format: optional header row + N numeric rows (optionally prefixed with class label)
  const lines = trimmed
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  const firstCells = splitCsvLine(lines[0]);
  const firstIsHeader = firstCells.some((c) => parseNumericCell(c) === undefined);
  const dataLines = firstIsHeader ? lines.slice(1) : lines;

  const classNames: string[] = [];
  const matrix: number[][] = [];

  for (let i = 0; i < dataLines.length; i++) {
    const cells = splitCsvLine(dataLines[i]);
    const firstNum = parseNumericCell(cells[0]);
    if (firstNum === undefined) {
      classNames.push(cells[0]);
      matrix.push(cells.slice(1).map((c) => parseNumericCell(c) ?? 0));
    } else {
      classNames.push(
        firstIsHeader && firstCells[i]
          ? firstCells[i]
          : ESA_WORLDCOVER_CLASSES[i]?.name ?? `Class ${i + 1}`,
      );
      matrix.push(cells.map((c) => parseNumericCell(c) ?? 0));
    }
  }

  if (matrix.length === 0 || matrix[0].length === 0) return null;
  const computed = computeAccuracyFromConfusionMatrix(matrix, classNames);
  if (computed.totalReferencePoints === 0) return null;

  return {
    available: true,
    source: sourceFile,
    methodSummary: 'Imported Confusion Matrix (Notebook Cell 32 0.25° Spatial-Block CV)',
    ...computed,
    confusionMatrix: { classNames, matrix },
  };
}

/**
 * Exact port of Notebook Cell 23 Method 1:
 * Ordinary Least Squares linear trend projected to `targetYear` (2030) with non-negative
 * clamping and total state area conservation.
 */
export function computeLinearTrend2030(
  historyRows: HistoricalLulcYearRow[],
  targetYear = 2030,
): Prediction2030ClassRow[] {
  if (historyRows.length < 2) return [];
  const sorted = [...historyRows].sort((a, b) => a.year - b.year);
  const latest = sorted[sorted.length - 1];
  const years = sorted.map((r) => r.year);
  const meanX = years.reduce((a, b) => a + b, 0) / years.length;
  const denom = years.reduce((acc, x) => acc + (x - meanX) ** 2, 0);
  if (denom === 0) return [];

  const keys: { name: string; color: string; get: (r: HistoricalLulcYearRow) => number }[] = [
    { name: 'Water', color: '#419bdf', get: (r) => r.waterKm2 },
    { name: 'Trees', color: '#397d49', get: (r) => r.treesKm2 },
    { name: 'Grass', color: '#88b053', get: (r) => r.grassKm2 },
    { name: 'Flooded vegetation', color: '#7a87c6', get: (r) => r.floodedVegKm2 },
    { name: 'Crops', color: '#e49635', get: (r) => r.cropsKm2 },
    { name: 'Shrub and scrub', color: '#dfc35a', get: (r) => r.shrubKm2 },
    { name: 'Built-up', color: '#c4281b', get: (r) => r.builtUpKm2 },
    { name: 'Bare', color: '#a59b8f', get: (r) => r.bareKm2 },
    { name: 'Snow and ice', color: '#b39fe1', get: (r) => r.snowIceKm2 },
  ];

  const rawProjected = keys.map((k) => {
    const ys = sorted.map((r) => k.get(r));
    const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
    const slope = years.reduce((acc, x, idx) => acc + (x - meanX) * (ys[idx] - meanY), 0) / denom;
    const intercept = meanY - slope * meanX;
    return Math.max(0, slope * targetYear + intercept);
  });

  const rawSum = rawProjected.reduce((a, b) => a + b, 0);
  const scale = rawSum > 0 ? latest.totalKm2 / rawSum : 1;

  return keys.map((k, idx) => ({
    className: k.name,
    color: k.color,
    actual2026Km2: Number(k.get(latest).toFixed(1)),
    trend2030Km2: Number((rawProjected[idx] * scale).toFixed(1)),
    sourceFile: 'Computed via Notebook Cell 23 OLS Trend',
  }));
}

/**
 * Exact port of Notebook Cell 23 Method 2:
 * One 4-year Markov Chain step: `next = currentAreas @ transitionMatrix`.
 */
export function computeMarkovProjection(
  currentAreas: number[],
  transitionMatrix: number[][],
): number[] {
  const n = currentAreas.length;
  const out = new Array<number>(n).fill(0);
  for (let col = 0; col < n; col++) {
    let sum = 0;
    for (let row = 0; row < n; row++) {
      sum += (currentAreas[row] ?? 0) * (transitionMatrix[row]?.[col] ?? 0);
    }
    out[col] = Number(sum.toFixed(2));
  }
  return out;
}

/**
 * Computes historical change detection (startYear -> endYear) in km² and percentage points.
 */
export function computeHistoricalChangeSummary(
  historyRows: HistoricalLulcYearRow[],
  startYear = 2016,
  endYear = 2025,
): HistoricalChangeMetric[] {
  const start = historyRows.find((r) => r.year === startYear);
  const end = historyRows.find((r) => r.year === endYear);
  if (!start || !end || start.totalKm2 <= 0 || end.totalKm2 <= 0) return [];

  const classes: {
    id: string;
    label: string;
    color: string;
    get: (r: HistoricalLulcYearRow) => number;
  }[] = [
    { id: 'forest', label: 'Trees / Forest Cover', color: '#397d49', get: (r) => r.treesKm2 },
    { id: 'crops', label: 'Agriculture / Cropland', color: '#e49635', get: (r) => r.cropsKm2 },
    { id: 'urban', label: 'Built-up / Urban', color: '#c4281b', get: (r) => r.builtUpKm2 },
    { id: 'water', label: 'Surface Water Bodies', color: '#419bdf', get: (r) => r.waterKm2 },
    { id: 'grass', label: 'Grassland', color: '#88b053', get: (r) => r.grassKm2 },
    { id: 'shrub', label: 'Shrub & Scrub', color: '#dfc35a', get: (r) => r.shrubKm2 },
    { id: 'bare', label: 'Bare / Sparse Land', color: '#a59b8f', get: (r) => r.bareKm2 },
  ];

  return classes.map((c) => {
    const sKm2 = c.get(start);
    const eKm2 = c.get(end);
    const sPct = (sKm2 / start.totalKm2) * 100;
    const ePct = (eKm2 / end.totalKm2) * 100;
    const deltaKm2 = eKm2 - sKm2;
    const relPct = sKm2 > 0 ? (deltaKm2 / sKm2) * 100 : 0;
    return {
      id: c.id,
      label: c.label,
      color: c.color,
      startYear,
      endYear,
      startKm2: Number(sKm2.toFixed(1)),
      endKm2: Number(eKm2.toFixed(1)),
      deltaKm2: Number(deltaKm2.toFixed(1)),
      startPct: Number(sPct.toFixed(2)),
      endPct: Number(ePct.toFixed(2)),
      deltaPctPoints: Number((ePct - sPct).toFixed(2)),
      relativeChangePct: Number(relPct.toFixed(2)),
    };
  });
}

function escapeCsvCell(value: string | number | undefined): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates an RFC-4180 CSV export of Karnataka district/taluk geographical statistics.
 * Never fabricates missing data: unavailable cells remain blank.
 */
export function generateDistrictStatsCsv(
  units: AdminUnit[],
  metricsByKey: Record<string, ImportedAdminMetrics>,
  district2030Rows: District2030ComparisonRow[],
  activeYear: number,
  mode: ViewMode,
): string {
  const d2030Map = new Map(district2030Rows.map((r) => [r.unitKey, r]));
  const headers = [
    'Region_ID',
    'Region_Name',
    'Admin_Level',
    'Division',
    'Parent_District',
    'View_Mode',
    'Selected_Year',
    'Area_km2',
    'Forest_Pct',
    'Agriculture_Pct',
    'Urban_Pct',
    'Water_Pct',
    'NDVI',
    'Soil_pH',
    'Soil_SOC_g_kg',
    'Soil_Nitrogen_g_kg',
    'Soil_Fertility_Index',
    'Elevation_m',
    'Rainfall_mm',
    'Mean_Temp_C',
    'Trees_2026_Pct',
    'Trees_2030_Pred_Pct',
    'Crops_2026_Pct',
    'Crops_2030_Pred_Pct',
    'Built_2026_Pct',
    'Built_2030_Pred_Pct',
    'Data_Source',
  ];

  const rows = units.map((u) => {
    const key = normalizeAdminKey(u.name);
    const m = metricsByKey[key];
    const p30 = d2030Map.get(key);
    return [
      u.id,
      u.name,
      u.level,
      u.division,
      u.parentDistrict ?? '',
      mode,
      mode === 'prediction2030' ? 2030 : mode === 'present' ? '2026-YTD' : activeYear,
      m?.areaKm2 ?? u.areaKm2,
      m?.forestPct,
      m?.agriculturePct,
      m?.urbanPct,
      m?.waterPct,
      m?.ndvi,
      m?.soilPh,
      m?.soilOrganicCarbon,
      m?.soilNitrogen,
      m?.soilFertilityIndex,
      m?.elevationM,
      m?.rainfallMm,
      m?.meanTempC,
      p30?.trees2026Pct,
      p30?.trees2030Pct,
      p30?.crops2026Pct,
      p30?.crops2030Pct,
      p30?.built2026Pct,
      p30?.built2030Pct,
      m?.sourceFile ?? 'geoBoundaries Open IND',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

/**
 * Merges multiple ImportedAdminMetrics maps without overwriting defined fields with undefined.
 */
export function mergeImportedMetrics(
  existing: Record<string, ImportedAdminMetrics>,
  incoming: Record<string, ImportedAdminMetrics>,
): Record<string, ImportedAdminMetrics> {
  const merged: Record<string, ImportedAdminMetrics> = { ...existing };
  for (const [key, item] of Object.entries(incoming)) {
    merged[key] = {
      ...(merged[key] ?? { unitName: item.unitName }),
      ...item,
    };
  }
  return merged;
}

/**
 * Validates an XYZ / Google Earth Engine / Cloud Optimized GeoTIFF raster tile template URL.
 */
export function isValidTileUrlTemplate(url: string): boolean {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  return trimmed.includes('{z}') && trimmed.includes('{x}') && trimmed.includes('{y}');
}
