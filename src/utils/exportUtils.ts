import { jsPDF } from 'jspdf';
import {
  AdminUnit,
  AnnualClimateRecord,
  GisLayerDefinition,
  HistoricalLulcYearRow,
  ImportedAdminMetrics,
  Prediction2030ClassRow,
  ValidationReport,
  ViewMode,
} from '../types/gis';

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function drawPolygonGeometry(
  ctx: CanvasRenderingContext2D,
  geometry: GeoJSON.Geometry,
  project: (lon: number, lat: number) => [number, number],
): void {
  const drawRings = (rings: GeoJSON.Position[][]) => {
    for (const ring of rings) {
      if (ring.length < 2) continue;
      ctx.beginPath();
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = project(ring[i][0], ring[i][1]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  };

  if (geometry.type === 'Polygon') {
    drawRings(geometry.coordinates);
  } else if (geometry.type === 'MultiPolygon') {
    for (const poly of geometry.coordinates) {
      drawRings(poly);
    }
  }
}

export interface CartographicExportOptions {
  exportMode: ViewMode;
  year: number;
  districts: AdminUnit[];
  selectedUnit: AdminUnit | null;
  activeLayers: GisLayerDefinition[];
  acquisitionSummary: string;
  selectedMetrics?: ImportedAdminMetrics;
  climateLatest?: AnnualClimateRecord;
}

/**
 * Renders a publication-ready cartographic PNG map of Karnataka using authentic GeoJSON
 * boundaries, active layer legend, provenance badge (Satellite Observation vs 2030 Model
 * Prediction), north arrow, and metric scale bar.
 */
export function renderCartographicMapPng(opts: CartographicExportOptions): {
  dataUrl: string;
  filename: string;
} {
  const width = 1600;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable.');
  }

  // 1. Background
  ctx.fillStyle = '#09121e';
  ctx.fillRect(0, 0, width, height);

  // Subtle coordinate graticule frame
  const mapX = 56;
  const mapY = 128;
  const mapW = 1040;
  const mapH = 850;

  ctx.fillStyle = '#0c1829';
  ctx.fillRect(mapX, mapY, mapW, mapH);
  ctx.strokeStyle = '#1e3a5f';
  ctx.lineWidth = 2;
  ctx.strokeRect(mapX, mapY, mapW, mapH);

  // Equirectangular projection with cosine latitude correction around 15°N
  const minLon = 73.7;
  const maxLon = 78.95;
  const minLat = 11.3;
  const maxLat = 18.7;
  const cosLat = Math.cos((15 * Math.PI) / 180);
  const geoW = (maxLon - minLon) * cosLat;
  const geoH = maxLat - minLat;
  const scale = Math.min((mapW - 80) / geoW, (mapH - 80) / geoH);
  const offsetX = mapX + (mapW - geoW * scale) / 2;
  const offsetY = mapY + (mapH - geoH * scale) / 2;

  const project = (lon: number, lat: number): [number, number] => {
    const x = offsetX + (lon - minLon) * cosLat * scale;
    const y = offsetY + (maxLat - lat) * scale;
    return [x, y];
  };

  // Graticule grid lines (1° intervals)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  ctx.font = '11px monospace';
  ctx.fillStyle = '#64748b';
  for (let lon = 74; lon <= 78; lon++) {
    const [x] = project(lon, minLat);
    ctx.beginPath();
    ctx.moveTo(x, mapY);
    ctx.lineTo(x, mapY + mapH);
    ctx.stroke();
    ctx.fillText(`${lon}°E`, x + 4, mapY + mapH - 8);
  }
  for (let lat = 12; lat <= 18; lat++) {
    const [, y] = project(minLon, lat);
    ctx.beginPath();
    ctx.moveTo(mapX, y);
    ctx.lineTo(mapX + mapW, y);
    ctx.stroke();
    ctx.fillText(`${lat}°N`, mapX + 6, y - 4);
  }

  // Draw Karnataka districts from authentic GeoJSON
  const modeAccent =
    opts.exportMode === 'prediction2030'
      ? '#f59e0b'
      : opts.exportMode === 'present'
        ? '#10b981'
        : '#38bdf8';

  for (const d of opts.districts) {
    if (!d.geometry) continue;
    const isSelected = opts.selectedUnit?.id === d.id || opts.selectedUnit?.parentDistrict === d.name;
    ctx.fillStyle = isSelected
      ? opts.exportMode === 'prediction2030'
        ? 'rgba(245, 158, 11, 0.34)'
        : 'rgba(56, 189, 248, 0.30)'
      : 'rgba(30, 58, 95, 0.42)';
    ctx.strokeStyle = isSelected ? '#facc15' : 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = isSelected ? 2.4 : 1.1;
    drawPolygonGeometry(ctx, d.geometry, project);
  }

  // Draw selected taluk geometry if taluk selected
  if (opts.selectedUnit?.level === 'taluk' && opts.selectedUnit.geometry) {
    ctx.fillStyle = 'rgba(250, 204, 21, 0.32)';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.6;
    drawPolygonGeometry(ctx, opts.selectedUnit.geometry, project);
  }

  // District labels
  ctx.font = '600 11px sans-serif';
  ctx.textAlign = 'center';
  for (const d of opts.districts) {
    const [cx, cy] = project(d.center[1], d.center[0]);
    ctx.fillStyle = opts.selectedUnit?.name === d.name ? '#fef08a' : '#cbd5e1';
    ctx.fillText(d.name, cx, cy);
  }
  ctx.textAlign = 'left';

  // Header bar
  ctx.fillStyle = '#0f1d32';
  ctx.fillRect(0, 0, width, 102);
  ctx.fillStyle = modeAccent;
  ctx.fillRect(0, 99, width, 3);

  const modeTitle =
    opts.exportMode === 'prediction2030'
      ? 'GEOAI 2030 PREDICTED LULC MAP (MODEL PROJECTION)'
      : opts.exportMode === 'present'
        ? 'PRESENT LAND MONITORING MAP — 2026 YEAR-TO-DATE (PARTIAL YEAR)'
        : `HISTORICAL LAND ANALYSIS MAP — ${opts.year} OBSERVATION`;

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 24px sans-serif';
  ctx.fillText('KARNATAKA GEOAI — LAND INTELLIGENCE SYSTEM', 56, 44);
  ctx.fillStyle = modeAccent;
  ctx.font = '600 15px sans-serif';
  ctx.fillText(modeTitle, 56, 74);

  // Provenance pill in header
  const badgeText =
    opts.exportMode === 'prediction2030'
      ? 'MODEL PREDICTION · RF + MARKOV (2030)'
      : opts.exportMode === 'present'
        ? 'SATELLITE OBSERVATION · 2026 PARTIAL YTD'
        : `SATELLITE OBSERVATION · ${opts.year}`;
  ctx.font = '700 13px monospace';
  const badgeW = ctx.measureText(badgeText).width + 32;
  ctx.fillStyle =
    opts.exportMode === 'prediction2030'
      ? 'rgba(245, 158, 11, 0.2)'
      : 'rgba(16, 185, 129, 0.18)';
  ctx.fillRect(width - 56 - badgeW, 30, badgeW, 34);
  ctx.strokeStyle = modeAccent;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(width - 56 - badgeW, 30, badgeW, 34);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(badgeText, width - 56 - badgeW + 16, 52);

  // Right Info & Legend Column
  const panelX = 1126;
  const panelW = 418;
  ctx.fillStyle = '#0f1d32';
  ctx.fillRect(panelX, mapY, panelW, mapH);
  ctx.strokeStyle = '#1e3a5f';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(panelX, mapY, panelW, mapH);

  let curY = mapY + 34;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 12px sans-serif';
  ctx.fillText('CARTOGRAPHIC METADATA', panelX + 22, curY);
  curY += 26;

  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 15px sans-serif';
  ctx.fillText(
    opts.selectedUnit
      ? `${opts.selectedUnit.name} (${opts.selectedUnit.level.toUpperCase()})`
      : 'Karnataka State (30 Districts · 228 Taluks)',
    panelX + 22,
    curY,
  );
  curY += 24;

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '13px sans-serif';
  const metaLines = [
    `Reference Area: ${
      opts.selectedUnit?.areaKm2
        ? `${opts.selectedUnit.areaKm2.toLocaleString()} km²`
        : '191,791 km² (State)'
    }`,
    `Acquisition / Basis: ${opts.acquisitionSummary}`,
    `Projection: EPSG:4326 (WGS 84)`,
    `Generated: ${new Date().toISOString().slice(0, 10)}`,
  ];
  for (const line of metaLines) {
    ctx.fillText(line.slice(0, 52), panelX + 22, curY);
    curY += 22;
  }

  // Selected Region Metrics
  if (opts.selectedMetrics) {
    curY += 14;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px sans-serif';
    ctx.fillText('OBSERVED REGIONAL METRICS', panelX + 22, curY);
    curY += 24;

    const m = opts.selectedMetrics;
    const metricRows: [string, string][] = [
      ['SRTM Elevation', m.elevationM !== undefined ? `${m.elevationM} m` : 'Pending'],
      [
        opts.exportMode === 'present' ? 'Rainfall (2026 YTD)' : 'Annual Rainfall',
        m.rainfallMm !== undefined ? `${m.rainfallMm.toLocaleString()} mm` : 'Pending',
      ],
      ['Mean Temp (ERA5)', m.meanTempC !== undefined ? `${m.meanTempC} °C` : 'Pending'],
      ['Soil pH (0–30 cm)', m.soilPh !== undefined ? `${m.soilPh}` : 'Pending'],
      ['Soil Organic Carbon', m.soilOrganicCarbon !== undefined ? `${m.soilOrganicCarbon} g/kg` : 'Pending'],
      [
        'Soil Fertility Index',
        m.soilFertilityIndex !== undefined
          ? `${m.soilFertilityIndex} (${m.soilFertilityClass ?? ''})`
          : 'Pending',
      ],
      ['Forest Cover', m.forestPct !== undefined ? `${m.forestPct}%` : 'Awaiting GEE/CSV'],
      ['Agriculture Cover', m.agriculturePct !== undefined ? `${m.agriculturePct}%` : 'Awaiting GEE/CSV'],
    ];

    for (const [k, v] of metricRows) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px sans-serif';
      ctx.fillText(k, panelX + 22, curY);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 12px monospace';
      ctx.fillText(v, panelX + 190, curY);
      curY += 22;
    }
  }

  // Active Layers Legend
  curY += 18;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 12px sans-serif';
  ctx.fillText('ACTIVE GIS LAYERS & SYMBOLOGY', panelX + 22, curY);
  curY += 22;

  const layersToDraw = opts.activeLayers.slice(0, 7);
  if (layersToDraw.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '12px sans-serif';
    ctx.fillText('Administrative Boundaries Only', panelX + 22, curY);
  } else {
    for (const layer of layersToDraw) {
      ctx.fillStyle = layer.swatchColor;
      ctx.fillRect(panelX + 22, curY - 11, 14, 14);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.strokeRect(panelX + 22, curY - 11, 14, 14);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 12px sans-serif';
      ctx.fillText(layer.name, panelX + 44, curY);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px sans-serif';
      ctx.fillText(layer.datasetSource.slice(0, 48), panelX + 44, curY + 15);
      curY += 36;
    }
  }

  // North Arrow inside map frame (top right)
  const naX = mapX + mapW - 44;
  const naY = mapY + 56;
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(naX, naY - 22);
  ctx.lineTo(naX - 10, naY + 8);
  ctx.lineTo(naX, naY + 2);
  ctx.lineTo(naX + 10, naY + 8);
  ctx.closePath();
  ctx.fill();
  ctx.font = '700 13px sans-serif';
  ctx.fillText('N', naX - 5, naY - 28);

  // Metric Scale Bar (100 km ≈ 0.9° longitude at 15°N)
  const sbX = mapX + 26;
  const sbY = mapY + mapH - 32;
  const km100Px = 0.9 * cosLat * scale;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(sbX, sbY, km100Px / 2, 6);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(sbX + km100Px / 2, sbY, km100Px / 2, 6);
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(sbX, sbY, km100Px, 6);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '11px monospace';
  ctx.fillText('0', sbX, sbY - 5);
  ctx.fillText('50', sbX + km100Px / 2 - 8, sbY - 5);
  ctx.fillText('100 km', sbX + km100Px - 14, sbY - 5);

  // Footer
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px sans-serif';
  ctx.fillText(
    'Source: Karnataka_LULC_Analysis_2026_2030.ipynb · geoBoundaries IND · ISRIC SoilGrids · NASA GIBS · UMD Hansen · ECMWF ERA5',
    56,
    height - 32,
  );

  const suffix =
    opts.exportMode === 'prediction2030'
      ? 'prediction_2030'
      : opts.exportMode === 'present'
        ? 'present_2026_ytd'
        : `historical_${opts.year}`;

  return {
    dataUrl: canvas.toDataURL('image/png'),
    filename: `karnataka_geoai_${suffix}.png`,
  };
}

