import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNotebookSoilFertility,
  computeSoilDepthMean,
  formatCoordinate,
  geojsonToAdminUnits,
  isValidTileUrlTemplate,
  mergeImportedMetrics,
  normalizeAdminKey,
  parseCoordinateQuery,
  parseNotebookCsvMetrics,
  reorderLayerList,
  resolvePublicRasterDescriptor,
  searchLocations,
  stepTimelineYear,
} from './gisLogic';
import { KARNATAKA_DISTRICTS, KARNATAKA_TALUKS } from '../data/karnatakaLocations';
import { GIS_LAYERS, LAYER_CATEGORIES } from '../data/layers';

test('all 31 Karnataka districts and taluks produce valid schematic polygons', () => {
  assert.equal(KARNATAKA_DISTRICTS.length, 31);
  for (const dist of KARNATAKA_DISTRICTS) {
    assert.ok(dist.polygon.length >= 3, `Expected valid polygon for ${dist.name}`);
  }
  assert.ok(KARNATAKA_TALUKS.length >= 90);
  for (const taluk of KARNATAKA_TALUKS) {
    assert.ok(taluk.polygon.length >= 3, `Expected valid polygon for taluk ${taluk.name}`);
  }
});

test('all 6 layer categories and 30 requested GIS layers are registered', () => {
  assert.equal(LAYER_CATEGORIES.length, 6);
  assert.equal(GIS_LAYERS.length, 30);
  const byCategory = LAYER_CATEGORIES.map((c) => ({
    id: c.id,
    count: GIS_LAYERS.filter((l) => l.category === c.id).length,
  }));
  assert.deepEqual(byCategory, [
    { id: 'lulc', count: 8 },
    { id: 'soil', count: 6 },
    { id: 'forest', count: 4 },
    { id: 'vegetation', count: 3 },
    { id: 'environment', count: 5 },
    { id: 'prediction', count: 4 },
  ]);
});

test('location search matches districts, taluks, and raw coordinates', () => {
  const mysuruResults = searchLocations('Mysuru', KARNATAKA_DISTRICTS, KARNATAKA_TALUKS);
  assert.equal(mysuruResults[0].name, 'Mysuru');
  assert.equal(mysuruResults[0].level, 'district');

  const talukResults = searchLocations('Sringeri', KARNATAKA_DISTRICTS, KARNATAKA_TALUKS);
  assert.equal(talukResults[0].name, 'Sringeri');
  assert.equal(talukResults[0].level, 'taluk');

  const coordResults = searchLocations('12.9716, 77.5946', KARNATAKA_DISTRICTS, KARNATAKA_TALUKS);
  assert.equal(coordResults[0].level, 'coordinate');
  assert.deepEqual(coordResults[0].center, [12.9716, 77.5946]);
});

test('coordinate formatting and parsing handle edge cases', () => {
  assert.equal(formatCoordinate(15.0, 76.2, 2), '15.00° N, 76.20° E');
  assert.deepEqual(parseCoordinateQuery('13.341 74.742'), [13.341, 74.742]);
  assert.equal(parseCoordinateQuery('95.0, 77.0'), null);
  assert.equal(parseCoordinateQuery('Bengaluru'), null);
});

test('timeline year stepping clamps and wraps cleanly across 2016–2025', () => {
  assert.equal(stepTimelineYear(2016, -1), 2016);
  assert.equal(stepTimelineYear(2025, 1), 2025);
  assert.equal(stepTimelineYear(2025, 1, 2016, 2025, true), 2016);
  assert.equal(stepTimelineYear(2020, 1), 2021);
});

test('notebook CSV parser reads real exported metrics without fabricating missing fields', () => {
  const sampleCsv = [
    'zid,name,area_km2,Tree cover,Cropland,Built-up,Water',
    '1,Kodagu,4102.3,68.4,19.1,2.4,0.8',
  ].join('\n');

  const parsed = parseNotebookCsvMetrics(sampleCsv, 'table_land_types.csv');
  const kodagu = parsed[normalizeAdminKey('Kodagu')];
  assert.ok(kodagu);
  assert.equal(kodagu.areaKm2, 4102.3);
  assert.equal(kodagu.forestPct, 68.4);
  assert.equal(kodagu.agriculturePct, 19.1);
  assert.equal(kodagu.soilPh, undefined);

  const soilCsv = ['zid,name,phh2o,soc,fertility', '1,Kodagu,5.8,24.2,0.72'].join('\n');
  const merged = mergeImportedMetrics(parsed, parseNotebookCsvMetrics(soilCsv, 'table_soil_fertility.csv'));
  assert.equal(merged[normalizeAdminKey('Kodagu')].forestPct, 68.4);
  assert.equal(merged[normalizeAdminKey('Kodagu')].soilPh, 5.8);
  assert.equal(merged[normalizeAdminKey('Kodagu')].soilFertilityIndex, 0.72);
});

