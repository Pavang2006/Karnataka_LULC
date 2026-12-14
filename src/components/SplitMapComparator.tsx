import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GeoJSON as LeafletGeoJSON,
  MapContainer,
  TileLayer,
  WMSTileLayer,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowLeftRight,
  Database,
  Layers,
  Satellite,
  Sparkles,
  X,
} from 'lucide-react';
import { BASE_MAPS } from '../data/layers';
import { KARNATAKA_CENTER } from '../data/karnatakaLocations';
import {
  AdminUnit,
  BaseMapId,
  ComparePresetId,
  CustomTileEndpoint,
  ResolvedRasterLayer,
  ViewMode,
} from '../types/gis';
import { resolvePublicRasterDescriptor } from '../utils/gisLogic';

interface SplitMapComparatorProps {
  baseMap: BaseMapId;
  preset: ComparePresetId;
  onPresetChange: (preset: ComparePresetId) => void;
  stateGeoJson: GeoJSON.FeatureCollection | null;
  selectedUnit: AdminUnit | null;
  customTileEndpoints: Record<string, CustomTileEndpoint>;
  onOpenDataConnector: () => void;
  onClose: () => void;
}

interface CompareLayerOption {
  id: string;
  label: string;
  histLayerId: string;
  predLayerId: string;
  category: string;
}

const COMPARE_LAYERS: CompareLayerOption[] = [
  {
    id: 'lulc',
    label: 'LULC Land Cover',
    histLayerId: 'lulc-agriculture',
    predLayerId: 'pred-lulc-2030',
    category: 'lulc',
  },
  {
    id: 'ndvi',
    label: 'NDVI Vegetation',
    histLayerId: 'veg-ndvi',
    predLayerId: 'pred-forest-change',
    category: 'vegetation',
  },
  {
    id: 'evi',
    label: 'EVI Canopy',
    histLayerId: 'veg-evi',
    predLayerId: 'pred-forest-change',
    category: 'vegetation',
  },
  {
    id: 'forest',
    label: 'Forest Loss / Cover',
    histLayerId: 'forest-loss',
    predLayerId: 'pred-forest-change',
    category: 'forest',
  },
  {
    id: 'rainfall',
    label: 'Rainfall',
    histLayerId: 'env-rainfall',
    predLayerId: 'pred-agri-change',
    category: 'environment',
  },
  {
    id: 'lst',
    label: 'Land Surface Temp',
    histLayerId: 'env-lst',
    predLayerId: 'pred-urban-expansion',
    category: 'environment',
  },
  {
    id: 'water',
    label: 'Surface Water',
    histLayerId: 'env-water-resources',
    predLayerId: 'pred-lulc-2030',
    category: 'environment',
  },
];

const PRESET_CONFIG: Record<
  ComparePresetId,
  {
    label: string;
    leftYear: number;
    leftMode: ViewMode;
    leftBadge: string;
    rightYear: number;
    rightMode: ViewMode;
    rightBadge: string;
  }
> = {
  '2016-vs-2025': {
    label: '2016 vs 2025',
    leftYear: 2016,
    leftMode: 'historical',
    leftBadge: '2016 · Satellite Observation',
    rightYear: 2025,
    rightMode: 'historical',
    rightBadge: '2025 · Satellite Observation',
  },
  '2020-vs-2025': {
    label: '2020 vs 2025',
    leftYear: 2020,
    leftMode: 'historical',
    leftBadge: '2020 · Satellite Observation',
    rightYear: 2025,
    rightMode: 'historical',
    rightBadge: '2025 · Satellite Observation',
  },
  '2025-vs-2030': {
    label: '2025 vs 2030',
    leftYear: 2025,
    leftMode: 'historical',
    leftBadge: '2025 · Actual Observation',
    rightYear: 2030,
    rightMode: 'prediction2030',
    rightBadge: '2030 · Model Prediction',
  },
};

const STATE_BORDER_STYLE: L.PathOptions = {
  color: '#38bdf8',
  weight: 2,
  fill: false,
  opacity: 0.9,
  interactive: false,
};

const SELECTED_UNIT_STYLE: L.PathOptions = {
  color: '#facc15',
  weight: 2.5,
  fillOpacity: 0.08,
  fillColor: '#facc15',
  interactive: false,
};

