import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  CloudRain,
  Database,
  FileUp,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  AdminUnit,
  AnnualClimateRecord,
  NotebookWorkspaceData,
  ValidationReport,
  ViewMode,
} from '../types/gis';
import {
  computeHistoricalChangeSummary,
  computeLinearTrend2030,
  parseValidationInput,
} from '../utils/gisLogic';

interface AnalyticsValidationModalProps {
  isOpen: boolean;
  initialTab?: 'historical' | 'prediction' | 'validation';
  onClose: () => void;
  viewMode: ViewMode;
  activeYear: number;
  selectedUnit: AdminUnit | null;
  climateRecords: AnnualClimateRecord[];
  climateSource: string;
  climateLoading: boolean;
  notebookData: NotebookWorkspaceData;
  backendValidation: ValidationReport | null;
  onUploadValidation: (report: ValidationReport) => void;
  onOpenDataConnector: () => void;
}

type ModalTab = 'historical' | 'prediction' | 'validation';

// Module-level hoisted Recharts constants to guarantee React 19 + Recharts v3 render stability
const CHART_MARGIN = { top: 10, right: 18, left: 6, bottom: 4 };
const CHART_AXIS_TICK = { fill: '#94a3b8', fontSize: 11 };
const CHART_GRID_STROKE = '#1e293b';
const RAIN_Y_LABEL = {
  value: 'mm',
  angle: -90,
  position: 'insideLeft' as const,
  fill: '#38bdf8',
  fontSize: 10,
};
const TEMP_Y_LABEL = {
  value: '°C',
  angle: 90,
  position: 'insideRight' as const,
  fill: '#f59e0b',
  fontSize: 10,
};
const TEMP_DOMAIN: [number, number] = [18, 34];
const BAR_RADIUS: [number, number, number, number] = [3, 3, 0, 0];
const TEMP_DOT = { r: 3, fill: '#f59e0b' };
const LINE_DOT = { r: 3 };
const TOOLTIP_CONTENT_STYLE = {
  backgroundColor: '#0b1426',
  border: '1px solid #334155',
  borderRadius: '8px',
  fontSize: '11px',
  color: '#f8fafc',
};
const TOOLTIP_ITEM_STYLE = { color: '#e2e8f0', padding: '1px 0' };
const LEGEND_WRAPPER_STYLE = { fontSize: '11px', color: '#cbd5e1', paddingTop: '6px' };

