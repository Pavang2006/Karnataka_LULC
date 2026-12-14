import React, { useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Check,
  Database,
  FileSpreadsheet,
  Globe2,
  Map as MapIcon,
  ShieldCheck,
  X,
} from 'lucide-react';
import { GIS_LAYERS } from '../data/layers';
import {
  CustomTileEndpoint,
  District2030ComparisonRow,
  HistoricalLulcYearRow,
  ImportedAdminMetrics,
  Prediction2030ClassRow,
  ValidationReport,
} from '../types/gis';
import {
  isValidTileUrlTemplate,
  mergeImportedMetrics,
  parseDistrict2030Csv,
  parseHistoryLulcCsv,
  parseNotebookCsvMetrics,
  parsePrediction2030Csv,
  parseValidationInput,
} from '../utils/gisLogic';

interface DataConnectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportCsvMetrics: (metrics: Record<string, ImportedAdminMetrics>) => void;
  onImportHistoryLulc: (rows: HistoricalLulcYearRow[], sourceFile: string) => void;
  onImportPrediction2030: (rows: Prediction2030ClassRow[], sourceFile: string) => void;
  onImportDistrict2030: (rows: District2030ComparisonRow[], sourceFile: string) => void;
  onImportValidation: (report: ValidationReport) => void;
  onImportGeoJson: (geoJson: GeoJSON.GeoJsonObject, filename: string) => void;
  customTileEndpoints: Record<string, CustomTileEndpoint>;
  onSaveTileEndpoint: (endpoint: CustomTileEndpoint) => void;
  onRemoveTileEndpoint: (layerId: string) => void;
  importedRecordCount: number;
  loadedNotebookFiles: string[];
  customGeoJsonName: string | null;
}

type ConnectorTab = 'bundle' | 'geojson' | 'tiles' | 'validation';