function SyncPaneController({
  side,
  leftMapRef,
  rightMapRef,
  syncLockRef,
  selectedUnit,
}: {
  side: 'left' | 'right';
  leftMapRef: React.MutableRefObject<L.Map | null>;
  rightMapRef: React.MutableRefObject<L.Map | null>;
  syncLockRef: React.MutableRefObject<boolean>;
  selectedUnit: AdminUnit | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (side === 'left') {
      leftMapRef.current = map;
    } else {
      rightMapRef.current = map;
    }

    const syncOther = () => {
      if (syncLockRef.current) return;
      const peer = side === 'left' ? rightMapRef.current : leftMapRef.current;
      if (!peer) return;
      const center = map.getCenter();
      const zoom = map.getZoom();
      if (
        peer.getCenter().distanceTo(center) < 5 &&
        Math.abs(peer.getZoom() - zoom) < 0.01
      ) {
        return;
      }
      syncLockRef.current = true;
      try {
        peer.setView(center, zoom, { animate: false });
      } finally {
        syncLockRef.current = false;
      }
    };

    map.on('move', syncOther);
    map.on('zoom', syncOther);
    return () => {
      map.off('move', syncOther);
      map.off('zoom', syncOther);
      if (side === 'left' && leftMapRef.current === map) leftMapRef.current = null;
      if (side === 'right' && rightMapRef.current === map) rightMapRef.current = null;
    };
  }, [map, side, leftMapRef, rightMapRef, syncLockRef]);

  useEffect(() => {
    if (!selectedUnit || side !== 'left') return;
    syncLockRef.current = true;
    try {
      map.fitBounds(selectedUnit.bounds, { padding: [48, 48], maxZoom: 10, animate: false });
      const peer = rightMapRef.current;
      if (peer) {
        peer.setView(map.getCenter(), map.getZoom(), { animate: false });
      }
    } finally {
      syncLockRef.current = false;
    }
  }, [map, side, rightMapRef, selectedUnit, syncLockRef]);

  return null;
}

function PaneRasterOverlay({
  descriptor,
  opacity,
}: {
  descriptor: ResolvedRasterLayer;
  opacity: number;
}) {
  if (!descriptor.available || !descriptor.tileUrl) return null;

  if (descriptor.protocol === 'wms' && descriptor.wmsParams) {
    return (
      <WMSTileLayer
        key={`${descriptor.layerId}-${descriptor.tileUrl}`}
        url={descriptor.tileUrl}
        layers={descriptor.wmsParams.layers}
        format={descriptor.wmsParams.format ?? 'image/png'}
        transparent={descriptor.wmsParams.transparent ?? true}
        version={descriptor.wmsParams.version ?? '1.1.1'}
        opacity={opacity}
        zIndex={350}
      />
    );
  }

  return (
    <TileLayer
      key={`${descriptor.layerId}-${descriptor.tileUrl}`}
      url={descriptor.tileUrl}
      opacity={opacity}
      maxNativeZoom={descriptor.maxNativeZoom ?? 12}
      maxZoom={18}
      zIndex={350}
    />
  );
}