test('XYZ raster tile URL validator accepts standard tile templates only', () => {
  assert.equal(
    isValidTileUrlTemplate('https://earthengine.googleapis.com/v1/projects/p/maps/m/tiles/{z}/{x}/{y}'),
    true,
  );
  assert.equal(isValidTileUrlTemplate('https://example.com/no-placeholders.png'), false);
  assert.equal(isValidTileUrlTemplate('javascript:alert(1)/{z}/{x}/{y}'), false);
});

test('reorderLayerList moves layers up and down in z-order stack and respects boundaries', () => {
  const stack = [
    { layerId: 'soil-ph', opacity: 0.8, visible: true },
    { layerId: 'forest-loss', opacity: 0.7, visible: true },
    { layerId: 'veg-ndvi', opacity: 0.6, visible: true },
  ];

  // Moving soil-ph "up" moves it toward the top (higher array index)
  const movedUp = reorderLayerList(stack, 'soil-ph', 'up');
  assert.deepEqual(
    movedUp.map((l) => l.layerId),
    ['forest-loss', 'soil-ph', 'veg-ndvi'],
  );

  // Moving veg-ndvi "down" moves it toward the bottom (lower array index)
  const movedDown = reorderLayerList(stack, 'veg-ndvi', 'down');
  assert.deepEqual(
    movedDown.map((l) => l.layerId),
    ['soil-ph', 'veg-ndvi', 'forest-loss'],
  );

  // Boundary no-ops
  assert.deepEqual(reorderLayerList(stack, 'veg-ndvi', 'up'), stack);
  assert.deepEqual(reorderLayerList(stack, 'soil-ph', 'down'), stack);
});

test('computeSoilDepthMean and computeNotebookSoilFertility implement exact Part 4 notebook formulas', () => {
  // Exact 0–30 cm weighted mean: (60*5 + 62*10 + 64*15) / 30 / 10 = 6.267 pH
  const ph = computeSoilDepthMean(60, 62, 64, 10);
  assert.equal(ph, 6.267);
  assert.equal(computeSoilDepthMean(null, null, null, 10), undefined);

  // High fertility profile (optimal pH 6.8, rich SOC 25, N 2.5, CEC 40, loam clay 30%)
  const highFert = computeNotebookSoilFertility({
    ph: 6.8,
    soc: 25,
    nitrogen: 2.5,
    cec: 40,
    clay: 30,
  });
  assert.ok(highFert);
  assert.equal(highFert.score, 1);
  assert.equal(highFert.classification, 'High');

  // Low fertility profile
  const lowFert = computeNotebookSoilFertility({
    ph: 5.0,
    soc: 5,
    nitrogen: 0.5,
    cec: 10,
    clay: 5,
  });
  assert.ok(lowFert);
  assert.equal(lowFert.score, 0);
  assert.equal(lowFert.classification, 'Low');

  // Missing required parameter returns undefined (never fabricates)
  assert.equal(
    computeNotebookSoilFertility({ ph: 6.5, soc: 15, nitrogen: 1.2, cec: 20 }),
    undefined,
  );
});

test('geojsonToAdminUnits converts official GeoJSON FeatureCollection into AdminUnit records', () => {
  const fc: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          id: 'dist-kodagu',
          name: 'Kodagu',
          level: 'district',
          division: 'Mysuru',
          area_km2: 4102.3,
          center: [12.3375, 75.8069],
          bounds: [
            [11.9, 75.3],
            [12.8, 76.2],
          ],
        },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [75.3, 11.9],
              [76.2, 11.9],
              [76.2, 12.8],
              [75.3, 12.8],
              [75.3, 11.9],
            ],
          ],
        },
      },
    ],
  };

  const units = geojsonToAdminUnits(fc, 'district');
  assert.equal(units.length, 1);
  assert.equal(units[0].id, 'dist-kodagu');
  assert.equal(units[0].name, 'Kodagu');
  assert.equal(units[0].areaKm2, 4102.3);
  assert.deepEqual(units[0].center, [12.3375, 75.8069]);
  assert.ok(units[0].geometry);
});