export const DataConnectorModal: React.FC<DataConnectorModalProps> = ({
  isOpen,
  onClose,
  onImportCsvMetrics,
  onImportHistoryLulc,
  onImportPrediction2030,
  onImportDistrict2030,
  onImportValidation,
  onImportGeoJson,
  customTileEndpoints,
  onSaveTileEndpoint,
  onRemoveTileEndpoint,
  importedRecordCount,
  loadedNotebookFiles,
  customGeoJsonName,
}) => {
  const [activeTab, setActiveTab] = useState<ConnectorTab>('bundle');
  const [selectedLayerId, setSelectedLayerId] = useState<string>('pred-lulc-2030');
  const [tileUrlInput, setTileUrlInput] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!isOpen) return null;

  const routeSingleCsv = (text: string, filename: string): string | null => {
    const lower = filename.toLowerCase();

    // 1. Historical 2016–2026 LULC time-series
    const historyRows = parseHistoryLulcCsv(text, filename);
    if (historyRows.length >= 2) {
      onImportHistoryLulc(historyRows, filename);
      return `${filename} (${historyRows.length} historical years)`;
    }

    // 2. 2030 Prediction summary (Actual 2026 vs Trend / Markov / RF 2030)
    const predRows = parsePrediction2030Csv(text, filename);
    if (predRows.length > 0) {
      onImportPrediction2030(predRows, filename);
      return `${filename} (${predRows.length} 2030 classes)`;
    }

    // 3. District 2026 vs 2030 table
    const dist2030Rows = parseDistrict2030Csv(text, filename);
    if (dist2030Rows.length > 0) {
      onImportDistrict2030(dist2030Rows, filename);
      return `${filename} (${dist2030Rows.length} district forecasts)`;
    }

    // 4. Regional zonal metrics (table_land_types.csv, table_forest.csv, table_soil_fertility.csv, table_environment.csv, table_hotspot.csv)
    const metrics = parseNotebookCsvMetrics(text, filename);
    const count = Object.keys(metrics).length;
    if (count > 0) {
      onImportCsvMetrics(metrics);
      return `${filename} (${count} regions)`;
    }

    // 5. Fallback: confusion matrix CSV
    if (lower.includes('confusion') || lower.includes('valid') || lower.includes('accuracy')) {
      const valReport = parseValidationInput(text, filename);
      if (valReport) {
        onImportValidation(valReport);
        return `${filename} (OA: ${valReport.overallAccuracyPct}%)`;
      }
    }

    return null;
  };

  const handleBundleOrCsvUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    const importedSummary: string[] = [];
    let mergedRegional: Record<string, ImportedAdminMetrics> = {};

    try {
      for (const file of files) {
        if (file.name.toLowerCase().endsWith('.zip')) {
          const zip = await JSZip.loadAsync(file);
          const entries = Object.values(zip.files).filter(
            (entry) => !entry.dir && entry.name.toLowerCase().endsWith('.csv'),
          );
          for (const entry of entries) {
            const baseName = entry.name.split('/').pop() ?? entry.name;
            const csvText = await entry.async('string');

            const h = parseHistoryLulcCsv(csvText, baseName);
            if (h.length >= 2) {
              onImportHistoryLulc(h, baseName);
              importedSummary.push(`${baseName} (${h.length} yrs)`);
              continue;
            }
            const p = parsePrediction2030Csv(csvText, baseName);
            if (p.length > 0) {
              onImportPrediction2030(p, baseName);
              importedSummary.push(`${baseName} (${p.length} classes)`);
              continue;
            }
            const d30 = parseDistrict2030Csv(csvText, baseName);
            if (d30.length > 0) {
              onImportDistrict2030(d30, baseName);
              importedSummary.push(`${baseName} (${d30.length} districts)`);
              continue;
            }
            const m = parseNotebookCsvMetrics(csvText, baseName);
            if (Object.keys(m).length > 0) {
              mergedRegional = mergeImportedMetrics(mergedRegional, m);
              importedSummary.push(`${baseName} (${Object.keys(m).length} rows)`);
            }
          }
        } else {
          const text = await file.text();
          const summary = routeSingleCsv(text, file.name);
          if (summary) importedSummary.push(summary);
        }
      }

      if (Object.keys(mergedRegional).length > 0) {
        onImportCsvMetrics(mergedRegional);
      }

      if (importedSummary.length === 0) {
        setStatusMessage({
          type: 'error',
          text: 'No recognized notebook CSV tables found. Upload Karnataka_LULC_outputs.zip or individual table_*.csv files from Colab Cell 36.',
        });
      } else {
        setStatusMessage({
          type: 'success',
          text: `Loaded ${importedSummary.length} table(s): ${importedSummary.join(' · ')}`,
        });
      }
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Could not extract or parse the selected ZIP/CSV file.',
      });
    }
    event.target.value = '';
  };

  const handleValidationUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseValidationInput(text, file.name);
      if (!parsed) {
        setStatusMessage({
          type: 'error',
          text: 'Unrecognized validation file. Upload a Cell 32 confusion matrix CSV or JSON.',
        });
        return;
      }
      onImportValidation(parsed);
      setStatusMessage({
        type: 'success',
        text: `Loaded model validation from ${file.name} (OA: ${parsed.overallAccuracyPct ?? '—'}%, Kappa: ${parsed.kappa ?? '—'}).`,
      });
    } catch {
      setStatusMessage({ type: 'error', text: 'Could not read the selected validation file.' });
    }
    event.target.value = '';
  };

  const handleGeoJsonUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as GeoJSON.GeoJsonObject;
      if (!parsed || typeof parsed !== 'object' || !('type' in parsed)) {
        setStatusMessage({
          type: 'error',
          text: 'Invalid GeoJSON file. Expected a FeatureCollection or Geometry object.',
        });
        return;
      }
      onImportGeoJson(parsed, file.name);
      setStatusMessage({
        type: 'success',
        text: `Loaded vector boundary overlay from ${file.name}.`,
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Failed to parse GeoJSON. Ensure the file is valid JSON.',
      });
    }
    event.target.value = '';
  };

  const handleSaveTileUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidTileUrlTemplate(tileUrlInput)) {
      setStatusMessage({
        type: 'error',
        text: 'Enter a valid http(s) XYZ tile URL containing {z}, {x}, and {y}.',
      });
      return;
    }
    onSaveTileEndpoint({
      layerId: selectedLayerId,
      tileUrl: tileUrlInput.trim(),
    });
    const layer = GIS_LAYERS.find((l) => l.id === selectedLayerId);
    setStatusMessage({
      type: 'success',
      text: `Connected live XYZ raster endpoint for ${layer?.name ?? selectedLayerId}.`,
    });
    setTileUrlInput('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-connector-title"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-[#0B1426] border border-slate-700/90 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-4.5 h-4.5 text-sky-400" />
            <div>
              <h2 id="data-connector-title" className="text-sm font-semibold text-white">
                Notebook Data, 2030 Exports &amp; Live Raster Integration
              </h2>
              <p className="text-xs text-slate-400">
                Upload Karnataka_LULC_outputs.zip (Cell 36), individual CSVs, validation matrices, or GEE tiles
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close data integration dialog"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-slate-800 flex items-center gap-2 overflow-x-auto">
          {[
            { id: 'bundle' as const, label: 'Colab ZIP & CSVs', icon: Archive },
            { id: 'validation' as const, label: 'Validation Matrix', icon: ShieldCheck },
            { id: 'geojson' as const, label: 'Vector GeoJSON', icon: MapIcon },
            { id: 'tiles' as const, label: 'GEE / 2030 XYZ Tiles', icon: Globe2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setStatusMessage(null);
                }}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'border-sky-400 text-sky-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto gis-scroll space-y-4 text-xs text-slate-300">
          {statusMessage && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
              }`}
            >
              {statusMessage.type === 'success' && <Check className="w-4 h-4 shrink-0" />}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {activeTab === 'bundle' && (
            <div className="space-y-3">
              <p className="leading-relaxed text-slate-300">
                Drop your complete{' '}
                <span className="font-mono-tabular text-sky-300">Karnataka_LULC_outputs.zip</span>{' '}
                bundle exported by Cell 36 of{' '}
                <span className="font-mono-tabular text-white">
                  Karnataka_LULC_Analysis_2026_2030.ipynb
                </span>{' '}
                (or select multiple CSV tables at once). All tables are routed automatically:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] bg-[#0e1930] border border-slate-800 rounded-lg p-3">
                <div>
                  <span className="font-mono-tabular text-sky-300">table_history_2016_2026.csv</span>
                  <span className="text-slate-400"> · Historical 2016–2026 trends</span>
                </div>
                <div>
                  <span className="font-mono-tabular text-amber-300">table_prediction_2030.csv</span>
                  <span className="text-slate-400"> · RF / Markov / Trend 2030</span>
                </div>
                <div>
                  <span className="font-mono-tabular text-amber-300">table_district_2026_vs_2030.csv</span>
                  <span className="text-slate-400"> · District 2030 hotspots</span>
                </div>
                <div>
                  <span className="font-mono-tabular text-emerald-300">table_land_types.csv</span>
                  <span className="text-slate-400"> · ESA WorldCover 10 m %</span>
                </div>
                <div>
                  <span className="font-mono-tabular text-emerald-300">table_forest.csv</span>
                  <span className="text-slate-400"> · Hansen forest cover &amp; loss</span>
                </div>
                <div>
                  <span className="font-mono-tabular text-emerald-300">table_soil_fertility.csv</span>
                  <span className="text-slate-400"> · SoilGrids &amp; fertility score</span>
                </div>
              </div>

              <label className="block border border-dashed border-slate-700 hover:border-sky-500/60 rounded-lg p-5 text-center cursor-pointer bg-[#101C34]/70 transition-colors">
                <input
                  type="file"
                  multiple
                  accept=".zip,.csv,application/zip,text/csv"
                  onChange={handleBundleOrCsvUpload}
                  className="hidden"
                />
                <FileSpreadsheet className="w-6 h-6 text-sky-400 mx-auto mb-2" />
                <div className="font-semibold text-white">
                  Select Karnataka_LULC_outputs.zip or CSV Files
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Parsed 100% locally in your browser · Regional rows loaded: {importedRecordCount}
                </div>
              </label>

              {loadedNotebookFiles.length > 0 && (
                <div className="text-[11px] text-emerald-300">
                  Loaded notebook tables: {loadedNotebookFiles.join(', ')}
                </div>
              )}
            </div>
          )}

          {activeTab === 'validation' && (
            <div className="space-y-3">
              <p className="leading-relaxed text-slate-300">
                Upload the 9×9 confusion matrix exported from{' '}
                <span className="font-mono-tabular text-sky-300">Cell 32 (Spatial-Block CV)</span>{' '}
                or a JSON file containing{' '}
                <span className="font-mono-tabular text-amber-300">
                  holdout2026AccuracyPct / persistenceBaselinePct
                </span>{' '}
                from Cell 24. Overall Accuracy, Kappa, PA %, and UA % are calculated directly from
                your matrix.
              </p>
              <label className="block border border-dashed border-slate-700 hover:border-emerald-500/60 rounded-lg p-5 text-center cursor-pointer bg-[#101C34]/70 transition-colors">
                <input
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  onChange={handleValidationUpload}
                  className="hidden"
                />
                <ShieldCheck className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                <div className="font-semibold text-white">
                  Select Confusion Matrix CSV or Validation JSON
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Updates the Model Validation tab &amp; PDF Report immediately
                </div>
              </label>
            </div>
          )}

          {activeTab === 'geojson' && (
            <div className="space-y-3">
              <p className="leading-relaxed text-slate-300">
                Overlay additional polygon boundaries exported from{' '}
                <span className="font-mono-tabular text-sky-300">FAO/GAUL/2025/level2</span> or your
                converted <span className="font-mono-tabular text-sky-300">KGIS Taluk.zip</span>{' '}
                shapefile (EPSG:4326 GeoJSON).
              </p>

              <label className="block border border-dashed border-slate-700 hover:border-sky-500/60 rounded-lg p-5 text-center cursor-pointer bg-[#101C34]/70 transition-colors">
                <input
                  type="file"
                  accept=".geojson,.json,application/geo+json,application/json"
                  onChange={handleGeoJsonUpload}
                  className="hidden"
                />
                <MapIcon className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                <div className="font-semibold text-white">Select GeoJSON Boundary File</div>
                <div className="text-[11px] text-slate-400 mt-1">
                  {customGeoJsonName
                    ? `Active custom layer: ${customGeoJsonName}`
                    : 'Defaulting to built-in official Karnataka GeoJSON (30 districts · 228 taluks)'}
                </div>
              </label>
            </div>
          )}

          {activeTab === 'tiles' && (
            <div className="space-y-4">
              <p className="leading-relaxed text-slate-300">
                Register a live Google Earth Engine{' '}
                <span className="font-mono-tabular text-sky-300">getMapId()</span> tile URL (e.g.,{' '}
                <span className="font-mono-tabular text-amber-300">ka_lulc_2030_from2026</span> or{' '}
                <span className="font-mono-tabular text-emerald-300">ka_lulc_2026</span>) or a
                Cloud-Optimized GeoTIFF XYZ tile server for any GIS layer.
              </p>

              <form onSubmit={handleSaveTileUrl} className="space-y-3">
                <div>
                  <label
                    htmlFor="connector-layer-select"
                    className="block text-[11px] font-medium text-slate-300 mb-1"
                  >
                    Target GIS Layer
                  </label>
                  <select
                    id="connector-layer-select"
                    value={selectedLayerId}
                    onChange={(e) => setSelectedLayerId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#111D35] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                  >
                    {GIS_LAYERS.map((layer) => (
                      <option key={layer.id} value={layer.id}>
                        {layer.name} ({layer.category.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="connector-tile-url"
                    className="block text-[11px] font-medium text-slate-300 mb-1"
                  >
                    XYZ Tile URL Template
                  </label>
                  <input
                    id="connector-tile-url"
                    type="url"
                    value={tileUrlInput}
                    onChange={(e) => setTileUrlInput(e.target.value)}
                    placeholder="https://earthengine.googleapis.com/v1/.../tiles/{z}/{x}/{y}"
                    className="w-full h-9 px-3 rounded-lg bg-[#111D35] border border-slate-700 text-xs font-mono-tabular text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                  />
                </div>

                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors"
                >
                  Save Raster Tile Endpoint
                </button>
              </form>

              {Object.keys(customTileEndpoints).length > 0 && (
                <div className="pt-2 border-t border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-200">
                    Connected Raster Endpoints
                  </div>
                  {Object.values(customTileEndpoints).map((ep) => {
                    const layer = GIS_LAYERS.find((l) => l.id === ep.layerId);
                    return (
                      <div
                        key={ep.layerId}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#101C34] border border-slate-800"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-white font-medium truncate">
                            {layer?.name ?? ep.layerId}
                          </div>
                          <div className="text-[10px] font-mono-tabular text-slate-400 truncate">
                            {ep.tileUrl}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveTileEndpoint(ep.layerId)}
                          className="text-[11px] text-rose-400 hover:text-rose-300 shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
