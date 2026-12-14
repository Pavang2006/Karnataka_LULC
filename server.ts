import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  aggregateDailyClimateByYear,
  computeNotebookSoilFertility,
  computeSoilDepthMean,
  resolvePublicRasterDescriptor,
} from './src/utils/gisLogic.ts';
import type {
  AnnualClimateRecord,
  ClimateSeriesResponse,
  ImportedAdminMetrics,
  ValidationReport,
  ViewMode,
} from './src/types/gis.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, 'data');
const DIST_DIR = path.resolve(__dirname, 'dist');
const PORT = Number(process.env.PORT || 3000);
const FASTAPI_BACKEND_URL = (process.env.FASTAPI_BACKEND_URL || '').trim().replace(/\/+$/, '');

// Strict filename allowlist preventing path traversal
const ALLOWED_BOUNDARY_FILES: Record<string, string> = {
  state: 'karnataka_state.geojson',
  districts: 'karnataka_districts.geojson',
  taluks: 'karnataka_taluks.geojson',
};

const KARNATAKA_STATE_CENTER: [number, number] = [15.3173, 75.7139];

const boundaryCache: Record<string, GeoJSON.FeatureCollection> = {};
const baseEnvCache = new Map<
  string,
  { soilData: Partial<ImportedAdminMetrics> | null; elevationM?: number; cachedAt: number }
>();
const climateCache = new Map<string, { data: ClimateSeriesResponse; cachedAt: number }>();

const STATS_TTL_MS = 1000 * 60 * 30; // 30 minutes
const CLIMATE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

function loadBoundaryGeoJson(kind: 'state' | 'districts' | 'taluks'): GeoJSON.FeatureCollection {
  if (boundaryCache[kind]) return boundaryCache[kind];
  const filename = ALLOWED_BOUNDARY_FILES[kind];
  const resolved = path.resolve(DATA_DIR, filename);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid boundary path resolution.');
  }
  const parsed = JSON.parse(fs.readFileSync(resolved, 'utf-8')) as GeoJSON.FeatureCollection;
  boundaryCache[kind] = parsed;
  return parsed;
}