export const SplitMapComparator: React.FC<SplitMapComparatorProps> = ({
  baseMap,
  preset,
  onPresetChange,
  stateGeoJson,
  selectedUnit,
  customTileEndpoints,
  onOpenDataConnector,
  onClose,
}) => {
  const [selectedLayerKey, setSelectedLayerKey] = useState<string>('ndvi');
  const [splitPct, setSplitPct] = useState<number>(50);
  const [opacity, setOpacity] = useState<number>(0.8);
  const [dragging, setDragging] = useState<boolean>(false);
  const [leftBackendDesc, setLeftBackendDesc] = useState<ResolvedRasterLayer | null>(null);
  const [rightBackendDesc, setRightBackendDesc] = useState<ResolvedRasterLayer | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const leftMapRef = useRef<L.Map | null>(null);
  const rightMapRef = useRef<L.Map | null>(null);
  const syncLockRef = useRef<boolean>(false);

  const activeBaseMap = useMemo(
    () => BASE_MAPS.find((b) => b.id === baseMap) ?? BASE_MAPS[0],
    [baseMap],
  );
  const presetInfo = PRESET_CONFIG[preset];
  const layerOpt = useMemo(
    () => COMPARE_LAYERS.find((l) => l.id === selectedLayerKey) ?? COMPARE_LAYERS[0],
    [selectedLayerKey],
  );

  const leftLayerId = layerOpt.histLayerId;
  const rightLayerId =
    presetInfo.rightMode === 'prediction2030' ? layerOpt.predLayerId : layerOpt.histLayerId;

  // Query backend tile resolver so FastAPI+GEE layers automatically upgrade when connected
  useEffect(() => {
    let cancelled = false;
    const leftCat = layerOpt.category;
    const rightCat = presetInfo.rightMode === 'prediction2030' ? 'prediction' : layerOpt.category;

    const loadDescriptors = async () => {
      try {
        const [lRes, rRes] = await Promise.all([
          fetch(
            `/api/layers/${leftCat}/${encodeURIComponent(leftLayerId)}?year=${presetInfo.leftYear}&mode=${presetInfo.leftMode}`,
          ),
          fetch(
            `/api/layers/${rightCat}/${encodeURIComponent(rightLayerId)}?year=${presetInfo.rightYear}&mode=${presetInfo.rightMode}`,
          ),
        ]);
        if (cancelled) return;
        if (lRes.ok) {
          setLeftBackendDesc((await lRes.json()) as ResolvedRasterLayer);
        }
        if (rRes.ok) {
          setRightBackendDesc((await rRes.json()) as ResolvedRasterLayer);
        }
      } catch {
        // Fallback to local public scientific descriptors cleanly
      }
    };

    loadDescriptors();
    return () => {
      cancelled = true;
    };
  }, [
    layerOpt.category,
    leftLayerId,
    rightLayerId,
    presetInfo.leftYear,
    presetInfo.leftMode,
    presetInfo.rightYear,
    presetInfo.rightMode,
  ]);

  const leftDescriptor = useMemo<ResolvedRasterLayer>(() => {
    const custom = customTileEndpoints[leftLayerId];
    if (custom) {
      return {
        layerId: leftLayerId,
        available: true,
        protocol: 'xyz',
        tileUrl: custom.tileUrl,
        source: custom.attribution ?? 'Custom Tile Service',
        providerMode: 'custom',
        acquisitionDate: `${presetInfo.leftYear} Custom Raster`,
        observationType: 'satellite-observation',
      };
    }
    if (leftBackendDesc && leftBackendDesc.layerId === leftLayerId) {
      return leftBackendDesc;
    }
    return resolvePublicRasterDescriptor(leftLayerId, presetInfo.leftYear, presetInfo.leftMode);
  }, [customTileEndpoints, leftLayerId, leftBackendDesc, presetInfo.leftYear, presetInfo.leftMode]);

  const rightDescriptor = useMemo<ResolvedRasterLayer>(() => {
    const custom = customTileEndpoints[rightLayerId];
    if (custom) {
      return {
        layerId: rightLayerId,
        available: true,
        protocol: 'xyz',
        tileUrl: custom.tileUrl,
        source: custom.attribution ?? 'Custom Tile Service',
        providerMode: 'custom',
        acquisitionDate:
          presetInfo.rightMode === 'prediction2030'
            ? '2030 Forecast (Custom Raster)'
            : `${presetInfo.rightYear} Custom Raster`,
        observationType:
          presetInfo.rightMode === 'prediction2030' ? 'model-prediction' : 'satellite-observation',
      };
    }
    if (rightBackendDesc && rightBackendDesc.layerId === rightLayerId) {
      return rightBackendDesc;
    }
    return resolvePublicRasterDescriptor(rightLayerId, presetInfo.rightYear, presetInfo.rightMode);
  }, [
    customTileEndpoints,
    rightLayerId,
    rightBackendDesc,
    presetInfo.rightYear,
    presetInfo.rightMode,
  ]);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rawPct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(10, Math.min(90, rawPct)));
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: PointerEvent) => {
      updateSplitFromClientX(e.clientX);
    };
    const handleUp = () => setDragging(false);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragging, updateSplitFromClientX]);

  const selectedGeoFeature = useMemo<GeoJSON.Feature | null>(() => {
    if (!selectedUnit?.geometry) return null;
    return {
      type: 'Feature',
      properties: { name: selectedUnit.name },
      geometry: selectedUnit.geometry,
    };
  }, [selectedUnit]);

  const initialCenter = selectedUnit?.center ?? KARNATAKA_CENTER;
  const initialZoom = selectedUnit ? 9 : 7;

  return (
    <div className="flex flex-col w-full h-full bg-[#09121e] select-none overflow-hidden">
      {/* Docked Split-Screen Comparison Toolbar (Zero Overlap with Map Badges) */}
      <div className="shrink-0 z-[1050] flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#0d1828]/95 border-b border-slate-700/80 shadow-md">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-300 pr-2 border-r border-slate-700">
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Split Compare</span>
          </div>

          {/* Preset Switcher */}
          <div className="flex items-center bg-[#09121e] rounded p-0.5 border border-slate-800">
            {(Object.keys(PRESET_CONFIG) as ComparePresetId[]).map((id) => {
              const active = preset === id;
              const isPred = id === '2025-vs-2030';
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onPresetChange(id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? isPred
                        ? 'bg-amber-600 text-white'
                        : 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {PRESET_CONFIG[id].label}
                </button>
              );
            })}
          </div>

          {/* Thematic Layer Selector */}
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              aria-label="Comparison raster layer"
              value={selectedLayerKey}
              onChange={(e) => setSelectedLayerKey(e.target.value)}
              className="bg-[#09121e] border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100 focus:outline-none focus:border-sky-500"
            >
              {COMPARE_LAYERS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Opacity Slider */}
          <label className="hidden md:flex items-center gap-1.5 text-[11px] text-slate-300 pl-2 border-l border-slate-700">
            <span>Opacity</span>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="w-16 accent-sky-400 cursor-pointer"
            />
            <span className="font-mono text-[10px] w-7 text-right">
              {Math.round(opacity * 100)}%
            </span>
          </label>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-medium text-slate-100 transition-colors shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Exit</span>
        </button>
      </div>

      {/* Synchronized Dual-Map Viewport */}
      <div ref={containerRef} className="relative flex-1 w-full overflow-hidden">
        {/* Left Pane Provenance Badge */}
        <div className="absolute top-3 left-3 z-[1040] pointer-events-none max-w-[44%]">
          <div className="inline-flex flex-col gap-0.5 px-3 py-1.5 rounded-md bg-[#0b1524]/92 border border-sky-500/40 shadow-lg backdrop-blur-sm">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-200">
              <Satellite className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>{presetInfo.leftBadge}</span>
            </div>
            <div className="text-[10px] text-slate-300 truncate max-w-[280px]">
              {leftDescriptor.source ?? layerOpt.label}
              {leftDescriptor.acquisitionDate ? ` · ${leftDescriptor.acquisitionDate}` : ''}
            </div>
          </div>
        </div>

        {/* Right Pane Provenance Badge */}
        <div className="absolute top-3 right-3 z-[1040] pointer-events-none max-w-[44%] text-right">
          <div
            className={`inline-flex flex-col items-end gap-0.5 px-3 py-1.5 rounded-md bg-[#0b1524]/92 shadow-lg backdrop-blur-sm border ${
              presetInfo.rightMode === 'prediction2030'
                ? 'border-amber-500/50'
                : 'border-emerald-500/40'
            }`}
          >
            <div
              className={`flex items-center gap-1.5 text-xs font-semibold ${
                presetInfo.rightMode === 'prediction2030' ? 'text-amber-200' : 'text-emerald-200'
              }`}
            >
              {presetInfo.rightMode === 'prediction2030' ? (
                <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Satellite className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              )}
              <span>{presetInfo.rightBadge}</span>
            </div>
            <div className="text-[10px] text-slate-300 truncate max-w-[280px]">
              {rightDescriptor.available
                ? `${rightDescriptor.source ?? layerOpt.label}${rightDescriptor.acquisitionDate ? ` · ${rightDescriptor.acquisitionDate}` : ''}`
                : '2030 RF/Markov Raster Awaiting GEE Asset'}
            </div>
          </div>
        </div>

        {/* Left Map (Base Full-Width Layer) */}
        <div className="absolute inset-0 z-10">
          <MapContainer
            center={initialCenter}
            zoom={initialZoom}
            minZoom={6}
            maxZoom={17}
            zoomControl={false}
            className="w-full h-full bg-[#09121e]"
          >
            <SyncPaneController
              side="left"
              leftMapRef={leftMapRef}
              rightMapRef={rightMapRef}
              syncLockRef={syncLockRef}
              selectedUnit={selectedUnit}
            />
            <TileLayer
              key={`left-base-${activeBaseMap.id}`}
              url={activeBaseMap.tileUrl}
              attribution={activeBaseMap.attribution}
              maxZoom={activeBaseMap.maxZoom}
            />
            {activeBaseMap.overlayLabelsUrl && (
              <TileLayer
                url={activeBaseMap.overlayLabelsUrl}
                maxZoom={activeBaseMap.maxZoom}
                zIndex={450}
              />
            )}
            <PaneRasterOverlay descriptor={leftDescriptor} opacity={opacity} />
            {stateGeoJson && (
              <LeafletGeoJSON key="left-state" data={stateGeoJson} style={STATE_BORDER_STYLE} />
            )}
            {selectedGeoFeature && (
              <LeafletGeoJSON
                key={`left-sel-${selectedUnit?.id}`}
                data={selectedGeoFeature}
                style={SELECTED_UNIT_STYLE}
              />
            )}
          </MapContainer>
        </div>

        {/* Right Map (Clipped by Draggable Divider) */}
        <div
          className="absolute inset-0 z-20"
          style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}
        >
          <MapContainer
            center={initialCenter}
            zoom={initialZoom}
            minZoom={6}
            maxZoom={17}
            zoomControl={false}
            className="w-full h-full bg-[#09121e]"
          >
            <SyncPaneController
              side="right"
              leftMapRef={leftMapRef}
              rightMapRef={rightMapRef}
              syncLockRef={syncLockRef}
              selectedUnit={selectedUnit}
            />
            <TileLayer
              key={`right-base-${activeBaseMap.id}`}
              url={activeBaseMap.tileUrl}
              attribution={activeBaseMap.attribution}
              maxZoom={activeBaseMap.maxZoom}
            />
            {activeBaseMap.overlayLabelsUrl && (
              <TileLayer
                url={activeBaseMap.overlayLabelsUrl}
                maxZoom={activeBaseMap.maxZoom}
                zIndex={450}
              />
            )}
            <PaneRasterOverlay descriptor={rightDescriptor} opacity={opacity} />
            {stateGeoJson && (
              <LeafletGeoJSON key="right-state" data={stateGeoJson} style={STATE_BORDER_STYLE} />
            )}
            {selectedGeoFeature && (
              <LeafletGeoJSON
                key={`right-sel-${selectedUnit?.id}`}
                data={selectedGeoFeature}
                style={SELECTED_UNIT_STYLE}
              />
            )}
          </MapContainer>
        </div>

        {/* Honest Data Integrity Overlay when 2030 Predicted Raster Asset is not yet attached */}
        {!rightDescriptor.available && (
          <div className="absolute bottom-11 right-3 z-[1040] max-w-sm rounded-lg bg-[#0d1828]/95 border border-amber-500/50 p-3.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5 min-w-0">
                <div className="text-xs font-semibold text-amber-200">
                  2030 Model Prediction Raster Not Connected
                </div>
                <p className="text-[11px] leading-relaxed text-slate-300 break-words">
                  To keep spatial outputs strictly authentic, no synthetic 2030 map colors are
                  drawn. Connect your FastAPI + Earth Engine backend with Cell 25 asset{' '}
                  <span className="font-mono text-amber-300 break-all">ka_lulc_2030_from2026</span>{' '}
                  or attach a COG/XYZ tile URL.
                </p>
                <button
                  type="button"
                  onClick={onOpenDataConnector}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-[11px] font-medium text-white transition-colors"
                >
                  <Database className="w-3 h-3" />
                  <span>Connect 2030 Raster / ZIP</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Draggable Vertical Swipe Divider */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Comparison split divider"
          aria-valuemin={10}
          aria-valuemax={90}
          aria-valuenow={Math.round(splitPct)}
          onPointerDown={(e) => {
            e.preventDefault();
            setDragging(true);
            updateSplitFromClientX(e.clientX);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              setSplitPct((p) => Math.max(10, p - 2));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              setSplitPct((p) => Math.min(90, p + 2));
            }
          }}
          style={{ left: `${splitPct}%` }}
          className="absolute top-0 bottom-0 z-[1045] -translate-x-1/2 w-8 flex items-center justify-center cursor-ew-resize group focus:outline-none"
        >
          <div className="w-0.5 h-full bg-sky-300/90 shadow-[0_0_12px_rgba(56,189,248,0.85)]" />
          <div className="absolute top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#0d1828] border-2 border-sky-400 text-sky-300 shadow-xl flex items-center justify-center group-hover:scale-105 group-focus:ring-2 group-focus:ring-sky-400 transition-transform">
            <ArrowLeftRight className="w-4 h-4" />
          </div>
        </div>

        {/* Bottom Swipe Hint */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-[1040] pointer-events-none px-3 py-1 rounded bg-[#0b1524]/88 border border-slate-700/80 text-[10px] text-slate-300 backdrop-blur-sm whitespace-nowrap">
          Drag divider · Pan or zoom either map to sync both views
        </div>
      </div>
    </div>
  );
};