test('resolvePublicRasterDescriptor returns verified scientific WMS/XYZ endpoints and honest unavailable statuses', () => {
  const soilPh = resolvePublicRasterDescriptor('soil-ph', 2025, 'present');
  assert.equal(soilPh.available, true);
  assert.equal(soilPh.protocol, 'wms');
  assert.equal(soilPh.wmsParams?.layers, 'phh2o_0-5cm_mean');

  const forestLoss = resolvePublicRasterDescriptor('forest-loss', 2022, 'historical');
  assert.equal(forestLoss.available, true);
  assert.equal(forestLoss.protocol, 'xyz');
  assert.ok(forestLoss.tileUrl?.includes('umd_tree_cover_loss'));

  const ndvi = resolvePublicRasterDescriptor('veg-ndvi', 2021, 'historical');
  assert.equal(ndvi.available, true);
  assert.ok(ndvi.tileUrl?.includes('2021-02-02'));
  assert.equal(ndvi.observationType, 'satellite-observation');
  assert.equal(ndvi.isPartialYear, false);

  // Present 2026 must explicitly report verified acquisition date and partial-year flag
  const ndvi2026 = resolvePublicRasterDescriptor('veg-ndvi', 2026, 'present');
  assert.equal(ndvi2026.available, true);
  assert.equal(ndvi2026.acquisitionDate, '2026-03-06');
  assert.equal(ndvi2026.isPartialYear, true);
  assert.equal(ndvi2026.observationType, 'satellite-observation');

  // 2030 predictions must explicitly be marked as model-prediction
  const pred2030 = resolvePublicRasterDescriptor('pred-lulc-2030', 2030, 'prediction2030');
  assert.equal(pred2030.available, false);
  assert.equal(pred2030.observationType, 'model-prediction');

  // Missing datasets must strictly return available: false with an explanation
  for (const unavailableId of [
    'soil-phosphorus',
    'soil-potassium',
    'soil-fertility-index',
    'veg-savi',
    'pred-lulc-2030',
    'pred-urban-expansion',
  ]) {
    const res = resolvePublicRasterDescriptor(unavailableId, 2025, 'present');
    assert.equal(res.available, false, `Expected ${unavailableId} to be unavailable without GEE/CSV`);
    assert.equal(res.protocol, 'unavailable');
    assert.ok(res.reason && res.reason.length > 10);
  }
});

test('aggregateDailyClimateByYear computes annual sums/means and flags 2026 as partial year', async () => {
  const { aggregateDailyClimateByYear } = await import('./gisLogic');
  const dates: string[] = [];
  const precip: number[] = [];
  const temps: number[] = [];

  // Full 365 days for 2025
  for (let d = 0; d < 365; d++) {
    const dt = new Date(Date.UTC(2025, 0, 1 + d)).toISOString().slice(0, 10);
    dates.push(dt);
    precip.push(3.0);
    temps.push(25.0);
  }
  // Partial 60 days for 2026 YTD
  for (let d = 0; d < 60; d++) {
    const dt = new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10);
    dates.push(dt);
    precip.push(1.5);
    temps.push(24.0);
  }

  const records = aggregateDailyClimateByYear(dates, precip, temps);
  assert.equal(records.length, 2);
  assert.equal(records[0].year, 2025);
  assert.equal(records[0].rainfallMm, 1095);
  assert.equal(records[0].meanTempC, 25);
  assert.equal(records[0].isPartialYear, false);

  assert.equal(records[1].year, 2026);
  assert.equal(records[1].rainfallMm, 90);
  assert.equal(records[1].daysObserved, 60);
  assert.equal(records[1].isPartialYear, true);
});