function isValidFastApiOrigin(urlStr: string): boolean {
  if (!urlStr) return false;
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function tryProxyToFastApi(apiPath: string): Promise<unknown | null> {
  if (!isValidFastApiOrigin(FASTAPI_BACKEND_URL)) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(`${FASTAPI_BACKEND_URL}${apiPath}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

function parseInt16GeoTiffMean(buf: Buffer): number | null {
  if (buf.length < 16) return null;
  const sig = buf.toString('ascii', 0, 2);
  if (sig !== 'II' && sig !== 'MM') return null;
  const le = sig === 'II';
  const u16 = (o: number) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = (o: number) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const i16 = (b: Buffer, o: number) => (le ? b.readInt16LE(o) : b.readInt16BE(o));

  const ifdOffset = u32(4);
  if (ifdOffset + 2 > buf.length) return null;
  const entryCount = u16(ifdOffset);
  const tags: Record<number, { type: number; count: number; val: number }> = {};
  for (let i = 0; i < entryCount; i++) {
    const off = ifdOffset + 2 + i * 12;
    if (off + 12 > buf.length) break;
    const tagId = u16(off);
    const type = u16(off + 2);
    const count = u32(off + 4);
    const val = type === 3 && count === 1 ? u16(off + 8) : u32(off + 8);
    tags[tagId] = { type, count, val };
  }

  const width = tags[256]?.val ?? 0;
  const height = tags[257]?.val ?? 0;
  const bps = tags[258]?.val ?? 0;
  const compression = tags[259]?.val ?? 1;
  const predictor = tags[317]?.val ?? 1;
  const tileWidth = tags[322]?.val ?? width;
  const dataOff = tags[324]?.val ?? tags[273]?.val;
  const dataLen = tags[325]?.val ?? tags[279]?.val;

  if (!width || !height || bps !== 16 || dataOff === undefined || dataLen === undefined) {
    return null;
  }
  if (dataOff + dataLen > buf.length) return null;

  const compressed = buf.subarray(dataOff, dataOff + dataLen);
  const raw =
    compression === 8 || compression === 32946 ? zlib.inflateSync(compressed) : compressed;

  let sum = 0;
  let valid = 0;
  for (let r = 0; r < height; r++) {
    let acc = 0;
    for (let c = 0; c < width; c++) {
      const bytePos = (r * tileWidth + c) * 2;
      if (bytePos + 2 > raw.length) break;
      let v = i16(raw, bytePos);
      if (predictor === 2) {
        acc = ((acc + v) << 16) >> 16;
        v = acc;
      }
      if (v > 0 && v !== -32768) {
        sum += v;
        valid += 1;
      }
    }
  }
  return valid > 0 ? sum / valid : null;
}

async function fetchIsricWcsCoverageMean(
  property: 'phh2o' | 'soc' | 'nitrogen' | 'cec' | 'clay' | 'sand',
  depth: '0-5cm' | '5-15cm' | '15-30cm',
  lat: number,
  lon: number,
  halfSpan = 0.03,
): Promise<number | null> {
  const minLon = (lon - halfSpan).toFixed(4);
  const maxLon = (lon + halfSpan).toFixed(4);
  const minLat = (lat - halfSpan).toFixed(4);
  const maxLat = (lat + halfSpan).toFixed(4);
  const url =
    `https://maps.isric.org/mapserv?map=/map/${property}.map` +
    `&SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage` +
    `&COVERAGEID=${property}_${depth}_mean` +
    `&SUBSET=Long(${minLon},${maxLon})&SUBSET=Lat(${minLat},${maxLat})` +
    `&SUBSETTINGCRS=http://www.opengis.net/def/crs/EPSG/0/4326` +
    `&FORMAT=image/tiff`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Karnataka-GeoAI-GIS/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    return parseInt16GeoTiffMean(Buffer.from(arrayBuf));
  } catch {
    return null;
  }
}

async function fetchIsricDepthWeighted(
  property: 'phh2o' | 'soc' | 'nitrogen' | 'cec' | 'clay' | 'sand',
  factor: number,
  lat: number,
  lon: number,
): Promise<number | undefined> {
  const [d0, d1, d2] = await Promise.all([
    fetchIsricWcsCoverageMean(property, '0-5cm', lat, lon),
    fetchIsricWcsCoverageMean(property, '5-15cm', lat, lon),
    fetchIsricWcsCoverageMean(property, '15-30cm', lat, lon),
  ]);
  return computeSoilDepthMean(d0, d1, d2, factor);
}

async function fetchLiveIsricSoilAt(
  lat: number,
  lon: number,
): Promise<Partial<ImportedAdminMetrics> | null> {
  const [ph, soc, nitrogen, cec, clay, sand] = await Promise.all([
    fetchIsricDepthWeighted('phh2o', 10, lat, lon),
    fetchIsricDepthWeighted('soc', 10, lat, lon),
    fetchIsricDepthWeighted('nitrogen', 100, lat, lon),
    fetchIsricDepthWeighted('cec', 10, lat, lon),
    fetchIsricDepthWeighted('clay', 10, lat, lon),
    fetchIsricDepthWeighted('sand', 10, lat, lon),
  ]);

  if (ph === undefined && soc === undefined && nitrogen === undefined) {
    return null;
  }

  const fert = computeNotebookSoilFertility({ ph, soc, nitrogen, cec, clay });
  return {
    soilPh: ph,
    soilOrganicCarbon: soc,
    soilNitrogen: nitrogen,
    soilCec: cec,
    soilClay: clay,
    soilSand: sand,
    soilFertilityIndex: fert?.score,
    soilFertilityClass: fert?.classification,
  };
}

async function fetchLiveElevationAt(lat: number, lon: number): Promise<number | undefined> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return undefined;
    const json = (await res.json()) as { elevation?: number[] };
    const val = json.elevation?.[0];
    return typeof val === 'number' && Number.isFinite(val) ? Number(val.toFixed(1)) : undefined;
  } catch {
    return undefined;
  }
}

function getSafeArchiveEndDate(): string {
  // ERA5 reanalysis lags ~5 days behind real time; cap at 2026-04-01 or today - 6 days so 2026 is always authentic YTD
  const now = new Date();
  now.setUTCDate(now.getUTCDate() - 6);
  const maxDate = new Date('2026-12-31T00:00:00Z');
  const effective = now < maxDate ? now : maxDate;
  return effective.toISOString().slice(0, 10);
}