export interface PdfReportOptions {
  mode: ViewMode;
  year: number;
  selectedUnit: AdminUnit | null;
  selectedMetrics?: ImportedAdminMetrics;
  climateRecords: AnnualClimateRecord[];
  historyLulc: HistoricalLulcYearRow[];
  prediction2030: Prediction2030ClassRow[];
  validationReport: ValidationReport | null;
  mapPngDataUrl: string;
}

/**
 * Generates an authentic PDF geographical intelligence report via jsPDF without any
 * fabricated numbers or unsafe HTML injection.
 */
export function exportGeographicalPdfReport(opts: PdfReportOptions): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(11, 20, 38);
  doc.rect(0, 0, pageW, 30, 'F');
  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('KARNATAKA GEOAI — LAND INTELLIGENCE REPORT', 14, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  const modeLabel =
    opts.mode === 'prediction2030'
      ? 'Mode: 2030 Future Prediction (Random Forest / Markov Model Projection)'
      : opts.mode === 'present'
        ? 'Mode: Present Land Monitoring — 2026 Year-to-Date (Partial-Year Observations)'
        : `Mode: Historical Land Analysis (${opts.year})`;
  doc.text(modeLabel, 14, 21);
  doc.text(`Generated: ${new Date().toISOString().slice(0, 10)}`, pageW - 52, 21);

  let y = 38;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(
    opts.selectedUnit
      ? `Selected Region: ${opts.selectedUnit.name} (${opts.selectedUnit.level.toUpperCase()})`
      : 'Study Area: Karnataka State (30 Districts · 228 Taluks)',
    14,
    y,
  );
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  if (opts.mode === 'present') {
    doc.text(
      'Data Integrity Notice: 2026 satellite and climate readings are partial-year (year-to-date) and not a completed annual dataset.',
      14,
      y,
      { maxWidth: pageW - 28 },
    );
    y += 9;
  } else if (opts.mode === 'prediction2030') {
    doc.text(
      'Forecast Notice: 2030 land-use values are machine-learning model projections (Random Forest + Markov Chain), distinct from actual observations.',
      14,
      y,
      { maxWidth: pageW - 28 },
    );
    y += 9;
  }

  // Embed cartographic map snapshot
  try {
    doc.addImage(opts.mapPngDataUrl, 'PNG', 14, y, pageW - 28, 120);
    y += 126;
  } catch {
    y += 4;
  }

  // Live Regional Parameters Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Regional Geographical & Soil Parameters', 14, y);
  y += 6;

  const m = opts.selectedMetrics;
  const rows: [string, string][] = [
    [
      'Geographical Area',
      opts.selectedUnit?.areaKm2 ? `${opts.selectedUnit.areaKm2.toLocaleString()} km²` : '191,791 km² (Karnataka)',
    ],
    ['SRTM Elevation', m?.elevationM !== undefined ? `${m.elevationM} m` : 'Select district/taluk'],
    [
      'ERA5 Rainfall',
      m?.rainfallMm !== undefined
        ? `${m.rainfallMm.toLocaleString()} mm (${m.isPartialYear ? '2026 YTD' : opts.year})`
        : 'See climate table',
    ],
    ['ERA5 Mean Temp', m?.meanTempC !== undefined ? `${m.meanTempC} °C` : 'See climate table'],
    ['Soil pH (0–30 cm)', m?.soilPh !== undefined ? `${m.soilPh}` : 'Pending sample'],
    [
      'Soil Organic Carbon',
      m?.soilOrganicCarbon !== undefined ? `${m.soilOrganicCarbon} g/kg` : 'Pending sample',
    ],
    [
      'Soil Nitrogen',
      m?.soilNitrogen !== undefined ? `${m.soilNitrogen} g/kg` : 'Pending sample',
    ],
    [
      'Soil Fertility Index',
      m?.soilFertilityIndex !== undefined
        ? `${m.soilFertilityIndex} (${m.soilFertilityClass ?? ''})`
        : 'Pending sample',
    ],
    ['Forest Coverage', m?.forestPct !== undefined ? `${m.forestPct}%` : 'Awaiting GEE/CSV'],
    ['Agricultural Coverage', m?.agriculturePct !== undefined ? `${m.agriculturePct}%` : 'Awaiting GEE/CSV'],
    ['Urban / Built-up', m?.urbanPct !== undefined ? `${m.urbanPct}%` : 'Awaiting GEE/CSV'],
    ['Water Bodies', m?.waterPct !== undefined ? `${m.waterPct}%` : 'Awaiting GEE/CSV'],
  ];

  doc.setFontSize(8.8);
  for (let i = 0; i < rows.length; i += 2) {
    const left = rows[i];
    const right = rows[i + 1];
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(`${left[0]}:`, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(left[1], 52, y);
    if (right) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text(`${right[0]}:`, 110, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(right[1], 148, y);
    }
    y += 5.5;
  }

  // Page 2: Climate Archive, 2030 Predictions, & Model Validation
  doc.addPage();
  y = 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Historical & Present Climate Archive (ECMWF ERA5, 2016–2026 YTD)', 14, y);
  y += 7;

  if (opts.climateRecords.length > 0) {
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Year', 14, y);
    doc.text('Rainfall (mm)', 38, y);
    doc.text('Mean Temp (°C)', 74, y);
    doc.text('Observed Days', 112, y);
    doc.text('Latest Date / Status', 146, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    for (const r of opts.climateRecords) {
      doc.text(String(r.year), 14, y);
      doc.text(r.rainfallMm.toLocaleString(), 38, y);
      doc.text(r.meanTempC.toFixed(2), 74, y);
      doc.text(String(r.daysObserved), 112, y);
      doc.text(
        r.isPartialYear ? `${r.latestDate} (Partial YTD)` : `${r.latestDate} (Full Year)`,
        146,
        y,
      );
      y += 5;
    }
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Climate archive data not yet loaded.', 14, y);
    y += 6;
  }

  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('3. 2030 Machine-Learning Prediction Summary (Notebook Cell 27)', 14, y);
  y += 7;

  if (opts.prediction2030.length > 0) {
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Class', 14, y);
    doc.text('Actual 2026 (km²)', 62, y);
    doc.text('Linear Trend 2030', 100, y);
    doc.text('Markov 2030', 136, y);
    doc.text('RF Map 2030', 168, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    for (const row of opts.prediction2030) {
      doc.text(row.className, 14, y);
      doc.text(row.actual2026Km2.toLocaleString(), 62, y);
      doc.text(row.trend2030Km2 !== undefined ? row.trend2030Km2.toLocaleString() : '—', 100, y);
      doc.text(row.markov2030Km2 !== undefined ? row.markov2030Km2.toLocaleString() : '—', 136, y);
      doc.text(row.rfMap2030Km2 !== undefined ? row.rfMap2030Km2.toLocaleString() : '—', 168, y);
      y += 5;
    }
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      'Awaiting notebook export table_prediction_2030.csv (from Karnataka_LULC_outputs.zip, Cell 36).',
      14,
      y,
      { maxWidth: pageW - 28 },
    );
    y += 7;
  }

  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('4. Model Validation & Accuracy Assessment (Notebook Cells 24 & 32)', 14, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);

  if (opts.validationReport?.available) {
    const vr = opts.validationReport;
    doc.text(`Method: ${vr.methodSummary}`, 14, y, { maxWidth: pageW - 28 });
    y += 6;
    if (vr.overallAccuracyPct !== undefined) {
      doc.text(
        `Overall Accuracy (OA): ${vr.overallAccuracyPct}%  |  Cohen's Kappa: ${vr.kappa ?? '—'}  |  Reference Points: ${vr.totalReferencePoints ?? '—'}`,
        14,
        y,
      );
      y += 6;
    }
    if (vr.holdout2026AccuracyPct !== undefined) {
      doc.text(
        `2018→2022 Holdout Forecast for 2026: ${vr.holdout2026AccuracyPct}% vs Persistence Baseline: ${vr.persistenceBaselinePct ?? '—'}%`,
        14,
        y,
      );
      y += 6;
    }
  } else {
    doc.text(
      'Model accuracy metrics are never fabricated. Upload your Cell 24 / Cell 32 confusion matrix or connect FastAPI + GEE to populate OA %, Kappa, PA %, and UA %.',
      14,
      y,
      { maxWidth: pageW - 28 },
    );
  }

  const filename = `karnataka_geoai_report_${
    opts.selectedUnit ? opts.selectedUnit.name.toLowerCase().replace(/\s+/g, '_') : 'state'
  }_${opts.mode === 'prediction2030' ? '2030' : opts.mode === 'present' ? '2026_ytd' : opts.year}.pdf`;

  doc.save(filename);
  return filename;
}
