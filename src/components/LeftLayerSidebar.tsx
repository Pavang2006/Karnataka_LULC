import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Database,
  Eye,
  EyeOff,
  History,
  Info,
  Layers,
  MapPin,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { GIS_LAYERS, LAYER_CATEGORIES } from '../data/layers';
import {
  ActiveLayerConfig,
  ComparePresetId,
  CustomTileEndpoint,
  LayerCategoryId,
  ResolvedRasterLayer,
  ViewMode,
} from '../types/gis';

interface LeftLayerSidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  activeLayers: ActiveLayerConfig[];
  resolvedLayers: Record<string, ResolvedRasterLayer>;
  onToggleLayer: (layerId: string) => void;
  onToggleLayerVisibility: (layerId: string) => void;
  onChangeSingleLayerOpacity: (layerId: string, opacity: number) => void;
  onReorderLayer: (layerId: string, direction: 'up' | 'down') => void;
  onClearAllLayers: () => void;
  showStateBoundary: boolean;
  onToggleStateBoundary: () => void;
  showDistrictBoundaries: boolean;
  onToggleDistrictBoundaries: () => void;
  showTalukBoundaries: boolean;
  onToggleTalukBoundaries: () => void;
  showAdminLabels: boolean;
  onToggleAdminLabels: () => void;
  districtCount: number;
  talukCount: number;
  customTileEndpoints: Record<string, CustomTileEndpoint>;
  onOpenDataConnector: () => void;
  onQuickCompare: (preset: ComparePresetId) => void;
  viewMode: ViewMode;
  hasCustomGeoJson: boolean;
}