export const AnalyticsValidationModal: React.FC<AnalyticsValidationModalProps> = ({
  isOpen,
  initialTab = 'historical',
  onClose,
  viewMode,
  activeYear,
  selectedUnit,
  climateRecords,
  climateSource,
  climateLoading,
  notebookData,
  backendValidation,
  onUploadValidation,
  onOpenDataConnector,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab);
  const [areaUnitMode, setAreaUnitMode] = useState<'km2' | 'pct'>('km2');
  const [validationUploadMsg, setValidationUploadMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const effectiveValidation = notebookData.validationReport ?? backendValidation;

  // Live ERA5 historical climate chart data (2016–2025 full years + 2026 YTD)
  const climateChartData = useMemo(
    () =>
      climateRecords.map((r) => ({
        yearLabel: r.isPartialYear ? `${r.year} YTD` : String(r.year),
        rainfallMm: r.rainfallMm,
        meanTempC: r.meanTempC,
        daysObserved: r.daysObserved,
        isPartialYear: r.isPartialYear,
      })),
    [climateRecords],
  );

  // Climate 2016 vs 2025 comparison
  const climate2016vs2025 = useMemo(() => {
    const r16 = climateRecords.find((r) => r.year === 2016);
    const r25 = climateRecords.find((r) => r.year === 2025);
    const r26 = climateRecords.find((r) => r.year === 2026);
    return { r16, r25, r26 };
  }, [climateRecords]);

  // Historical LULC trend chart data from notebook Cell 22 CSV
  const lulcTrendData = useMemo(() => {
    return notebookData.historyLulc.map((r) => {
      const denom = r.totalKm2 || 1;
      const toVal = (km2: number) =>
        areaUnitMode === 'km2' ? Number(km2.toFixed(1)) : Number(((km2 / denom) * 100).toFixed(2));
      return {
        yearLabel: r.isPartialYear ? `${r.year} YTD` : String(r.year),
        Trees: toVal(r.treesKm2),
        Crops: toVal(r.cropsKm2),
        BuiltUp: toVal(r.builtUpKm2),
        Water: toVal(r.waterKm2),
        Grass: toVal(r.grassKm2),
        Shrub: toVal(r.shrubKm2),
      };
    });
  }, [notebookData.historyLulc, areaUnitMode]);

  const historicalChangeSummary = useMemo(
    () => computeHistoricalChangeSummary(notebookData.historyLulc, 2016, 2025),
    [notebookData.historyLulc],
  );

  // 2030 predictions: prefer explicit Cell 27 CSV, or derive Cell 23 OLS Trend when history is loaded
  const effectivePredictionRows = useMemo(() => {
    if (notebookData.prediction2030.length > 0) return notebookData.prediction2030;
    if (notebookData.historyLulc.length >= 2) {
      return computeLinearTrend2030(notebookData.historyLulc, 2030);
    }
    return [];
  }, [notebookData.prediction2030, notebookData.historyLulc]);

  const predictionTotalKm2 = useMemo(
    () => effectivePredictionRows.reduce((acc, r) => acc + r.actual2026Km2, 0) || 1,
    [effectivePredictionRows],
  );

  const predictionBarData = useMemo(() => {
    const convert = (val?: number) => {
      if (val === undefined) return undefined;
      return areaUnitMode === 'km2'
        ? Number(val.toFixed(1))
        : Number(((val / predictionTotalKm2) * 100).toFixed(2));
    };
    return effectivePredictionRows
      .filter((r) => r.className.toLowerCase() !== 'snow and ice')
      .map((r) => ({
        className: r.className,
        Actual: convert(r.actual2026Km2),
        RF_2030: convert(r.rfMap2030Km2),
        Markov_2030: convert(r.markov2030Km2),
        Trend_2030: convert(r.trend2030Km2),
      }));
  }, [effectivePredictionRows, areaUnitMode, predictionTotalKm2]);

  const selectedDistrict2030 = useMemo(() => {
    if (!selectedUnit || notebookData.district2030.length === 0) return null;
    const key = selectedUnit.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    return notebookData.district2030.find((r) => r.unitKey === key) ?? null;
  }, [selectedUnit, notebookData.district2030]);

  if (!isOpen) return null;

  const handleValidationFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseValidationInput(text, file.name);
      if (!parsed) {
        setValidationUploadMsg({
          type: 'error',
          text: 'Could not parse confusion matrix. Upload a numeric CSV matrix or JSON with { "matrix": [[...]], "classNames": [...] }.',
        });
      } else {
        onUploadValidation(parsed);
        setValidationUploadMsg({
          type: 'success',
          text: `Loaded validation report from ${file.name} (OA: ${parsed.overallAccuracyPct ?? '—'}%, Kappa: ${parsed.kappa ?? '—'}).`,
        });
      }
    } catch {
      setValidationUploadMsg({ type: 'error', text: 'Failed to read validation file.' });
    }
    e.target.value = '';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="analytics-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-5xl bg-[#0B1426] border border-slate-700/90 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 bg-[#09101f]">
          <div className="flex items-center gap-2.5 min-w-0">
            <BarChart3 className="w-5 h-5 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h2 id="analytics-modal-title" className="text-sm font-semibold text-white truncate">
                GeoAI Analytics &amp; Model Validation Dashboard
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Scope: {selectedUnit ? `${selectedUnit.name} (${selectedUnit.level})` : 'Karnataka State'} ·
                Active Mode:{' '}
                {viewMode === 'prediction2030'
                  ? '2030 Prediction'
                  : viewMode === 'present'
                    ? 'Present (2026 YTD)'
                    : `Historical (${activeYear})`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Unit Toggle km² vs % */}
            <div className="hidden sm:flex items-center bg-[#0d182d] border border-slate-700 rounded p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setAreaUnitMode('km2')}
                className={`px-2 py-0.5 rounded font-medium ${
                  areaUnitMode === 'km2' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                km²
              </button>
              <button
                type="button"
                onClick={() => setAreaUnitMode('pct')}
                className={`px-2 py-0.5 rounded font-medium ${
                  areaUnitMode === 'pct' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                % Share
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close analytics dashboard"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="px-5 pt-2.5 border-b border-slate-800 flex items-center gap-2 overflow-x-auto bg-[#0b1426]">
          {[
            { id: 'historical' as const, label: 'Historical Trends (2016–2025)', icon: TrendingUp },
            { id: 'prediction' as const, label: '2030 Prediction Analysis', icon: Sparkles },
            { id: 'validation' as const, label: 'Model Validation (Cells 24 & 32)', icon: ShieldCheck },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  active
                    ? t.id === 'prediction'
                      ? 'border-amber-400 text-amber-300'
                      : 'border-sky-400 text-sky-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto gis-scroll space-y-5 text-xs text-slate-200">
          {/* TAB 1: HISTORICAL TRENDS */}
          {activeTab === 'historical' && (
            <>
              {/* Live ERA5 Climate Section (Always Live!) */}
              <div className="rounded-xl bg-[#101C34]/80 border border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <CloudRain className="w-4 h-4 text-sky-400" />
                      <span>
                        Observed Rainfall &amp; Surface Temperature (2016–2026 YTD) —{' '}
                        {selectedUnit?.name ?? 'Karnataka State'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Source: {climateSource} · 2026 bar reflects year-to-date partial observations only.
                    </p>
                  </div>
                  {climate2016vs2025.r16 && climate2016vs2025.r25 && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="px-2 py-1 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 font-mono-tabular">
                        2016: {climate2016vs2025.r16.rainfallMm.toLocaleString()} mm
                      </span>
                      <span className="px-2 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono-tabular">
                        2025: {climate2016vs2025.r25.rainfallMm.toLocaleString()} mm
                      </span>
                    </div>
                  )}
                </div>

                {climateLoading ? (
                  <div className="h-56 flex items-center justify-center text-slate-400">
                    Loading live 2016–2026 ERA5 historical climate archive...
                  </div>
                ) : climateChartData.length > 0 ? (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={climateChartData} margin={CHART_MARGIN}>
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                        <XAxis dataKey="yearLabel" tick={CHART_AXIS_TICK} />
                        <YAxis
                          yAxisId="rain"
                          tick={CHART_AXIS_TICK}
                          label={RAIN_Y_LABEL}
                        />
                        <YAxis
                          yAxisId="temp"
                          orientation="right"
                          domain={TEMP_DOMAIN}
                          tick={CHART_AXIS_TICK}
                          label={TEMP_Y_LABEL}
                        />
                        <Tooltip
                          contentStyle={TOOLTIP_CONTENT_STYLE}
                          itemStyle={TOOLTIP_ITEM_STYLE}
                        />
                        <Legend wrapperStyle={LEGEND_WRAPPER_STYLE} />
                        <Bar
                          yAxisId="rain"
                          dataKey="rainfallMm"
                          name="Annual Rainfall (mm)"
                          fill="#0ea5e9"
                          radius={BAR_RADIUS}
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId="temp"
                          type="monotone"
                          dataKey="meanTempC"
                          name="Mean Temp (°C)"
                          stroke="#f59e0b"
                          strokeWidth={2}
                          dot={TEMP_DOT}
                          isAnimationActive={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="h-44 flex items-center justify-center text-slate-400">
                    ERA5 climate series unavailable for this region.
                  </div>
                )}

                {climate2016vs2025.r26 && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      <strong>2026 Partial-Year Notice:</strong> Through{' '}
                      <span className="font-mono-tabular">{climate2016vs2025.r26.latestDate}</span> (
                      {climate2016vs2025.r26.daysObserved} days observed):{' '}
                      {climate2016vs2025.r26.rainfallMm.toLocaleString()} mm cumulative rainfall,{' '}
                      {climate2016vs2025.r26.meanTempC}°C mean temperature. Not directly comparable to
                      completed 365-day annual totals.
                    </span>
                  </div>
                )}
              </div>

              {/* Historical LULC Trends (Forest, Agriculture, Urban, Water — Dynamic World 2016–2025) */}
              <div className="rounded-xl bg-[#101C34]/80 border border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Historical Land-Cover Trends (2016–2025) — Forest, Agriculture, Urban &amp; Water
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Google Dynamic World V1 Jan–May Mode (Notebook Cell 22 ·{' '}
                      <span className="font-mono-tabular text-sky-300">
                        table_history_2016_2026.csv
                      </span>
                      )
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono-tabular">
                    Units: {areaUnitMode === 'km2' ? 'km²' : '% of Total Area'}
                  </span>
                </div>

                {lulcTrendData.length > 0 ? (
                  <>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={lulcTrendData} margin={CHART_MARGIN}>
                          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                          <XAxis dataKey="yearLabel" tick={CHART_AXIS_TICK} />
                          <YAxis tick={CHART_AXIS_TICK} />
                          <Tooltip
                            contentStyle={TOOLTIP_CONTENT_STYLE}
                            itemStyle={TOOLTIP_ITEM_STYLE}
                          />
                          <Legend wrapperStyle={LEGEND_WRAPPER_STYLE} />
                          <Line
                            type="monotone"
                            dataKey="Trees"
                            name="Forest / Trees"
                            stroke="#397d49"
                            strokeWidth={2.2}
                            dot={LINE_DOT}
                            isAnimationActive={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="Crops"
                            name="Agriculture / Crops"
                            stroke="#e49635"
                            strokeWidth={2.2}
                            dot={LINE_DOT}
                            isAnimationActive={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="BuiltUp"
                            name="Urban / Built-up"
                            stroke="#c4281b"
                            strokeWidth={2.2}
                            dot={LINE_DOT}
                            isAnimationActive={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="Water"
                            name="Water Bodies"
                            stroke="#419bdf"
                            strokeWidth={2}
                            dot={LINE_DOT}
                            isAnimationActive={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    {/* 2016 vs 2025 Change Detection Summary */}
                    {historicalChangeSummary.length > 0 && (
                      <div className="pt-2 border-t border-slate-800">
                        <div className="text-xs font-semibold text-white mb-2">
                          2016 vs 2025 Historical Change Detection (km² &amp; % Share)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          {historicalChangeSummary.slice(0, 4).map((item) => {
                            const positive = item.deltaKm2 >= 0;
                            return (
                              <div
                                key={item.id}
                                className="rounded-lg bg-[#0b1426] border border-slate-800 p-2.5 space-y-1"
                              >
                                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                                  <span
                                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                                    style={{ backgroundColor: item.color }}
                                  />
                                  <span className="truncate">{item.label}</span>
                                </div>
                                <div className="text-sm font-bold font-mono-tabular text-white">
                                  {positive ? '+' : ''}
                                  {item.deltaKm2.toLocaleString()} km²
                                </div>
                                <div className="text-[10px] font-mono-tabular text-slate-400">
                                  {item.startPct}% (2016) → {item.endPct}% (2025) (
                                  {item.deltaPctPoints >= 0 ? '+' : ''}
                                  {item.deltaPctPoints} pp)
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-700 bg-[#0b1426]/80 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-amber-300">
                        Awaiting Notebook Historical LULC Export (Zero Fabricated Numbers)
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed max-w-2xl">
                        Run Cell 22 &amp; Cell 36 of{' '}
                        <span className="font-mono-tabular text-slate-200">
                          Karnataka_LULC_Analysis_2026_2030.ipynb
                        </span>{' '}
                        in Google Colab and upload{' '}
                        <span className="font-mono-tabular text-sky-300">
                          Karnataka_LULC_outputs.zip
                        </span>{' '}
                        or{' '}
                        <span className="font-mono-tabular text-sky-300">
                          table_history_2016_2026.csv
                        </span>{' '}
                        to populate authentic 2016–2025 Forest, Agriculture, Urban, and Water trends
                        in km² and %.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenDataConnector();
                      }}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-medium text-xs transition-colors"
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>Upload Colab ZIP / CSV</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* TAB 2: 2030 PREDICTION ANALYSIS */}
          {activeTab === 'prediction' && (
            <>
              <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/40 text-amber-200">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-[11px] leading-relaxed">
                  <strong>Satellite Observations vs. Model Predictions:</strong> Values for
                  2016–2026 represent actual satellite observations (Dynamic World / MODIS / ERA5).
                  Values for <strong>2030</strong> are machine-learning projections generated by the
                  notebook&apos;s <strong>Random Forest + 500 m Spatial Neighborhood (CA-RF)</strong>,{' '}
                  <strong>Markov Chain 4-Year Transition Matrix</strong>, and{' '}
                  <strong>Linear Trend</strong> models (Cells 23–28).
                </div>
              </div>

              <div className="rounded-xl bg-[#101C34]/80 border border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Actual 2025/2026 vs. Predicted 2030 Land Cover (RF · Markov · Trend)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Notebook Cell 27 ·{' '}
                      <span className="font-mono-tabular text-amber-300">
                        table_prediction_2030.csv
                      </span>{' '}
                      ({areaUnitMode === 'km2' ? 'km²' : '% of Karnataka'})
                    </p>
                  </div>
                </div>

                {predictionBarData.length > 0 ? (
                  <>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={predictionBarData} margin={CHART_MARGIN}>
                          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                          <XAxis dataKey="className" tick={CHART_AXIS_TICK} />
                          <YAxis tick={CHART_AXIS_TICK} />
                          <Tooltip
                            contentStyle={TOOLTIP_CONTENT_STYLE}
                            itemStyle={TOOLTIP_ITEM_STYLE}
                          />
                          <Legend wrapperStyle={LEGEND_WRAPPER_STYLE} />
                          <Bar dataKey="Actual" name="Actual 2026 (Obs.)" fill="#38bdf8" radius={BAR_RADIUS} isAnimationActive={false} />
                          <Bar dataKey="RF_2030" name="Random Forest 2030 (Pred.)" fill="#f59e0b" radius={BAR_RADIUS} isAnimationActive={false} />
                          <Bar dataKey="Markov_2030" name="Markov Chain 2030 (Pred.)" fill="#a855f7" radius={BAR_RADIUS} isAnimationActive={false} />
                          <Bar dataKey="Trend_2030" name="Linear Trend 2030 (Pred.)" fill="#10b981" radius={BAR_RADIUS} isAnimationActive={false} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Comparison Table (km² and %) */}
                    <div className="overflow-x-auto pt-2 border-t border-slate-800">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400">
                            <th className="py-1.5 pr-3">LULC Class</th>
                            <th className="py-1.5 px-2 text-right">Actual 2026</th>
                            <th className="py-1.5 px-2 text-right text-amber-300">RF 2030 (Pred.)</th>
                            <th className="py-1.5 px-2 text-right text-purple-300">Markov 2030</th>
                            <th className="py-1.5 px-2 text-right text-emerald-300">Trend 2030</th>
                            <th className="py-1.5 pl-2 text-right">Δ (RF vs 2026)</th>
                          </tr>
                        </thead>
                        <tbody className="font-mono-tabular">
                          {effectivePredictionRows
                            .filter((r) => r.className.toLowerCase() !== 'snow and ice')
                            .map((row) => {
                              const target = row.rfMap2030Km2 ?? row.markov2030Km2 ?? row.trend2030Km2;
                              const deltaKm2 = target !== undefined ? target - row.actual2026Km2 : undefined;
                              const pct26 = (row.actual2026Km2 / predictionTotalKm2) * 100;
                              return (
                                <tr key={row.className} className="border-b border-slate-800/60">
                                  <td className="py-1.5 pr-3 font-sans font-medium text-white flex items-center gap-1.5">
                                    <span
                                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                                      style={{ backgroundColor: row.color }}
                                    />
                                    <span>{row.className}</span>
                                  </td>
                                  <td className="py-1.5 px-2 text-right text-slate-200">
                                    {row.actual2026Km2.toLocaleString()} km² ({pct26.toFixed(1)}%)
                                  </td>
                                  <td className="py-1.5 px-2 text-right text-amber-200">
                                    {row.rfMap2030Km2 !== undefined
                                      ? `${row.rfMap2030Km2.toLocaleString()} km²`
                                      : '—'}
                                  </td>
                                  <td className="py-1.5 px-2 text-right text-purple-200">
                                    {row.markov2030Km2 !== undefined
                                      ? `${row.markov2030Km2.toLocaleString()} km²`
                                      : '—'}
                                  </td>
                                  <td className="py-1.5 px-2 text-right text-emerald-200">
                                    {row.trend2030Km2 !== undefined
                                      ? `${row.trend2030Km2.toLocaleString()} km²`
                                      : '—'}
                                  </td>
                                  <td
                                    className={`py-1.5 pl-2 text-right font-semibold ${
                                      deltaKm2 !== undefined && deltaKm2 < 0
                                        ? 'text-rose-400'
                                        : 'text-emerald-400'
                                    }`}
                                  >
                                    {deltaKm2 !== undefined
                                      ? `${deltaKm2 >= 0 ? '+' : ''}${deltaKm2.toFixed(1)} km²`
                                      : '—'}
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="rounded-lg border border-dashed border-amber-500/40 bg-[#0b1426]/80 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-amber-300">
                        Awaiting 2030 Prediction Table from Google Colab
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed max-w-2xl">
                        Upload{' '}
                        <span className="font-mono-tabular text-amber-300">
                          Karnataka_LULC_outputs.zip
                        </span>{' '}
                        (or individual files{' '}
                        <span className="font-mono-tabular text-sky-300">
                          table_prediction_2030.csv
                        </span>{' '}
                        and{' '}
                        <span className="font-mono-tabular text-sky-300">
                          table_district_2026_vs_2030.csv
                        </span>
                        ) generated by Cells 23–28 &amp; 36 to visualize Random Forest, Markov
                        Chain, and Linear Trend 2030 forecasts alongside district-level urban &amp;
                        forest hotspots.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenDataConnector();
                      }}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-medium text-xs transition-colors"
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>Upload 2030 Exports</span>
                    </button>
                  </div>
                )}
              </div>

              {/* District-level 2026 vs 2030 Hotspots */}
              {notebookData.district2030.length > 0 && (
                <div className="rounded-xl bg-[#101C34]/80 border border-slate-800 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white">
                      District-Wise 2026 Actual vs. 2030 Predicted Hotspots
                    </h3>
                    {selectedDistrict2030 && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[11px]">
                        Selected: {selectedDistrict2030.name}
                      </span>
                    )}
                  </div>
                  <div className="max-h-56 overflow-y-auto gis-scroll">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="sticky top-0 bg-[#101C34] text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-1.5 pr-2">District</th>
                          <th className="py-1.5 px-2 text-right">Trees 2026 → 2030</th>
                          <th className="py-1.5 px-2 text-right">Crops 2026 → 2030</th>
                          <th className="py-1.5 pl-2 text-right">Built-up 2026 → 2030</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono-tabular">
                        {notebookData.district2030.map((row) => {
                          const isSelected = selectedDistrict2030?.unitKey === row.unitKey;
                          return (
                            <tr
                              key={row.unitKey}
                              className={`border-b border-slate-800/60 ${
                                isSelected ? 'bg-amber-500/15' : ''
                              }`}
                            >
                              <td className="py-1.5 pr-2 font-sans font-medium text-white">
                                {row.name}
                              </td>
                              <td className="py-1.5 px-2 text-right text-emerald-300">
                                {row.trees2026Pct}% → {row.trees2030Pct}%
                              </td>
                              <td className="py-1.5 px-2 text-right text-amber-300">
                                {row.crops2026Pct}% → {row.crops2030Pct}%
                              </td>
                              <td className="py-1.5 pl-2 text-right text-rose-300">
                                {row.built2026Pct}% → {row.built2030Pct}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 3: MODEL VALIDATION */}
          {activeTab === 'validation' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#101C34]/80 border border-slate-800 p-4 space-y-2">
                  <div className="text-xs font-semibold text-sky-300">
                    Protocol A · Historical Forecast Holdout (Notebook Cell 24)
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Trains Random Forest with 500 m spatial neighborhood + SRTM elevation/slope on{' '}
                    <span className="font-mono-tabular text-white">2018 → 2022</span> transitions,
                    predicts <span className="font-mono-tabular text-white">2026</span>, and
                    benchmarks forecast accuracy against a{' '}
                    <span className="italic">&quot;Nothing changes&quot;</span> persistence
                    baseline.
                  </p>
                </div>
                <div className="rounded-xl bg-[#101C34]/80 border border-slate-800 p-4 space-y-2">
                  <div className="text-xs font-semibold text-emerald-300">
                    Protocol B · Spatial-Block Cross-Validation (Notebook Cells 31–32)
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Partitions Karnataka into{' '}
                    <span className="font-mono-tabular text-white">0.25° geographic blocks</span>{' '}
                    (holding out block 0 for spatially independent testing) and computes a 9×9
                    confusion matrix yielding Overall Accuracy (OA %), Cohen&apos;s Kappa,
                    Producer&apos;s Accuracy (PA %), and User&apos;s Accuracy (UA %).
                  </p>
                </div>
              </div>

              {validationUploadMsg && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                    validationUploadMsg.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                  }`}
                >
                  {validationUploadMsg.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{validationUploadMsg.text}</span>
                </div>
              )}

              {effectiveValidation?.available ? (
                <div className="rounded-xl bg-[#101C34]/80 border border-emerald-500/35 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        Validated Model Performance Metrics
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Source: {effectiveValidation.source} · {effectiveValidation.methodSummary}
                      </p>
                    </div>
                  </div>

                  {/* Summary KPI Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-lg bg-[#0b1426] border border-slate-800 p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        Overall Accuracy
                      </div>
                      <div className="text-xl font-bold font-mono-tabular text-emerald-400 mt-1">
                        {effectiveValidation.overallAccuracyPct !== undefined
                          ? `${effectiveValidation.overallAccuracyPct}%`
                          : '—'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#0b1426] border border-slate-800 p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        Cohen&apos;s Kappa
                      </div>
                      <div className="text-xl font-bold font-mono-tabular text-sky-400 mt-1">
                        {effectiveValidation.kappa !== undefined ? effectiveValidation.kappa : '—'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#0b1426] border border-slate-800 p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        2026 Holdout Forecast
                      </div>
                      <div className="text-xl font-bold font-mono-tabular text-amber-300 mt-1">
                        {effectiveValidation.holdout2026AccuracyPct !== undefined
                          ? `${effectiveValidation.holdout2026AccuracyPct}%`
                          : '—'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#0b1426] border border-slate-800 p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        Reference Points
                      </div>
                      <div className="text-xl font-bold font-mono-tabular text-white mt-1">
                        {effectiveValidation.totalReferencePoints?.toLocaleString() ?? '—'}
                      </div>
                    </div>
                  </div>

                  {/* Per-Class PA / UA Table */}
                  {effectiveValidation.perClass && effectiveValidation.perClass.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400">
                            <th className="py-1.5 pr-3">Land Cover Class</th>
                            <th className="py-1.5 px-2 text-right">Producer&apos;s Accuracy (PA %)</th>
                            <th className="py-1.5 px-2 text-right">User&apos;s Accuracy (UA %)</th>
                            <th className="py-1.5 pl-2 text-right">Reference Points</th>
                          </tr>
                        </thead>
                        <tbody className="font-mono-tabular">
                          {effectiveValidation.perClass.map((row) => (
                            <tr key={row.className} className="border-b border-slate-800/60">
                              <td className="py-1.5 pr-3 font-sans text-white">{row.className}</td>
                              <td className="py-1.5 px-2 text-right text-sky-300">
                                {row.producerAccuracyPct}%
                              </td>
                              <td className="py-1.5 px-2 text-right text-emerald-300">
                                {row.userAccuracyPct}%
                              </td>
                              <td className="py-1.5 pl-2 text-right text-slate-300">
                                {row.referencePoints.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-[#101C34]/80 border border-slate-700 p-5 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                    <div className="space-y-1.5">
                      <div className="text-sm font-semibold text-white">
                        Validation Results Pending Notebook Execution (No Invented Accuracy)
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {effectiveValidation?.unavailableReason ??
                          'Overall Accuracy, Kappa, Producer/User Accuracy, and 2018→2022→2026 holdout metrics are strictly computed from your Google Earth Engine confusion matrix and are never fabricated.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Upload Confusion Matrix CSV / JSON */}
              <label className="block border border-dashed border-slate-700 hover:border-sky-500/70 rounded-xl p-4 text-center cursor-pointer bg-[#0e1930]/70 transition-colors">
                <input
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  onChange={handleValidationFile}
                  className="hidden"
                />
                <FileUp className="w-5 h-5 text-sky-400 mx-auto mb-1.5" />
                <div className="font-semibold text-white text-xs">
                  Upload Confusion Matrix (CSV or JSON from Notebook Cell 24 / Cell 32)
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Automatically computes OA %, Cohen&apos;s Kappa, PA %, and UA % locally in your
                  browser
                </div>
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
