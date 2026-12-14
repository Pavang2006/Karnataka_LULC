import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Calendar,
  Crosshair,
  Database,
  Loader2,
  MapPin,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { LULC_SCHEMA_CLASSES } from '../data/layers';
import {
  AdminUnit,
  AnnualClimateRecord,
  ComparePresetId,
  District2030ComparisonRow,
  ImportedAdminMetrics,
  ViewMode,
} from '../types/gis';
import { formatCoordinate, normalizeAdminKey } from '../utils/gisLogic';

interface RightInfoPanelProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  selectedUnit: AdminUnit | null;
  onClearSelection: () => void;
  onFocusUnit: (unit: AdminUnit) => void;
  metrics?: ImportedAdminMetrics;
  loadingMetrics: boolean;
  districtCount: number;
  stateAreaKm2?: number;
  viewMode: ViewMode;
  selectedYear: number;
  climateRecords: AnnualClimateRecord[];
  district2030Rows: District2030ComparisonRow[];
  onOpenDataConnector: () => void;
  onOpenAnalytics: (tab?: 'historical' | 'prediction' | 'validation') => void;
  onQuickCompare: (preset: ComparePresetId) => void;
  quickDistricts: AdminUnit[];
  onSelectUnit: (unit: AdminUnit) => void;
}

const BAR_CHART_MARGIN = { top: 4, right: 12, left: 4, bottom: 4 };
const X_AXIS_DOMAIN: [number, number] = [0, 100];
const X_AXIS_TICK = { fill: '#94a3b8', fontSize: 10, fontFamily: 'IBM Plex Mono' };
const X_AXIS_LINE = { stroke: '#334155' };
const Y_AXIS_TICK = { fill: '#cbd5e1', fontSize: 10 };
const TOOLTIP_CURSOR = { fill: 'rgba(148, 163, 184, 0.08)' };
const TOOLTIP_CONTENT_STYLE = {
  backgroundColor: '#0b1426',
  borderColor: '#334155',
  borderRadius: '6px',
  fontSize: '11px',
  color: '#f1f5f9',
};
const formatPercentTick = (v: number) => `${v}%`;
const formatLulcTooltip = (
  val: unknown,
  _name: unknown,
  props: { payload?: { hasData?: boolean } },
) =>
  props?.payload?.hasData
    ? [`${val}%`, 'Area share']
    : ['Requires FastAPI + GEE or table_land_types.csv', 'Status'];

interface MetricRowProps {
  label: string;
  value?: number;
  unit: string;
  source: string;
  decimals?: number;
  suffixTag?: string;
  unavailableLabel?: string;
}

const MetricCardRow: React.FC<MetricRowProps> = ({
  label,
  value,
  unit,
  source,
  decimals = 1,
  suffixTag,
  unavailableLabel,
}) => {
  const hasValue = value !== undefined && Number.isFinite(value);

  return (
    <div className="py-2.5 flex items-baseline justify-between gap-3 border-b border-slate-800/70 last:border-b-0">
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-200">{label}</div>
        <div className="text-[10px] text-slate-500 truncate mt-0.5">{source}</div>
      </div>
      <div className="text-right shrink-0">
        {hasValue ? (
          <span className="font-mono-tabular text-sm font-semibold text-white">
            {value.toLocaleString(undefined, {
              minimumFractionDigits: decimals,
              maximumFractionDigits: decimals,
            })}
            <span className="text-[11px] font-normal text-slate-400 ml-1">{unit}</span>
            {suffixTag && (
              <span className="text-[10px] font-sans font-medium text-sky-300 ml-1.5">
                {suffixTag}
              </span>
            )}
          </span>
        ) : (
          <span
            className="font-mono-tabular text-[11px] text-slate-400"
            title={unavailableLabel ?? 'Dataset requires FastAPI + GEE backend or CSV export'}
          >
            {unavailableLabel ?? `Unavailable (${unit})`}
          </span>
        )}
      </div>
    </div>
  );
};

