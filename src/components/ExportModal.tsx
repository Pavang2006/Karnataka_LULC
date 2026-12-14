import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Map as MapIcon,
  X,
} from 'lucide-react';
import {
  AdminUnit,
  AnnualClimateRecord,
  GisLayerDefinition,
  ImportedAdminMetrics,
  NotebookWorkspaceData,
  ValidationReport,
  ViewMode,
} from '../types/gis';
import { generateDistrictStatsCsv } from '../utils/gisLogic';
import {
  exportGeographicalPdfReport,
  renderCartographicMapPng,
  triggerBlobDownload,
  triggerDataUrlDownload,
} from '../utils/exportUtils';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  viewMode: ViewMode;
  activeYear: number;
  districts: AdminUnit[];
  taluks: AdminUnit[];
  selectedUnit: AdminUnit | null;
  activeLayers: GisLayerDefinition[];
  metricsByKey: Record<string, ImportedAdminMetrics>;
  selectedMetrics?: ImportedAdminMetrics;
  climateRecords: AnnualClimateRecord[];
  notebookData: NotebookWorkspaceData;
  validationReport: ValidationReport | null;
  acquisitionSummary: string;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  viewMode,
  activeYear,
  districts,
  taluks,
  selectedUnit,
  activeLayers,
  metricsByKey,
  selectedMetrics,
  climateRecords,
  notebookData,
  validationReport,
  acquisitionSummary,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleDownloadMapPng = (exportMode: ViewMode, year: number, key: string) => {
    setBusyKey(key);
    try {
      const { dataUrl, filename } = renderCartographicMapPng({
        exportMode,
        year,
        districts,
        selectedUnit,
        activeLayers,
        acquisitionSummary:
          exportMode === 'prediction2030'
            ? '2030 Forecast (RF + Markov)'
            : exportMode === 'present'
              ? '2026 YTD Partial Observations'
              : `${year} Satellite Composite`,
        selectedMetrics,
      });
      triggerDataUrlDownload(dataUrl, filename);
      setFeedback(`Exported ${filename}`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadDistrictCsv = (level: 'district' | 'taluk') => {
    const units = level === 'district' ? districts : taluks;
    const csv = generateDistrictStatsCsv(
      units,
      metricsByKey,
      notebookData.district2030,
      activeYear,
      viewMode,
    );
    const filename = `karnataka_${level}_statistics_${
      viewMode === 'prediction2030' ? '2030' : viewMode === 'present' ? '2026_ytd' : activeYear
    }.csv`;
    triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
    setFeedback(`Downloaded ${filename} (${units.length} regions)`);
  };

  const handleDownloadGeoJson = async (kind: 'state' | 'districts' | 'taluks' | 'selected') => {
    setBusyKey(`geo-${kind}`);
    try {
      if (kind === 'selected' && selectedUnit?.geometry) {
        const fc: GeoJSON.FeatureCollection = {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {
                id: selectedUnit.id,
                name: selectedUnit.name,
                level: selectedUnit.level,
                division: selectedUnit.division,
                area_km2: selectedUnit.areaKm2,
              },
              geometry: selectedUnit.geometry,
            },
          ],
        };
        const filename = `karnataka_${selectedUnit.name.toLowerCase().replace(/\s+/g, '_')}.geojson`;
        triggerBlobDownload(
          new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' }),
          filename,
        );
        setFeedback(`Downloaded ${filename}`);
        return;
      }

      const res = await fetch(`/api/exports/boundaries/${kind}`);
      if (!res.ok) throw new Error('Boundary download failed.');
      const blob = await res.blob();
      const filename = `karnataka_${kind}_boundaries.geojson`;
      triggerBlobDownload(blob, filename);
      setFeedback(`Downloaded ${filename}`);
    } catch {
      setFeedback('Could not download GeoJSON boundary file.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadPdf = () => {
    setBusyKey('pdf');
    try {
      const { dataUrl } = renderCartographicMapPng({
        exportMode: viewMode,
        year: activeYear,
        districts,
        selectedUnit,
        activeLayers,
        acquisitionSummary,
        selectedMetrics,
      });
      const filename = exportGeographicalPdfReport({
        mode: viewMode,
        year: activeYear,
        selectedUnit,
        selectedMetrics,
        climateRecords,
        historyLulc: notebookData.historyLulc,
        prediction2030: notebookData.prediction2030,
        validationReport: notebookData.validationReport ?? validationReport,
        mapPngDataUrl: dataUrl,
      });
      setFeedback(`Generated PDF report: ${filename}`);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-[#0B1426] border border-slate-700/90 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 bg-[#09101f]">
          <div className="flex items-center gap-2.5">
            <Download className="w-4.5 h-4.5 text-emerald-400" />
            <div>
              <h2 id="export-modal-title" className="text-sm font-semibold text-white">
                Export Maps, Datasets &amp; Geographical Reports
              </h2>
              <p className="text-[11px] text-slate-400">
                Download cartographic PNGs, district CSV tables, GeoJSON boundaries, and PDF reports
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto gis-scroll space-y-4 text-xs text-slate-200">
          {feedback && (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 flex items-center gap-2 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* 1. Cartographic Map PNGs */}
          <div className="rounded-xl bg-[#101C34]/80 border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <ImageIcon className="w-4 h-4 text-sky-400" />
              <span>Cartographic Map Snapshots (High-Res PNG)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={busyKey === 'png-hist'}
                onClick={() => handleDownloadMapPng('historical', activeYear, 'png-hist')}
                className="flex flex-col items-start gap-0.5 p-3 rounded-lg bg-[#0b1426] hover:bg-slate-800/80 border border-slate-700 text-left transition-colors"
              >
                <span className="font-semibold text-sky-300">Historical LULC ({activeYear})</span>
                <span className="text-[10px] text-slate-400">Satellite observation PNG</span>
              </button>
              <button
                type="button"
                disabled={busyKey === 'png-pres'}
                onClick={() => handleDownloadMapPng('present', 2026, 'png-pres')}
                className="flex flex-col items-start gap-0.5 p-3 rounded-lg bg-[#0b1426] hover:bg-slate-800/80 border border-slate-700 text-left transition-colors"
              >
                <span className="font-semibold text-emerald-300">Present Map (2026 YTD)</span>
                <span className="text-[10px] text-slate-400">Marked partial-year PNG</span>
              </button>
              <button
                type="button"
                disabled={busyKey === 'png-2030'}
                onClick={() => handleDownloadMapPng('prediction2030', 2030, 'png-2030')}
                className="flex flex-col items-start gap-0.5 p-3 rounded-lg bg-[#0b1426] hover:bg-slate-800/80 border border-amber-500/40 text-left transition-colors"
              >
                <span className="font-semibold text-amber-300">2030 Prediction Map</span>
                <span className="text-[10px] text-slate-400">Model forecast PNG</span>
              </button>
            </div>
          </div>

          {/* 2. District & Taluk CSV Statistics */}
          <div className="rounded-xl bg-[#101C34]/80 border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              <span>Regional Statistics Tables (CSV)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleDownloadDistrictCsv('district')}
                className="flex items-center justify-between p-3 rounded-lg bg-[#0b1426] hover:bg-slate-800/80 border border-slate-700 transition-colors"
              >
                <div className="text-left">
                  <div className="font-semibold text-white">District-Wise Statistics CSV</div>
                  <div className="text-[10px] text-slate-400">
                    {districts.length} districts · real geodesic areas &amp; loaded metrics
                  </div>
                </div>
                <Download className="w-4 h-4 text-emerald-400 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => handleDownloadDistrictCsv('taluk')}
                className="flex items-center justify-between p-3 rounded-lg bg-[#0b1426] hover:bg-slate-800/80 border border-slate-700 transition-colors"
              >
                <div className="text-left">
                  <div className="font-semibold text-white">Taluk-Wise Statistics CSV</div>
                  <div className="text-[10px] text-slate-400">
                    {taluks.length} taluks · parent district &amp; live metrics
                  </div>
                </div>
                <Download className="w-4 h-4 text-emerald-400 shrink-0" />
              </button>
            </div>
          </div>

          {/* 3. GeoJSON Vector Boundaries */}
          <div className="rounded-xl bg-[#101C34]/80 border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <MapIcon className="w-4 h-4 text-indigo-400" />
              <span>GeoJSON Vector Boundaries (EPSG:4326)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleDownloadGeoJson('state')}
                className="px-3 py-2 rounded-lg bg-[#0b1426] hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium"
              >
                Karnataka State (.geojson)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadGeoJson('districts')}
                className="px-3 py-2 rounded-lg bg-[#0b1426] hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium"
              >
                All 30 Districts (.geojson)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadGeoJson('taluks')}
                className="px-3 py-2 rounded-lg bg-[#0b1426] hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium"
              >
                All 228 Taluks (.geojson)
              </button>
              {selectedUnit?.geometry && (
                <button
                  type="button"
                  onClick={() => handleDownloadGeoJson('selected')}
                  className="px-3 py-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-200 font-medium"
                >
                  Selected: {selectedUnit.name} (.geojson)
                </button>
              )}
            </div>
          </div>

          {/* 4. Full PDF Geographical Report */}
          <div className="rounded-xl bg-[#101C34]/80 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <FileText className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-white">
                  Full Geographical Intelligence Report (PDF)
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Includes embedded Karnataka cartographic map, live soil/SRTM/ERA5 metrics,
                  2016–2026 YTD climate archive, 2030 prediction summary, and validation status.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey === 'pdf'}
              onClick={handleDownloadPdf}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{busyKey === 'pdf' ? 'Building PDF...' : 'Download PDF Report'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