test('Colab CSV parsers, Cell 23 OLS trend & Markov projection, and historical change summary work accurately', async () => {
  const {
    parseHistoryLulcCsv,
    parsePrediction2030Csv,
    parseDistrict2030Csv,
    computeHistoricalChangeSummary,
    computeLinearTrend2030,
    computeMarkovProjection,
    generateDistrictStatsCsv,
  } = await import('./gisLogic');

  const histCsv = [
    'Year,Water,Trees,Grass,Flooded vegetation,Crops,Shrub and scrub,Built-up,Bare,Snow and ice',
    '2016,4000,45000,12000,500,98000,15000,10000,7000,0',
    '2020,4100,44000,11800,500,97500,14800,12000,6800,0',
    '2025,4200,43000,11500,500,96500,14500,14800,6500,0',
  ].join('\n');

  const histRows = parseHistoryLulcCsv(histCsv);
  assert.equal(histRows.length, 3);
  assert.equal(histRows[0].year, 2016);
  assert.equal(histRows[2].builtUpKm2, 14800);

  const change = computeHistoricalChangeSummary(histRows, 2016, 2025);
  const forestChange = change.find((c) => c.id === 'forest');
  const urbanChange = change.find((c) => c.id === 'urban');
  assert.ok(forestChange && urbanChange);
  assert.equal(forestChange.deltaKm2, -2000);
  assert.equal(urbanChange.deltaKm2, 4800);

  // OLS Linear Trend to 2030 conserves total area
  const trend2030 = computeLinearTrend2030(histRows, 2030);
  assert.equal(trend2030.length, 9);
  const trendSum = trend2030.reduce((acc, r) => acc + (r.trend2030Km2 ?? 0), 0);
  assert.ok(Math.abs(trendSum - histRows[2].totalKm2) < 5);

  // Markov single step v @ P
  const nextAreas = computeMarkovProjection(
    [100, 200],
    [
      [0.9, 0.1],
      [0.05, 0.95],
    ],
  );
  assert.deepEqual(nextAreas, [100, 200]);

  const predCsv = [
    'Class,Actual_2026,Trend_2030,Markov_2030,RF_map_2030',
    'Trees,43000,41800,42100,41950',
    'Built-up,15200,17500,16900,17200',
  ].join('\n');
  const predRows = parsePrediction2030Csv(predCsv);
  assert.equal(predRows.length, 2);
  assert.equal(predRows[1].rfMap2030Km2, 17200);

  const distCsv = [
    'zid,name,Trees 2026 %,Crops 2026 %,Built 2026 %,Trees 2030 %,Crops 2030 %,Built 2030 %',
    '1,Kodagu,67.2,21.5,3.1,65.8,21.9,4.2',
  ].join('\n');
  const distRows = parseDistrict2030Csv(distCsv);
  assert.equal(distRows.length, 1);
  assert.equal(distRows[0].built2030Pct, 4.2);

  const exportedCsv = generateDistrictStatsCsv(
    KARNATAKA_DISTRICTS.slice(0, 2),
    {},
    distRows,
    2025,
    'historical',
  );
  assert.ok(exportedCsv.includes('Region_ID,Region_Name'));
  assert.equal(exportedCsv.split('\n').length, 3);
});

test('computeAccuracyFromConfusionMatrix and parseValidationInput compute exact OA, Kappa, PA, and UA', async () => {
  const { computeAccuracyFromConfusionMatrix, parseValidationInput } = await import('./gisLogic');

  // 3x3 matrix: diagonal 85 / 100 => OA = 85.00%
  const matrix = [
    [30, 3, 2],
    [4, 25, 1],
    [1, 4, 30],
  ];
  const names = ['Trees', 'Crops', 'Built-up'];
  const res = computeAccuracyFromConfusionMatrix(matrix, names);
  assert.equal(res.overallAccuracyPct, 85);
  assert.equal(res.totalReferencePoints, 100);
  assert.ok(res.kappa > 0.75 && res.kappa < 0.8);
  assert.equal(res.perClass[0].className, 'Trees');
  assert.equal(res.perClass[0].referencePoints, 35);

  const jsonReport = parseValidationInput(
    JSON.stringify({
      classNames: names,
      matrix,
      holdout2026AccuracyPct: 86.4,
      persistenceBaselinePct: 84.1,
    }),
    'cell32_validation.json',
  );
  assert.ok(jsonReport && jsonReport.available);
  assert.equal(jsonReport.overallAccuracyPct, 85);
  assert.equal(jsonReport.holdoutGainPct, 2.3);
});