export const RightInfoPanel: React.FC<RightInfoPanelProps> = ({
  isOpen,
  onCloseMobile,
  selectedUnit,
  onClearSelection,
  onFocusUnit,
  metrics,
  loadingMetrics,
  districtCount,
  stateAreaKm2,
  viewMode,
  selectedYear,
  climateRecords,
  district2030Rows,
  onOpenDataConnector,
  onOpenAnalytics,
  onQuickCompare,
  quickDistricts,
  onSelectUnit,
}) => {
  const lulcChartData = useMemo(
    () =>
      LULC_SCHEMA_CLASSES.map((cls) => {
        const raw = metrics ? metrics[cls.key] : undefined;
        return {
          name: cls.label,
          value: raw !== undefined ? Number(raw.toFixed(2)) : 0,
          hasData: raw !== undefined,
          color: cls.color,
        };
      }),
    [metrics],
  );

  const climateContext = useMemo(() => {
    const r2016 = climateRecords.find((r) => r.year === 2016);
    const r2025 = climateRecords.find((r) => r.year === 2025);
    const r2026 = climateRecords.find((r) => r.year === 2026);
    const rActive =
      viewMode === 'present'
        ? r2026 ?? r2025
        : climateRecords.find((r) => r.year === selectedYear) ?? r2025;
    return { r2016, r2025, r2026, rActive };
  }, [climateRecords, selectedYear, viewMode]);

  const selected2030Forecast = useMemo(() => {
    if (!selectedUnit || district2030Rows.length === 0) return null;
    const key = normalizeAdminKey(selectedUnit.name);
    return district2030Rows.find((r) => r.unitKey === key) ?? null;
  }, [selectedUnit, district2030Rows]);

  if (!isOpen) return null;

  const activePeriodLabel =
    viewMode === 'historical'
      ? `Historical · ${selectedYear} Observation`
      : viewMode === 'present'
        ? 'Present · 2026 YTD (Partial Year)'
        : 'GeoAI Forecast · 2030 Prediction';

  const displayArea = selectedUnit ? metrics?.areaKm2 ?? selectedUnit.areaKm2 : stateAreaKm2;
  const displayRainfall = metrics?.rainfallMm ?? climateContext.rActive?.rainfallMm;
  const displayTemp = metrics?.meanTempC ?? climateContext.rActive?.meanTempC;
  const hasAnyLulcChartData = lulcChartData.some((d) => d.hasData);

  return (
    <aside
      aria-label="Geographical Information Panel"
      className="fixed lg:relative inset-y-14 lg:inset-y-0 right-0 z-30 w-[348px] max-w-[90vw] bg-[#0B1426] border-l border-slate-800/90 flex flex-col h-[calc(100%-3.5rem)] lg:h-full shrink-0 shadow-2xl lg:shadow-none"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-white truncate">
            {selectedUnit ? selectedUnit.name : 'Karnataka State AOI'}
          </h2>
          <p className="text-[11px] text-slate-400 truncate mt-0.5">
            {selectedUnit
              ? selectedUnit.level === 'district'
                ? 'District · Official GeoJSON Boundary'
                : `Taluk · ${selectedUnit.parentDistrict} District`
              : `${districtCount} Districts · Click any region on the map`}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {selectedUnit && (
            <>
              <button
                type="button"
                onClick={() => onFocusUnit(selectedUnit)}
                aria-label={`Zoom to ${selectedUnit.name}`}
                title="Zoom to Region"
                className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-sky-300 hover:bg-slate-800/70 transition-colors"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onClearSelection}
                aria-label="Clear selected region"
                title="Reset to State Overview"
                className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close geographical information panel"
            className="lg:hidden h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto gis-scroll px-4 py-3 space-y-4">
        {/* Context Metadata Strip */}
        <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`font-medium ${
                viewMode === 'prediction2030'
                  ? 'text-amber-300'
                  : viewMode === 'present'
                    ? 'text-emerald-300'
                    : 'text-sky-300'
              }`}
            >
              {activePeriodLabel}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {loadingMetrics ? (
              <span className="inline-flex items-center gap-1 text-sky-300 text-[10px]">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Querying GIS</span>
              </span>
            ) : (
              <span className="font-mono-tabular text-[10px]">
                {selectedUnit
                  ? formatCoordinate(selectedUnit.center[0], selectedUnit.center[1], 3)
                  : '15.000° N, 76.200° E'}
              </span>
            )}
          </div>
        </div>

        {/* Mode-Specific Provenance & Integrity Banner */}
        {viewMode === 'present' && (
          <div className="rounded-lg bg-emerald-950/35 border border-emerald-500/35 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>2026 Partial-Year Observations (Year-to-Date)</span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-300">
              Satellite rasters reflect latest verified acquisitions (MODIS NDVI/EVI/LST:{' '}
              <span className="font-mono-tabular text-emerald-200">2026-03-06</span> · IMERG:{' '}
              <span className="font-mono-tabular text-emerald-200">2026-03-01</span>
              {climateContext.r2026
                ? ` · ERA5 through ${climateContext.r2026.latestDate}`
                : ''}
              ). Incomplete 2026 data is <strong>not</strong> a completed annual dataset.
            </p>
          </div>
        )}

        {viewMode === 'historical' && (
          <div className="rounded-lg bg-[#101C34] border border-sky-500/35 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-sky-300">
                2016 vs 2025 Historical Change
              </span>
              <button
                type="button"
                onClick={() => onQuickCompare('2016-vs-2025')}
                className="text-[10px] font-medium text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
              >
                <ArrowLeftRight className="w-3 h-3" />
                <span>Split Compare</span>
              </button>
            </div>
            {climateContext.r2016 && climateContext.r2025 ? (
              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-tabular">
                <div className="rounded bg-[#0b1426] border border-slate-800 px-2 py-1.5">
                  <div className="text-[10px] font-sans text-slate-400">Rainfall (2016 → 2025)</div>
                  <div className="text-white font-semibold mt-0.5">
                    {climateContext.r2016.rainfallMm.toFixed(0)} →{' '}
                    {climateContext.r2025.rainfallMm.toFixed(0)} mm
                  </div>
                </div>
                <div className="rounded bg-[#0b1426] border border-slate-800 px-2 py-1.5">
                  <div className="text-[10px] font-sans text-slate-400">Mean Temp (2016 → 2025)</div>
                  <div className="text-white font-semibold mt-0.5">
                    {climateContext.r2016.meanTempC.toFixed(1)} →{' '}
                    {climateContext.r2025.meanTempC.toFixed(1)} °C
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                Loading 2016–2025 ECMWF ERA5 climate records...
              </p>
            )}
            <button
              type="button"
              onClick={() => onOpenAnalytics('historical')}
              className="w-full h-7 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-[11px] font-medium text-sky-200 transition-colors"
            >
              Open Full 2016–2025 Analytics
            </button>
          </div>
        )}

        {viewMode === 'prediction2030' && (
          <div className="rounded-lg bg-amber-950/30 border border-amber-500/45 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Model Prediction (2030 Forecast)</span>
              </div>
              <button
                type="button"
                onClick={() => onQuickCompare('2025-vs-2030')}
                className="text-[10px] font-medium text-amber-300 hover:text-amber-200 inline-flex items-center gap-1"
              >
                <ArrowLeftRight className="w-3 h-3" />
                <span>2025 vs 2030</span>
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-300">
              Projected via Random Forest (500 m CA-neighborhood) &amp; Markov Chain models — distinct
              from observed satellite measurements.
            </p>
            {selected2030Forecast ? (
              <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono-tabular">
                <div className="rounded bg-[#0b1426] border border-slate-800 p-1.5">
                  <div className="text-slate-400 font-sans">Trees</div>
                  <div className="text-emerald-300 font-semibold">
                    {selected2030Forecast.trees2026Pct}% → {selected2030Forecast.trees2030Pct}%
                  </div>
                </div>
                <div className="rounded bg-[#0b1426] border border-slate-800 p-1.5">
                  <div className="text-slate-400 font-sans">Crops</div>
                  <div className="text-amber-300 font-semibold">
                    {selected2030Forecast.crops2026Pct}% → {selected2030Forecast.crops2030Pct}%
                  </div>
                </div>
                <div className="rounded bg-[#0b1426] border border-slate-800 p-1.5">
                  <div className="text-slate-400 font-sans">Built-up</div>
                  <div className="text-rose-300 font-semibold">
                    {selected2030Forecast.built2026Pct}% → {selected2030Forecast.built2030Pct}%
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-1.5 text-[10px] text-amber-200/90">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  Upload <span className="font-mono-tabular">Karnataka_LULC_outputs.zip</span> (Cell
                  36) to populate district 2026 vs 2030 forecast tables.
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onOpenAnalytics('prediction')}
                className="h-7 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-medium text-amber-200 transition-colors"
              >
                2030 Forecast Charts
              </button>
              <button
                type="button"
                onClick={() => onOpenAnalytics('validation')}
                className="h-7 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-slate-200 transition-colors"
              >
                Model Validation
              </button>
            </div>
          </div>
        )}

        {/* Quick Data Connector CTA */}
        <button
          type="button"
          onClick={onOpenDataConnector}
          className="w-full h-8 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-medium text-sky-300 transition-colors flex items-center justify-center gap-1.5"
        >
          <Database className="w-3.5 h-3.5" />
          <span>Upload Colab ZIP / CSV / GEE Tile URL</span>
        </button>

        {/* Quick Region Picker when no district is selected */}
        {!selectedUnit && quickDistricts.length > 0 && (
          <section>
            <h3 className="text-xs font-semibold text-slate-200 mb-2 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-sky-400" />
              <span>Quick District Focus</span>
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              {quickDistricts.map((dist) => (
                <button
                  key={dist.id}
                  type="button"
                  onClick={() => onSelectUnit(dist)}
                  className="px-2.5 py-2 rounded-md bg-[#111D35] hover:bg-[#172848] border border-slate-800 text-left text-xs text-slate-200 hover:text-white truncate transition-colors"
                >
                  {dist.name}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Core Geographical, Climate & Land Cover Coverage */}
        <section aria-label="Land cover summary metrics">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-xs font-semibold text-white">Geographical, Climate &amp; LULC</h3>
            <span className="text-[10px] text-slate-500">Part 1 – Part 5</span>
          </div>
          <div className="divide-y divide-slate-800/70">
            <MetricCardRow
              label="Geographical area"
              value={displayArea}
              unit="km²"
              source="Official GeoJSON geodesic area"
              decimals={1}
            />
            <MetricCardRow
              label="Elevation (SRTM)"
              value={metrics?.elevationM}
              unit="m"
              source="SRTM 30 m Digital Elevation Model"
              decimals={0}
              unavailableLabel={selectedUnit ? 'Querying...' : 'Select region'}
            />
            <MetricCardRow
              label={viewMode === 'present' ? 'Rainfall (2026 YTD)' : `Rainfall (${selectedYear})`}
              value={displayRainfall}
              unit="mm"
              suffixTag={
                climateContext.rActive?.isPartialYear ? 'YTD' : undefined
              }
              source={
                climateContext.rActive
                  ? `ECMWF ERA5 Archive (through ${climateContext.rActive.latestDate})`
                  : 'ECMWF ERA5 Historical Archive'
              }
              decimals={0}
              unavailableLabel="Loading ERA5..."
            />
            <MetricCardRow
              label={
                viewMode === 'present' ? 'Mean Temp (2026 YTD)' : `Mean Temp (${selectedYear})`
              }
              value={displayTemp}
              unit="°C"
              source="ECMWF ERA5 2m Surface Temperature"
              decimals={1}
              unavailableLabel="Loading ERA5..."
            />
            <MetricCardRow
              label="Forest coverage"
              value={metrics?.forestPct}
              unit="%"
              source="ESA WorldCover / Hansen GFC 2025"
              unavailableLabel="Requires GEE / CSV"
            />
            <MetricCardRow
              label="Agricultural coverage"
              value={metrics?.agriculturePct}
              unit="%"
              source="ESA WorldCover Class 40 (Cropland)"
              unavailableLabel="Requires GEE / CSV"
            />
            <MetricCardRow
              label="Urban coverage"
              value={metrics?.urbanPct}
              unit="%"
              source="ESA WorldCover Class 50 (Built-up)"
              unavailableLabel="Requires GEE / CSV"
            />
            <MetricCardRow
              label="Water-body coverage"
              value={metrics?.waterPct}
              unit="%"
              source="ESA WorldCover / JRC Surface Water"
              unavailableLabel="Requires GEE / CSV"
            />
          </div>
        </section>

        {/* Vegetation Index Section */}
        <section aria-label="Vegetation index readouts">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-xs font-semibold text-white">Vegetation Index</h3>
            <span className="text-[10px] text-slate-500">MODIS · Sentinel-2</span>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-2">
            {[
              { label: 'NDVI', value: metrics?.ndvi },
              { label: 'EVI', value: metrics?.evi },
              { label: 'SAVI', value: metrics?.savi },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg bg-[#101C34] border border-slate-800 px-2.5 py-2"
              >
                <div className="text-[11px] font-medium text-slate-400">{item.label}</div>
                <div className="font-mono-tabular text-xs font-semibold text-slate-200 mt-1">
                  {item.value !== undefined ? item.value.toFixed(3) : '—'}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {item.value !== undefined ? 'zonal mean' : 'GEE / CSV'}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Soil Properties Section (Live ISRIC SoilGrids 0-30 cm) */}
        <section aria-label="Soil properties">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-xs font-semibold text-white">Soil Properties</h3>
            <span className="text-[10px] text-slate-500">ISRIC SoilGrids 0–30 cm</span>
          </div>
          <div className="divide-y divide-slate-800/70">
            <MetricCardRow
              label="Soil pH"
              value={metrics?.soilPh}
              unit="pH"
              source="phh2o 0–30 cm weighted mean (optimal 6.5–7.5)"
              decimals={2}
              unavailableLabel={selectedUnit ? 'Unavailable' : 'Select region'}
            />
            <MetricCardRow
              label="Soil Organic Carbon"
              value={metrics?.soilOrganicCarbon}
              unit="g/kg"
              source="ISRIC SoilGrids soc (0–30 cm)"
              decimals={1}
              unavailableLabel={selectedUnit ? 'Unavailable' : 'Select region'}
            />
            <MetricCardRow
              label="Nitrogen"
              value={metrics?.soilNitrogen}
              unit="g/kg"
              source="ISRIC SoilGrids nitrogen (0–30 cm)"
              decimals={2}
              unavailableLabel={selectedUnit ? 'Unavailable' : 'Select region'}
            />
            <MetricCardRow
              label="Soil Fertility Index"
              value={metrics?.soilFertilityIndex}
              unit="0–1"
              suffixTag={metrics?.soilFertilityClass}
              source="Notebook Part 4 composite (SOC, N, CEC, pH, Clay)"
              decimals={2}
              unavailableLabel={selectedUnit ? 'Unavailable' : 'Select region'}
            />
            <MetricCardRow
              label="Phosphorus"
              value={metrics?.soilPhosphorus}
              unit="kg/ha"
              source="Not in ISRIC SoilGrids · Upload Soil Health Card CSV"
              unavailableLabel="Dataset unavailable"
            />
            <MetricCardRow
              label="Potassium"
              value={metrics?.soilPotassium}
              unit="kg/ha"
              source="Not in ISRIC SoilGrids · Upload Soil Health Card CSV"
              unavailableLabel="Dataset unavailable"
            />
          </div>
        </section>

        {/* Land-Cover Statistics (Recharts) */}
        <section aria-label="Land-cover statistics chart">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-sky-400" />
              <span>Land-Cover Statistics</span>
            </h3>
            <span className="text-[10px] text-slate-500">
              {hasAnyLulcChartData ? '% of area' : 'Awaiting GEE / CSV'}
            </span>
          </div>

          <div className="rounded-lg bg-[#101C34] border border-slate-800 p-3">
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={lulcChartData} layout="vertical" margin={BAR_CHART_MARGIN}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={X_AXIS_DOMAIN}
                    tick={X_AXIS_TICK}
                    tickFormatter={formatPercentTick}
                    axisLine={X_AXIS_LINE}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={78}
                    tick={Y_AXIS_TICK}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={TOOLTIP_CURSOR}
                    contentStyle={TOOLTIP_CONTENT_STYLE}
                    formatter={formatLulcTooltip}
                  />
                  <Bar dataKey="value" radius={[0, 3, 3, 0]} barSize={12}>
                    {lulcChartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} fillOpacity={0.9} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {!hasAnyLulcChartData && (
              <p className="text-[11px] text-slate-400 text-center pt-2 border-t border-slate-800/80">
                Upload{' '}
                <span className="font-mono-tabular text-slate-300">Karnataka_LULC_outputs.zip</span>{' '}
                or connect FastAPI + GEE to render zonal class percentages.
              </p>
            )}
          </div>
        </section>
      </div>
    </aside>
  );
};