export const LeftLayerSidebar: React.FC<LeftLayerSidebarProps> = ({
  isOpen,
  onCloseMobile,
  activeLayers,
  resolvedLayers,
  onToggleLayer,
  onToggleLayerVisibility,
  onChangeSingleLayerOpacity,
  onReorderLayer,
  onClearAllLayers,
  showStateBoundary,
  onToggleStateBoundary,
  showDistrictBoundaries,
  onToggleDistrictBoundaries,
  showTalukBoundaries,
  onToggleTalukBoundaries,
  showAdminLabels,
  onToggleAdminLabels,
  districtCount,
  talukCount,
  customTileEndpoints,
  onOpenDataConnector,
  onQuickCompare,
  viewMode,
  hasCustomGeoJson,
}) => {
  const [expandedCategories, setExpandedCategories] = useState<Record<LayerCategoryId, boolean>>({
    lulc: true,
    soil: true,
    forest: false,
    vegetation: false,
    environment: false,
    prediction: false,
  });
  const [expandedInfoId, setExpandedInfoId] = useState<string | null>(null);
  const [layerFilter, setLayerFilter] = useState('');

  // Auto-expand GeoAI Prediction category when switching to 2030 Prediction mode,
  // or Forest & Vegetation categories in Historical mode
  useEffect(() => {
    if (viewMode === 'prediction2030') {
      setExpandedCategories((prev) => ({ ...prev, prediction: true }));
    } else if (viewMode === 'historical') {
      setExpandedCategories((prev) => ({ ...prev, forest: true, vegetation: true }));
    }
  }, [viewMode]);

  const activeLayerIds = useMemo(() => activeLayers.map((l) => l.layerId), [activeLayers]);

  const toggleCategory = (id: LayerCategoryId) => {
    setExpandedCategories((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredByCategory = useMemo(() => {
    const q = layerFilter.trim().toLowerCase();
    return LAYER_CATEGORIES.map((category) => {
      const layers = GIS_LAYERS.filter((layer) => {
        if (layer.category !== category.id) return false;
        if (!q) return true;
        return (
          layer.name.toLowerCase().includes(q) ||
          layer.datasetSource.toLowerCase().includes(q) ||
          layer.description.toLowerCase().includes(q) ||
          category.title.toLowerCase().includes(q)
        );
      });
      return { category, layers };
    }).filter((group) => group.layers.length > 0);
  }, [layerFilter]);

  const activeStackTopFirst = useMemo(() => [...activeLayers].reverse(), [activeLayers]);

  if (!isOpen) return null;

  return (
    <aside
      aria-label="GIS Layer Controls"
      className="fixed lg:relative inset-y-14 lg:inset-y-0 left-0 z-30 w-[308px] max-w-[86vw] bg-[#0B1426] border-r border-slate-800/90 flex flex-col h-[calc(100%-3.5rem)] lg:h-full shrink-0 shadow-2xl lg:shadow-none"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 text-sky-400 shrink-0" />
          <h2 className="text-sm font-semibold text-white truncate">Map Layers</h2>
          <span className="text-xs text-slate-400 font-mono-tabular">
            · {activeLayers.length} active
          </span>
        </div>

        <div className="flex items-center gap-1">
          {activeLayers.length > 0 && (
            <button
              type="button"
              onClick={onClearAllLayers}
              className="text-[11px] font-medium text-slate-400 hover:text-sky-300 px-1.5 py-1 rounded transition-colors"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close layer panel"
            className="lg:hidden h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Layer Search Filter */}
      <div className="px-3.5 py-2.5 border-b border-slate-800/80 shrink-0">
        <div className="relative flex items-center">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={layerFilter}
            onChange={(e) => setLayerFilter(e.target.value)}
            placeholder="Filter 30 GIS layers..."
            aria-label="Filter GIS layers"
            className="w-full h-8 pl-8 pr-7 rounded-md bg-[#111D35] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500/70"
          />
          {layerFilter && (
            <button
              type="button"
              onClick={() => setLayerFilter('')}
              aria-label="Clear layer filter"
              className="absolute right-2 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto gis-scroll">
        {/* Historical Change Detection Quick Strip */}
        {viewMode === 'historical' && (
          <section className="px-3.5 py-2.5 border-b border-slate-800/80 bg-[#0d192f]/80 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold text-sky-300 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>Historical Change Detection (2016–2025)</span>
              </h3>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'forest-loss', label: 'Forest Loss' },
                { id: 'forest-gain', label: 'Forest Gain' },
                { id: 'veg-ndvi', label: 'NDVI Trend' },
                { id: 'env-water-resources', label: 'Water Bodies' },
                { id: 'lulc-builtup', label: 'Urban / LULC' },
              ].map((item) => {
                const enabled = activeLayerIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onToggleLayer(item.id)}
                    className={`px-2 py-1 rounded text-[10px] font-medium border transition-colors ${
                      enabled
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                        : 'bg-[#0B1426] border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {enabled ? '✓ ' : '+ '}
                    {item.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onQuickCompare('2016-vs-2025')}
              className="w-full py-1.5 rounded bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-[11px] font-medium text-sky-200 flex items-center justify-center gap-1.5 transition-colors"
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span>Open 2016 vs 2025 Split-Screen Compare</span>
            </button>
          </section>
        )}

        {/* Administrative Vector Boundaries */}
        <section className="px-4 py-3 border-b border-slate-800/80">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-sky-400" />
              <span>Administrative Boundaries</span>
            </h3>
            <span className="text-[11px] text-slate-400">
              {hasCustomGeoJson ? 'Custom GeoJSON' : 'Real GeoJSON'}
            </span>
          </div>

          <div className="space-y-1">
            <label className="flex items-center justify-between gap-2 py-1 px-2 rounded-md hover:bg-slate-800/50 cursor-pointer">
              <span className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={showStateBoundary}
                  onChange={onToggleStateBoundary}
                  className="rounded border-slate-600 bg-slate-900 accent-sky-400 h-3.5 w-3.5"
                />
                <span>Karnataka state boundary</span>
              </span>
              <span className="w-4 h-0.5 bg-sky-400 inline-block" aria-hidden="true" />
            </label>

            <label className="flex items-center justify-between gap-2 py-1 px-2 rounded-md hover:bg-slate-800/50 cursor-pointer">
              <span className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={showDistrictBoundaries}
                  onChange={onToggleDistrictBoundaries}
                  className="rounded border-slate-600 bg-slate-900 accent-sky-400 h-3.5 w-3.5"
                />
                <span>District boundaries ({districtCount})</span>
              </span>
              <span className="w-4 h-0.5 bg-slate-200/80 inline-block" aria-hidden="true" />
            </label>

            <label className="flex items-center justify-between gap-2 py-1 px-2 rounded-md hover:bg-slate-800/50 cursor-pointer">
              <span className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={showTalukBoundaries}
                  onChange={onToggleTalukBoundaries}
                  className="rounded border-slate-600 bg-slate-900 accent-amber-400 h-3.5 w-3.5"
                />
                <span>Taluk boundaries ({talukCount})</span>
              </span>
              <span
                className="w-4 h-0 border-t border-dashed border-amber-300 inline-block"
                aria-hidden="true"
              />
            </label>

            <label className="flex items-center justify-between gap-2 py-1 px-2 rounded-md hover:bg-slate-800/50 cursor-pointer">
              <span className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={showAdminLabels}
                  onChange={onToggleAdminLabels}
                  className="rounded border-slate-600 bg-slate-900 accent-slate-300 h-3.5 w-3.5"
                />
                <span>Boundary name labels</span>
              </span>
              {showAdminLabels ? (
                <Eye className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-600" />
              )}
            </label>
          </div>
        </section>

        {/* Active Layer Stack: Reorder, Visibility & Individual Transparency */}
        {activeStackTopFirst.length > 0 && (
          <section
            aria-label="Active layer order and opacity"
            className="px-3.5 py-3 border-b border-slate-800/80 bg-[#0E1930]/70 space-y-2"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-sky-300">Active Layer Stack</h3>
              <span className="text-[10px] text-slate-400">Top rendered first</span>
            </div>

            <div className="space-y-2">
              {activeStackTopFirst.map((cfg, visualIdx) => {
                const def = GIS_LAYERS.find((l) => l.id === cfg.layerId);
                if (!def) return null;
                const resolved = resolvedLayers[cfg.layerId];
                const isCustom = Boolean(customTileEndpoints[cfg.layerId]?.tileUrl);
                const isUnavailable = !isCustom && resolved && !resolved.available;
                const isTop = visualIdx === 0;
                const isBottom = visualIdx === activeStackTopFirst.length - 1;
                const isModelPred =
                  resolved?.observationType === 'model-prediction' || def.category === 'prediction';

                return (
                  <div
                    key={cfg.layerId}
                    className="rounded-md bg-[#0B1426] border border-slate-800 px-2.5 py-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0 border border-white/15"
                          style={{ backgroundColor: def.swatchColor }}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-medium text-white truncate">{def.name}</span>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onReorderLayer(cfg.layerId, 'up')}
                          disabled={isTop}
                          aria-label={`Move ${def.name} layer up`}
                          title="Move layer up"
                          className="h-6 w-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onReorderLayer(cfg.layerId, 'down')}
                          disabled={isBottom}
                          aria-label={`Move ${def.name} layer down`}
                          title="Move layer down"
                          className="h-6 w-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleLayerVisibility(cfg.layerId)}
                          aria-label={cfg.visible ? `Hide ${def.name}` : `Show ${def.name}`}
                          title={cfg.visible ? 'Hide layer' : 'Show layer'}
                          className="h-6 w-6 rounded flex items-center justify-center text-slate-400 hover:text-sky-300 hover:bg-slate-800"
                        >
                          {cfg.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleLayer(cfg.layerId)}
                          aria-label={`Remove ${def.name}`}
                          title="Disable layer"
                          className="h-6 w-6 rounded flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {resolved?.acquisitionDate && (
                      <div className="flex items-center justify-between text-[10px]">
                        <span
                          className={
                            isModelPred
                              ? 'text-amber-300 font-medium'
                              : resolved.isPartialYear
                                ? 'text-emerald-300 font-medium'
                                : 'text-slate-400'
                          }
                        >
                          {isModelPred
                            ? 'Model Prediction'
                            : resolved.isPartialYear
                              ? '2026 Partial YTD Obs.'
                              : 'Satellite Observation'}
                        </span>
                        <span className="font-mono-tabular text-slate-400 truncate max-w-[140px]">
                          {resolved.acquisitionDate}
                        </span>
                      </div>
                    )}

                    {isUnavailable ? (
                      <div className="flex items-start gap-1.5 text-[10px] text-amber-300/90 leading-snug min-w-0">
                        <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                          {resolved.reason}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-400 shrink-0">Opacity</span>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={cfg.opacity}
                          onChange={(e) =>
                            onChangeSingleLayerOpacity(cfg.layerId, Number(e.target.value))
                          }
                          aria-label={`${def.name} transparency`}
                          className="flex-1 gis-range"
                        />
                        <span className="font-mono-tabular text-[10px] text-sky-300 w-7 text-right">
                          {Math.round(cfg.opacity * 100)}%
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 6 Expandable GIS Layer Categories */}
        <div className="divide-y divide-slate-800/80">
          {filteredByCategory.map(({ category, layers }) => {
            const isExpanded = Boolean(layerFilter.trim()) || expandedCategories[category.id];
            const activeCount = layers.filter((l) => activeLayerIds.includes(l.id)).length;
            const isModeHighlighted =
              viewMode === 'prediction2030' && category.id === 'prediction';

            return (
              <section key={category.id} className="py-1">
                <button
                  type="button"
                  onClick={() => toggleCategory(category.id)}
                  aria-expanded={isExpanded}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span
                        className={`text-xs font-semibold truncate ${
                          isModeHighlighted ? 'text-amber-300' : 'text-slate-100'
                        }`}
                      >
                        {category.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 pl-5 truncate mt-0.5">
                      {category.subtitle}
                    </p>
                  </div>

                  {activeCount > 0 && (
                    <span className="font-mono-tabular text-[11px] font-medium text-sky-300 shrink-0">
                      {activeCount}/{layers.length}
                    </span>
                  )}
                </button>

                {isExpanded && (
                  <ul className="px-3 pb-2.5 space-y-0.5">
                    {layers.map((layer) => {
                      const checked = activeLayerIds.includes(layer.id);
                      const hasCustomTile = Boolean(customTileEndpoints[layer.id]?.tileUrl);
                      const resolved = resolvedLayers[layer.id];
                      const showInfo = expandedInfoId === layer.id;

                      const gradientStyle =
                        layer.renderType === 'continuous' && layer.palette.length > 1
                          ? {
                              background: `linear-gradient(90deg, ${layer.palette.join(', ')})`,
                            }
                          : { backgroundColor: layer.swatchColor };

                      const statusSubtext = hasCustomTile
                        ? 'Custom XYZ raster connected'
                        : resolved
                          ? resolved.available
                            ? `${resolved.protocol === 'wms' ? 'Live WMS' : 'Live XYZ'}${
                                resolved.acquisitionDate ? ` · ${resolved.acquisitionDate}` : ''
                              }`
                            : layer.category === 'prediction'
                              ? 'Model prediction · awaiting GEE asset'
                              : 'Requires GEE / external dataset'
                          : layer.category === 'prediction'
                            ? 'Model prediction (RF / Markov)'
                            : layer.rangeLabel ?? layer.unit ?? 'GIS raster layer';

                      return (
                        <li key={layer.id} className="rounded-md">
                          <div
                            className={`flex items-start gap-2 px-2.5 py-2 rounded-md transition-colors ${
                              checked
                                ? 'bg-sky-500/12 text-white'
                                : 'text-slate-300 hover:bg-slate-800/45 hover:text-slate-100'
                            }`}
                          >
                            <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => onToggleLayer(layer.id)}
                                className="mt-0.5 rounded border-slate-600 bg-slate-900 accent-sky-400 h-3.5 w-3.5 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-medium truncate">{layer.name}</span>
                                  <span
                                    className="h-2.5 w-6 rounded-sm border border-white/15 shrink-0"
                                    style={gradientStyle}
                                    aria-hidden="true"
                                  />
                                </div>
                                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                  {statusSubtext}
                                </div>
                              </div>
                            </label>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedInfoId((prev) => (prev === layer.id ? null : layer.id))
                              }
                              aria-label={`Layer description for ${layer.name}`}
                              aria-expanded={showInfo}
                              title="Layer description"
                              className={`mt-0.5 h-5 w-5 rounded flex items-center justify-center shrink-0 transition-colors ${
                                showInfo
                                  ? 'text-sky-300 bg-sky-500/15'
                                  : 'text-slate-500 hover:text-slate-200'
                              }`}
                            >
                              <Info className="w-3 h-3" />
                            </button>
                          </div>

                          {showInfo && (
                            <div className="mx-2.5 mb-1.5 px-2.5 py-2 rounded bg-[#08101F] border border-slate-800 text-[11px] text-slate-300 space-y-1">
                              <p className="leading-relaxed">{layer.description}</p>
                              <div className="text-[10px] text-slate-400">
                                Source: {resolved?.source ?? layer.datasetSource}
                              </div>
                              {resolved?.acquisitionDate && (
                                <div className="text-[10px] text-sky-300 font-mono-tabular">
                                  Acquisition: {resolved.acquisitionDate}
                                </div>
                              )}
                              <div className="text-[10px] text-slate-500">{layer.notebookPart}</div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {/* Footer: Raster & Vector Integration Hook */}
      <div className="p-3 border-t border-slate-800/90 bg-[#091120] shrink-0">
        <button
          type="button"
          onClick={onOpenDataConnector}
          className="w-full h-9 px-3 rounded-lg bg-[#12203B] hover:bg-[#17294B] border border-slate-700/80 text-xs font-medium text-slate-200 hover:text-white flex items-center justify-center gap-2 transition-colors"
        >
          <Database className="w-3.5 h-3.5 text-sky-400" />
          <span>Upload Colab ZIP / GEE Tiles</span>
        </button>
      </div>
    </aside>
  );
};