async function fetchLiveClimateSeries(
  level: 'state' | 'district' | 'taluk',
  unitId: string,
  unitName: string,
  lat: number,
  lon: number,
): Promise<ClimateSeriesResponse | null> {
  const cacheKey = `${level}:${unitId}`;
  const cached = climateCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < CLIMATE_TTL_MS) {
    return cached.data;
  }

  const endDate = getSafeArchiveEndDate();
  const url =
    `https://archive-api.open-meteo.com/v1/archive` +
    `?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&start_date=2016-01-01&end_date=${endDate}` +
    `&daily=precipitation_sum,temperature_2m_mean&timezone=Asia%2FKolkata`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Karnataka-GeoAI-GIS/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      daily?: {
        time?: string[];
        precipitation_sum?: (number | null)[];
        temperature_2m_mean?: (number | null)[];
      };
    };
    const dates = json.daily?.time ?? [];
    const precip = json.daily?.precipitation_sum ?? [];
    const temps = json.daily?.temperature_2m_mean ?? [];
    const records: AnnualClimateRecord[] = aggregateDailyClimateByYear(dates, precip, temps);
    if (records.length === 0) return null;

    const latestDate = records[records.length - 1].latestDate;
    const payload: ClimateSeriesResponse = {
      unitId,
      unitName,
      level,
      source: 'ECMWF ERA5 Historical Reanalysis Archive (via Open-Meteo)',
      latestDate,
      records,
    };
    climateCache.set(cacheKey, { data: payload, cachedAt: Date.now() });
    return payload;
  } catch {
    return null;
  }
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // 1. Backend Health & Capability Status (never exposes secret keys)
  app.get('/api/health', async (_req, res) => {
    const fastApiHealth = await tryProxyToFastApi('/api/health');
    if (fastApiHealth) {
      res.json(fastApiHealth);
      return;
    }
    res.json({
      status: 'ok',
      backend: 'express-gis-gateway',
      fastApiConnected: false,
      geeInitialized: false,
      datasets: {
        boundaries: 'geoBoundaries Open IND ADM1/ADM2/ADM3 (Real GeoJSON)',
        soil: 'ISRIC SoilGrids v2.0 WMS & OGC WCS (0–30 cm)',
        forest: 'UMD/Hansen Global Forest Change (Global Forest Watch)',
        vegetation: 'NASA GIBS MODIS MOD13Q1 (2016–2026 YTD NDVI / EVI)',
        climate: 'ECMWF ERA5 Daily Reanalysis (2016–2026 YTD)',
        environment: 'EC JRC Global Surface Water · NASA GIBS LST/IMERG · SRTM Elevation',
      },
    });
  });

  // 2. Administrative Boundaries (State, Districts, Taluks)
  app.get('/api/boundaries/:level', async (req, res) => {
    const level = req.params.level;
    if (level !== 'state' && level !== 'districts' && level !== 'taluks') {
      res.status(400).json({ error: 'Invalid boundary level. Use state, districts, or taluks.' });
      return;
    }
    const proxied = await tryProxyToFastApi(`/api/boundaries/${level}`);
    if (proxied) {
      res.json(proxied);
      return;
    }
    try {
      const geojson = loadBoundaryGeoJson(level);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(geojson);
    } catch {
      res.status(500).json({ error: `Unable to load Karnataka ${level} boundaries.` });
    }
  });

  // 2b. GeoJSON Download Endpoint (strictly allowlisted)
  app.get('/api/exports/boundaries/:level', (req, res) => {
    const level = req.params.level;
    if (level !== 'state' && level !== 'districts' && level !== 'taluks') {
      res.status(400).json({ error: 'Invalid export boundary level.' });
      return;
    }
    try {
      const geojson = loadBoundaryGeoJson(level);
      res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="karnataka_${level}_boundaries.geojson"`,
      );
      res.send(JSON.stringify(geojson));
    } catch {
      res.status(500).json({ error: 'Unable to export Karnataka GeoJSON boundaries.' });
    }
  });

  // 3. GIS Raster Layer Tile / WMS Endpoints (LULC, Forest, Soil, Vegetation, Environment, Prediction)
  app.get('/api/layers/:category/:layerId', async (req, res) => {
    const { category, layerId } = req.params;
    const allowedCategories = new Set([
      'lulc',
      'forest',
      'soil',
      'vegetation',
      'environment',
      'prediction',
      'change',
    ]);
    if (!allowedCategories.has(category)) {
      res.status(400).json({ available: false, reason: 'Unsupported GIS layer category.' });
      return;
    }

    const rawYear = Number(req.query.year ?? 2025);
    const year = Number.isFinite(rawYear) ? Math.max(2016, Math.min(2030, Math.round(rawYear))) : 2025;
    const rawMode = String(req.query.mode ?? 'present');
    const mode: ViewMode =
      rawMode === 'historical' || rawMode === 'prediction2030' ? rawMode : 'present';

    const proxied = await tryProxyToFastApi(
      `/api/layers/${encodeURIComponent(category)}/${encodeURIComponent(layerId)}?year=${year}&mode=${mode}`,
    );
    if (proxied && typeof proxied === 'object' && (proxied as { available?: boolean }).available) {
      res.json({
        ...(proxied as Record<string, unknown>),
        layerId,
        providerMode: 'fastapi-gee',
      });
      return;
    }

    const descriptor = resolvePublicRasterDescriptor(layerId, year, mode);
    res.json(descriptor);
  });

  // 4. Historical & Present Climate Time-Series (2016–2026 YTD via ERA5 Reanalysis)
  app.get('/api/climate/:level/:unitId', async (req, res) => {
    const level = req.params.level;
    const unitId = req.params.unitId;
    if (level !== 'state' && level !== 'district' && level !== 'taluk') {
      res.status(400).json({ error: 'Invalid level. Use state, district, or taluk.' });
      return;
    }

    let unitName = 'Karnataka State';
    let lat = KARNATAKA_STATE_CENTER[0];
    let lon = KARNATAKA_STATE_CENTER[1];

    if (level !== 'state') {
      const fc = loadBoundaryGeoJson(level === 'district' ? 'districts' : 'taluks');
      const feature = fc.features.find((f) => f.properties?.id === unitId);
      if (!feature || !feature.properties) {
        res.status(404).json({ error: `Administrative region '${unitId}' not found.` });
        return;
      }
      unitName = String(feature.properties.name ?? unitId);
      const center = Array.isArray(feature.properties.center)
        ? feature.properties.center
        : KARNATAKA_STATE_CENTER;
      lat = Number(center[0]);
      lon = Number(center[1]);
    }

    const series = await fetchLiveClimateSeries(level, unitId, unitName, lat, lon);
    if (!series) {
      res.status(503).json({
        error: 'ERA5 climate archive temporarily unreachable for this coordinate.',
      });
      return;
    }
    res.json(series);
  });

  // 5. Regional Geographical Statistics (District or Taluk) — Year & Mode Aware
  app.get('/api/statistics/:level/:unitId', async (req, res) => {
    const level = req.params.level;
    const unitId = req.params.unitId;
    if (level !== 'district' && level !== 'taluk') {
      res.status(400).json({ error: 'Invalid administrative level. Use district or taluk.' });
      return;
    }

    const rawYear = Number(req.query.year ?? 2025);
    const rawMode = String(req.query.mode ?? 'present');
    const mode: ViewMode =
      rawMode === 'historical' || rawMode === 'prediction2030' ? rawMode : 'present';
    const targetYear =
      mode === 'present'
        ? 2026
        : Number.isFinite(rawYear)
          ? Math.max(2016, Math.min(2025, Math.round(rawYear)))
          : 2025;

    const proxied = await tryProxyToFastApi(
      `/api/statistics/${level}/${encodeURIComponent(unitId)}?year=${targetYear}`,
    );
    if (proxied && typeof proxied === 'object' && (proxied as { geeConnected?: boolean }).geeConnected) {
      res.json(proxied);
      return;
    }

    const fc = loadBoundaryGeoJson(level === 'district' ? 'districts' : 'taluks');
    const feature = fc.features.find((f) => f.properties?.id === unitId);
    if (!feature || !feature.properties) {
      res.status(404).json({ error: `Administrative region '${unitId}' not found.` });
      return;
    }

    const props = feature.properties;
    const unitName = String(props.name ?? unitId);
    const center = Array.isArray(props.center) ? props.center : KARNATAKA_STATE_CENTER;
    const lat = Number(center[0]);
    const lon = Number(center[1]);

    const envCacheKey = `${level}:${unitId}`;
    let envEntry = baseEnvCache.get(envCacheKey);
    if (!envEntry || Date.now() - envEntry.cachedAt >= STATS_TTL_MS) {
      const [soilData, elevationM] = await Promise.all([
        fetchLiveIsricSoilAt(lat, lon),
        fetchLiveElevationAt(lat, lon),
      ]);
      envEntry = { soilData, elevationM, cachedAt: Date.now() };
      baseEnvCache.set(envCacheKey, envEntry);
    }

    const climateSeries = await fetchLiveClimateSeries(level, unitId, unitName, lat, lon);
    const yearClimate =
      climateSeries?.records.find((r) => r.year === targetYear) ??
      climateSeries?.records[climateSeries.records.length - 1];

    const dataSources: string[] = ['geoBoundaries Open IND (geodesic area)'];
    const unavailableNotes: string[] = [
      'LULC class percentages & MODIS vegetation zonal means require FastAPI + GEE or exported table_land_types.csv / Karnataka_LULC_outputs.zip.',
      'Phosphorus & Potassium are not available in ISRIC SoilGrids v2.0.',
    ];

    if (envEntry.soilData) {
      dataSources.push('ISRIC SoilGrids v2.0 OGC WCS (0–30 cm weighted mean)');
    } else {
      unavailableNotes.push('ISRIC SoilGrids sample unavailable for this coordinate.');
    }
    if (envEntry.elevationM !== undefined) {
      dataSources.push('SRTM Digital Elevation (Open-Meteo)');
    }
    if (yearClimate) {
      dataSources.push(
        yearClimate.isPartialYear
          ? `ECMWF ERA5 Climate (${yearClimate.year} YTD through ${yearClimate.latestDate}, partial year)`
          : `ECMWF ERA5 Climate (${yearClimate.year} full annual)`,
      );
    }

    const payload: ImportedAdminMetrics = {
      unitName,
      areaKm2: typeof props.area_km2 === 'number' ? props.area_km2 : undefined,
      elevationM: envEntry.elevationM,
      rainfallMm: yearClimate?.rainfallMm,
      meanTempC: yearClimate?.meanTempC,
      acquisitionDate: yearClimate?.latestDate,
      isPartialYear: yearClimate?.isPartialYear ?? mode === 'present',
      ...(envEntry.soilData ?? {}),
      sourceFile: 'Live GIS API (geoBoundaries · ISRIC SoilGrids · SRTM · ERA5)',
      dataSources,
      unavailableNotes,
    };

    res.json(payload);
  });

  // 6. Model Validation Report Endpoint (never fabricates accuracy metrics)
  app.get('/api/validation', async (_req, res) => {
    const proxied = await tryProxyToFastApi('/api/validation');
    if (proxied && typeof proxied === 'object') {
      res.json(proxied);
      return;
    }

    const unavailableReport: ValidationReport = {
      available: false,
      source: 'Karnataka_LULC_Analysis_2026_2030.ipynb (Cells 24 & 32)',
      methodSummary:
        'Cell 24 Historical Holdout (2018→2022 model predicting 2026 vs persistence baseline) & Cell 32 Spatial-Block CV (0.25° blocks, 9×9 confusion matrix: OA %, Kappa, PA %, UA %).',
      unavailableReason:
        'Model accuracy metrics are computed inside Google Earth Engine during notebook execution and are never invented. Connect your FastAPI + GEE backend or upload your exported Cell 24 / Cell 32 confusion matrix (CSV or JSON) in the Validation tab.',
    };
    res.json(unavailableReport);
  });

  // Mount Vite dev server in development or serve production build from dist/
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR);
  if (isProd) {
    app.use(express.static(DIST_DIR));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Karnataka GeoAI server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start Karnataka GeoAI server:', err);
  process.exit(1);
});
