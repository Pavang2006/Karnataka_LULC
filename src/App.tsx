import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnalyticsValidationModal } from './components/AnalyticsValidationModal';
import { BottomTimeline } from './components/BottomTimeline';
import { DataConnectorModal } from './components/DataConnectorModal';
import { ExportModal } from './components/ExportModal';
import { KarnatakaMap } from './components/KarnatakaMap';
import { LeftLayerSidebar } from './components/LeftLayerSidebar';
import { RightInfoPanel } from './components/RightInfoPanel';
import { SplitMapComparator } from './components/SplitMapComparator';
import { TopNavBar } from './components/TopNavBar';
import { GIS_LAYERS, TIMELINE_MAX_YEAR, TIMELINE_MIN_YEAR } from './data/layers';
import {
  ActiveLayerConfig,
  AdminUnit,
  BaseMapId,
  ClimateSeriesResponse,
  ComparePresetId,
  CustomTileEndpoint,
  ImportedAdminMetrics,
  NotebookWorkspaceData,
  ResolvedRasterLayer,
  SearchResultItem,
  ValidationReport,
  ViewMode,
} from './types/gis';
import {
  geojsonToAdminUnits,
  mergeImportedMetrics,
  normalizeAdminKey,
  reorderLayerList,
  stepTimelineYear,
} from './utils/gisLogic';

const FEATURED_DISTRICT_NAMES = [
  'Bangalore',
  'Mysore',
  'Kodagu',
  'Uttara Kannada',
  'Chikmagalur',
  'Belgaum',
];

export default function App() {
  const rootRef = useRef<HTMLDivElement>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('present');
  const [baseMap, setBaseMap] = useState<BaseMapId>('satellite');
  const [selectedYear, setSelectedYear] = useState<number>(2025);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [comparePreset, setComparePreset] = useState<ComparePresetId>('2016-vs-2025');

  const [analyticsOpen, setAnalyticsOpen] = useState<boolean>(false);
  const [analyticsInitialTab, setAnalyticsInitialTab] = useState<
    'historical' | 'prediction' | 'validation'
  >('historical');
  const [exportOpen, setExportOpen] = useState<boolean>(false);

  const [leftSidebarOpen, setLeftSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [rightSidebarOpen, setRightSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true,
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Real official GeoJSON boundaries loaded from /api/boundaries/*
  const [stateGeoJson, setStateGeoJson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [districts, setDistricts] = useState<AdminUnit[]>([]);
  const [taluks, setTaluks] = useState<AdminUnit[]>([]);

  const [showStateBoundary, setShowStateBoundary] = useState<boolean>(true);
  const [showDistrictBoundaries, setShowDistrictBoundaries] = useState<boolean>(true);
  const [showTalukBoundaries, setShowTalukBoundaries] = useState<boolean>(false);
  const [showAdminLabels, setShowAdminLabels] = useState<boolean>(true);

  // Ordered active layers with individual visibility & opacity
  const [activeLayers, setActiveLayers] = useState<ActiveLayerConfig[]>([]);
  const [resolvedLayers, setResolvedLayers] = useState<Record<string, ResolvedRasterLayer>>({});

  const [selectedUnit, setSelectedUnit] = useState<AdminUnit | null>(null);
  const [liveUnitMetrics, setLiveUnitMetrics] = useState<Record<string, ImportedAdminMetrics>>({});
  const fetchedMetricKeysRef = useRef<Set<string>>(new Set());
  const [loadingMetrics, setLoadingMetrics] = useState<boolean>(false);

  // Live 2016–2026 YTD ERA5 climate time-series cache per scope (state / district / taluk)
  const climateCacheRef = useRef<Map<string, ClimateSeriesResponse>>(new Map());
  const [climateSeries, setClimateSeries] = useState<ClimateSeriesResponse | null>(null);
  const [climateLoading, setClimateLoading] = useState<boolean>(false);

  // Notebook Colab Cell 36 exported tables & validation report
  const [notebookData, setNotebookData] = useState<NotebookWorkspaceData>({
    historyLulc: [],
    prediction2030: [],
    district2030: [],
    validationReport: null,
    loadedFiles: [],
  });
  const [backendValidation, setBackendValidation] = useState<ValidationReport | null>(null);

  const [focusRequest, setFocusRequest] = useState<{
    center: [number, number];
    bounds?: [[number, number], [number, number]];
    zoom?: number;
    pinLabel?: string;
    nonce: number;
  } | null>(null);

  const [dataConnectorOpen, setDataConnectorOpen] = useState<boolean>(false);
  const [importedMetricsMap, setImportedMetricsMap] = useState<
    Record<string, ImportedAdminMetrics>
  >({});
  const [customTileEndpoints, setCustomTileEndpoints] = useState<
    Record<string, CustomTileEndpoint>
  >({});
  const [customGeoJson, setCustomGeoJson] = useState<GeoJSON.GeoJsonObject | null>(null);
  const [customGeoJsonName, setCustomGeoJsonName] = useState<string | null>(null);

  const [layoutNonce, setLayoutNonce] = useState<number>(0);

  // 1. Load real official Karnataka State, District, Taluk GeoJSON + Validation Status on mount
  useEffect(() => {
    let cancelled = false;
    async function loadInitialData() {
      try {
        const [stateRes, distRes, talukRes, valRes] = await Promise.all([
          fetch('/api/boundaries/state'),
          fetch('/api/boundaries/districts'),
          fetch('/api/boundaries/taluks'),
          fetch('/api/validation'),
        ]);
        if (cancelled) return;
        if (stateRes.ok) {
          const st = (await stateRes.json()) as GeoJSON.FeatureCollection;
          setStateGeoJson(st);
        }
        if (distRes.ok) {
          const distFc = (await distRes.json()) as GeoJSON.FeatureCollection;
          setDistricts(geojsonToAdminUnits(distFc, 'district'));
        }
        if (talukRes.ok) {
          const talukFc = (await talukRes.json()) as GeoJSON.FeatureCollection;
          setTaluks(geojsonToAdminUnits(talukFc, 'taluk'));
        }
        if (valRes.ok) {
          setBackendValidation((await valRes.json()) as ValidationReport);
        }
      } catch {
        // Keep empty if backend is unreachable
      }
    }
    loadInitialData();
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Fetch live 2016–2026 YTD ERA5 Climate Archive whenever selectedUnit changes (or Karnataka state by default)
  useEffect(() => {
    const level = selectedUnit ? selectedUnit.level : 'state';
    const unitId = selectedUnit ? selectedUnit.id : 'karnataka';
    const cacheKey = `${level}:${unitId}`;

    const cached = climateCacheRef.current.get(cacheKey);
    if (cached) {
      setClimateSeries(cached);
      setClimateLoading(false);
      return;
    }

    let cancelled = false;
    setClimateLoading(true);
    fetch(`/api/climate/${level}/${encodeURIComponent(unitId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ClimateSeriesResponse | null) => {
        if (cancelled) return;
        if (data) {
          climateCacheRef.current.set(cacheKey, data);
          setClimateSeries(data);
        }
      })
      .catch(() => {
        // Keep previous series if temporarily unreachable
      })
      .finally(() => {
        if (!cancelled) setClimateLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedUnit]);

  // 3. Resolve active raster layers from backend API whenever activeLayers, year, or viewMode changes
  useEffect(() => {
    if (activeLayers.length === 0) return;
    let cancelled = false;

    async function resolveActiveRasters() {
      const updates: Record<string, ResolvedRasterLayer> = {};
      await Promise.all(
        activeLayers.map(async (cfg) => {
          const def = GIS_LAYERS.find((l) => l.id === cfg.layerId);
          if (!def) return;
          try {
            const resp = await fetch(
              `/api/layers/${def.category}/${encodeURIComponent(def.id)}?year=${selectedYear}&mode=${viewMode}`,
            );
            if (!resp.ok) return;
            const data = (await resp.json()) as ResolvedRasterLayer;
            updates[def.id] = { ...data, layerId: def.id };
          } catch {
            updates[def.id] = {
              layerId: def.id,
              available: false,
              protocol: 'unavailable',
              reason: 'Unable to reach GIS layer API endpoint.',
            };
          }
        }),
      );
      if (!cancelled) {
        setResolvedLayers((prev) => ({ ...prev, ...updates }));
      }
    }

    resolveActiveRasters();
    return () => {
      cancelled = true;
    };
  }, [activeLayers, selectedYear, viewMode]);

  // 4. Query live regional statistics (ISRIC SoilGrids, SRTM, ERA5) when region, year, or mode changes
  useEffect(() => {
    if (!selectedUnit) {
      setLoadingMetrics(false);
      return;
    }
    const effectiveYear = viewMode === 'present' ? 2026 : selectedYear;
    const metricKey = `${selectedUnit.level}:${selectedUnit.id}:${effectiveYear}:${viewMode}`;
    if (fetchedMetricKeysRef.current.has(metricKey)) {
      setLoadingMetrics(false);
      return;
    }

    let cancelled = false;
    setLoadingMetrics(true);

    fetch(
      `/api/statistics/${selectedUnit.level}/${encodeURIComponent(selectedUnit.id)}?year=${effectiveYear}&mode=${viewMode}`,
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ImportedAdminMetrics | null) => {
        if (cancelled) return;
        if (data) {
          fetchedMetricKeysRef.current.add(metricKey);
          setLiveUnitMetrics((prev) => ({ ...prev, [metricKey]: data }));
        }
      })
      .catch(() => {
        // Keep base GeoJSON area if live soil/elevation fetch fails
      })
      .finally(() => {
        if (!cancelled) setLoadingMetrics(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedUnit, selectedYear, viewMode]);

  const quickDistricts = useMemo(() => {
    const picked = FEATURED_DISTRICT_NAMES.map((name) =>
      districts.find((d) => d.name.toLowerCase() === name.toLowerCase()),
    ).filter((d): d is AdminUnit => Boolean(d));
    return picked.length > 0 ? picked : districts.slice(0, 6);
  }, [districts]);

  const stateAreaKm2 = useMemo(() => {
    const props = stateGeoJson?.features?.[0]?.properties as
      | { area_km2?: number }
      | undefined;
    return typeof props?.area_km2 === 'number' ? props.area_km2 : undefined;
  }, [stateGeoJson]);

  // Sync browser fullscreen state
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      setLayoutNonce((n) => n + 1);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Historical timeline playback interval (2016 -> 2025)
  useEffect(() => {
    if (!isPlaying) return;
    const intervalId = window.setInterval(() => {
      setSelectedYear((prev) =>
        stepTimelineYear(prev, 1, TIMELINE_MIN_YEAR, TIMELINE_MAX_YEAR, true),
      );
    }, 1500);
    return () => window.clearInterval(intervalId);
  }, [isPlaying]);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && rootRef.current?.requestFullscreen) {
        await rootRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else {
        const nextFs = !isFullscreen;
        setIsFullscreen(nextFs);
        if (nextFs) {
          setLeftSidebarOpen(false);
          setRightSidebarOpen(false);
        } else if (window.innerWidth >= 1024) {
          setLeftSidebarOpen(true);
          setRightSidebarOpen(true);
        }
        setLayoutNonce((n) => n + 1);
      }
    } catch {
      const nextFs = !isFullscreen;
      setIsFullscreen(nextFs);
      if (nextFs) {
        setLeftSidebarOpen(false);
        setRightSidebarOpen(false);
      } else if (window.innerWidth >= 1024) {
        setLeftSidebarOpen(true);
        setRightSidebarOpen(true);
      }
      setLayoutNonce((n) => n + 1);
    }
  }, [isFullscreen]);

  const handleChangeViewMode = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    setCompareMode(false);
    if (mode !== 'historical') {
      setIsPlaying(false);
    }
    if (mode === 'historical') {
      setActiveLayers((prev) =>
        prev.length === 0 ? [{ layerId: 'veg-ndvi', visible: true, opacity: 0.75 }] : prev,
      );
    } else if (mode === 'prediction2030') {
      setActiveLayers((prev) =>
        prev.some((l) => l.layerId === 'pred-lulc-2030')
          ? prev
          : [...prev, { layerId: 'pred-lulc-2030', visible: true, opacity: 0.8 }],
      );
    }
  }, []);

  const handleSelectYear = useCallback((year: number) => {
    setViewMode('historical');
    setSelectedYear(year);
  }, []);

  const handlePrevYear = useCallback(() => {
    setViewMode('historical');
    setIsPlaying(false);
    setSelectedYear((prev) => stepTimelineYear(prev, -1, TIMELINE_MIN_YEAR, TIMELINE_MAX_YEAR));
  }, []);

  const handleNextYear = useCallback(() => {
    setViewMode('historical');
    setIsPlaying(false);
    setSelectedYear((prev) => stepTimelineYear(prev, 1, TIMELINE_MIN_YEAR, TIMELINE_MAX_YEAR));
  }, []);

  const handleTogglePlay = useCallback(() => {
    const nextPlaying = !isPlaying;
    setIsPlaying(nextPlaying);
    if (nextPlaying) {
      setViewMode('historical');
      setActiveLayers((prev) =>
        prev.length === 0 ? [{ layerId: 'veg-ndvi', visible: true, opacity: 0.75 }] : prev,
      );
    }
  }, [isPlaying]);

  const handleResetExtent = useCallback(() => {
    setSelectedUnit(null);
  }, []);

  const handleToggleLayer = useCallback((layerId: string) => {
    setActiveLayers((prev) => {
      if (prev.some((l) => l.layerId === layerId)) {
        return prev.filter((l) => l.layerId !== layerId);
      }
      return [...prev, { layerId, visible: true, opacity: 0.8 }];
    });
  }, []);

  const handleToggleLayerVisibility = useCallback((layerId: string) => {
    setActiveLayers((prev) =>
      prev.map((l) => (l.layerId === layerId ? { ...l, visible: !l.visible } : l)),
    );
  }, []);

  const handleChangeSingleLayerOpacity = useCallback((layerId: string, opacity: number) => {
    setActiveLayers((prev) =>
      prev.map((l) => (l.layerId === layerId ? { ...l, opacity } : l)),
    );
  }, []);

  const handleReorderLayer = useCallback((layerId: string, direction: 'up' | 'down') => {
    setActiveLayers((prev) => reorderLayerList(prev, layerId, direction));
  }, []);

  const handleSelectUnit = useCallback((unit: AdminUnit) => {
    setSelectedUnit(unit);
    setRightSidebarOpen(true);
    setFocusRequest({
      center: unit.center,
      bounds: unit.bounds,
      nonce: Date.now(),
    });
    setLayoutNonce((n) => n + 1);
  }, []);

  const handleSelectSearchResult = useCallback((item: SearchResultItem) => {
    if (item.unit) {
      if (item.unit.level === 'taluk') {
        setShowTalukBoundaries(true);
      } else {
        setShowDistrictBoundaries(true);
      }
      setSelectedUnit(item.unit);
      setRightSidebarOpen(true);
    }
    setFocusRequest({
      center: item.center,
      bounds: item.bounds,
      zoom: item.level === 'coordinate' ? 12 : 9,
      pinLabel: item.name,
      nonce: Date.now(),
    });
  }, []);

  const handleQuickCompare = useCallback((preset: ComparePresetId) => {
    setIsPlaying(false);
    setComparePreset(preset);
    setCompareMode(true);
  }, []);

  const handleOpenAnalytics = useCallback(
    (tab?: 'historical' | 'prediction' | 'validation') => {
      setAnalyticsInitialTab(
        tab ?? (viewMode === 'prediction2030' ? 'prediction' : 'historical'),
      );
      setAnalyticsOpen(true);
    },
    [viewMode],
  );

  // Combine live backend GIS stats (area, ISRIC SoilGrids, SRTM, ERA5) with any uploaded notebook CSV exports
  const selectedMetrics = useMemo<ImportedAdminMetrics | undefined>(() => {
    if (!selectedUnit) return undefined;
    const effectiveYear = viewMode === 'present' ? 2026 : selectedYear;
    const metricKey = `${selectedUnit.level}:${selectedUnit.id}:${effectiveYear}:${viewMode}`;
    const live = liveUnitMetrics[metricKey];
    const uploaded = importedMetricsMap[normalizeAdminKey(selectedUnit.name)];
    if (!live && !uploaded) return undefined;
    return {
      ...(live ?? { unitName: selectedUnit.name }),
      ...(uploaded ?? {}),
    };
  }, [selectedUnit, selectedYear, viewMode, liveUnitMetrics, importedMetricsMap]);

  // Merged metrics map across all districts/taluks for CSV exports
  const combinedExportMetrics = useMemo<Record<string, ImportedAdminMetrics>>(() => {
    const out: Record<string, ImportedAdminMetrics> = { ...importedMetricsMap };
    for (const metric of Object.values(liveUnitMetrics)) {
      const k = normalizeAdminKey(metric.unitName);
      out[k] = { ...metric, ...(out[k] ?? {}) };
    }
    return out;
  }, [importedMetricsMap, liveUnitMetrics]);

  const activeLayerDefinitions = useMemo(
    () =>
      activeLayers
        .filter((cfg) => cfg.visible)
        .map((cfg) => GIS_LAYERS.find((l) => l.id === cfg.layerId))
        .filter((l): l is NonNullable<typeof l> => Boolean(l)),
    [activeLayers],
  );

  const acquisitionSummary = useMemo(() => {
    if (viewMode === 'prediction2030') {
      return '2030 Forecast (RF + 500 m CA-Neighborhood & Markov Chain)';
    }
    if (viewMode === 'present') {
      return `2026 Partial YTD (MODIS 2026-03-06 · ERA5 through ${climateSeries?.latestDate ?? '2026'})`;
    }
    return `Historical Satellite Observations (${selectedYear})`;
  }, [viewMode, selectedYear, climateSeries]);

  return (
    <div ref={rootRef} className="h-screen w-screen flex flex-col bg-[#091120] overflow-hidden">
      {/* Top Navigation */}
      <TopNavBar
        viewMode={viewMode}
        onChangeViewMode={handleChangeViewMode}
        baseMap={baseMap}
        onChangeBaseMap={setBaseMap}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        compareMode={compareMode}
        onToggleCompareMode={() => {
          setIsPlaying(false);
          setCompareMode((v) => !v);
        }}
        onOpenAnalytics={() => handleOpenAnalytics()}
        onOpenExport={() => setExportOpen(true)}
        districts={districts}
        taluks={taluks}
        onSelectSearchResult={handleSelectSearchResult}
        leftSidebarOpen={leftSidebarOpen}
        onToggleLeftSidebar={() => {
          setLeftSidebarOpen((v) => !v);
          setLayoutNonce((n) => n + 1);
        }}
        rightSidebarOpen={rightSidebarOpen}
        onToggleRightSidebar={() => {
          setRightSidebarOpen((v) => !v);
          setLayoutNonce((n) => n + 1);
        }}
      />

      {/* Main GIS Workspace: Left Layers + Full-Screen Map Canvas + Right Info Panel */}
      <main className="relative flex-1 flex min-h-0 overflow-hidden">
        <LeftLayerSidebar
          isOpen={leftSidebarOpen}
          onCloseMobile={() => setLeftSidebarOpen(false)}
          activeLayers={activeLayers}
          resolvedLayers={resolvedLayers}
          onToggleLayer={handleToggleLayer}
          onToggleLayerVisibility={handleToggleLayerVisibility}
          onChangeSingleLayerOpacity={handleChangeSingleLayerOpacity}
          onReorderLayer={handleReorderLayer}
          onClearAllLayers={() => setActiveLayers([])}
          showStateBoundary={showStateBoundary}
          onToggleStateBoundary={() => setShowStateBoundary((v) => !v)}
          showDistrictBoundaries={showDistrictBoundaries}
          onToggleDistrictBoundaries={() => setShowDistrictBoundaries((v) => !v)}
          showTalukBoundaries={showTalukBoundaries}
          onToggleTalukBoundaries={() => setShowTalukBoundaries((v) => !v)}
          showAdminLabels={showAdminLabels}
          onToggleAdminLabels={() => setShowAdminLabels((v) => !v)}
          districtCount={districts.length}
          talukCount={taluks.length}
          customTileEndpoints={customTileEndpoints}
          onOpenDataConnector={() => setDataConnectorOpen(true)}
          onQuickCompare={handleQuickCompare}
          viewMode={viewMode}
          hasCustomGeoJson={Boolean(customGeoJson)}
        />

        {/* Central Map Stage: Single Map + Timeline OR Synchronized Split-Screen Comparator */}
        <div className="relative flex-1 flex flex-col min-w-0 h-full">
          {compareMode ? (
            <SplitMapComparator
              baseMap={baseMap}
              preset={comparePreset}
              onPresetChange={setComparePreset}
              stateGeoJson={stateGeoJson}
              selectedUnit={selectedUnit}
              customTileEndpoints={customTileEndpoints}
              onOpenDataConnector={() => setDataConnectorOpen(true)}
              onClose={() => setCompareMode(false)}
            />
          ) : (
            <>
              <KarnatakaMap
                baseMap={baseMap}
                stateGeoJson={stateGeoJson}
                districts={districts}
                taluks={taluks}
                showStateBoundary={showStateBoundary}
                showDistrictBoundaries={showDistrictBoundaries}
                showTalukBoundaries={showTalukBoundaries}
                showAdminLabels={showAdminLabels}
                selectedUnit={selectedUnit}
                onSelectUnit={handleSelectUnit}
                activeLayers={activeLayers}
                resolvedLayers={resolvedLayers}
                customTileEndpoints={customTileEndpoints}
                customGeoJson={customGeoJson}
                viewMode={viewMode}
                selectedYear={selectedYear}
                focusRequest={focusRequest}
                onResetExtent={handleResetExtent}
                layoutNonce={layoutNonce}
              />

              {/* Floating Bottom Historical Timeline (2016–2025) */}
              <div className="pointer-events-none absolute inset-x-0 bottom-7 z-20 px-3 flex justify-center">
                <BottomTimeline
                  selectedYear={selectedYear}
                  onSelectYear={handleSelectYear}
                  onPrevYear={handlePrevYear}
                  onNextYear={handleNextYear}
                  isPlaying={isPlaying}
                  onTogglePlay={handleTogglePlay}
                  viewMode={viewMode}
                  onQuickCompare={handleQuickCompare}
                />
              </div>
            </>
          )}
        </div>

        <RightInfoPanel
          isOpen={rightSidebarOpen}
          onCloseMobile={() => setRightSidebarOpen(false)}
          selectedUnit={selectedUnit}
          onClearSelection={() => setSelectedUnit(null)}
          onFocusUnit={(unit) =>
            setFocusRequest({
              center: unit.center,
              bounds: unit.bounds,
              nonce: Date.now(),
            })
          }
          metrics={selectedMetrics}
          loadingMetrics={loadingMetrics}
          districtCount={districts.length}
          stateAreaKm2={stateAreaKm2}
          viewMode={viewMode}
          selectedYear={selectedYear}
          climateRecords={climateSeries?.records ?? []}
          district2030Rows={notebookData.district2030}
          onOpenDataConnector={() => setDataConnectorOpen(true)}
          onOpenAnalytics={handleOpenAnalytics}
          onQuickCompare={handleQuickCompare}
          quickDistricts={quickDistricts}
          onSelectUnit={handleSelectUnit}
        />
      </main>

      {/* Data Integration Modal for Colab ZIP, CSVs, Validation Matrices, GeoJSON & GEE/COG Tiles */}
      <DataConnectorModal
        isOpen={dataConnectorOpen}
        onClose={() => setDataConnectorOpen(false)}
        onImportCsvMetrics={(incoming) =>
          setImportedMetricsMap((prev) => mergeImportedMetrics(prev, incoming))
        }
        onImportHistoryLulc={(rows, sourceFile) =>
          setNotebookData((prev) => ({
            ...prev,
            historyLulc: rows,
            loadedFiles: prev.loadedFiles.includes(sourceFile)
              ? prev.loadedFiles
              : [...prev.loadedFiles, sourceFile],
          }))
        }
        onImportPrediction2030={(rows, sourceFile) =>
          setNotebookData((prev) => ({
            ...prev,
            prediction2030: rows,
            loadedFiles: prev.loadedFiles.includes(sourceFile)
              ? prev.loadedFiles
              : [...prev.loadedFiles, sourceFile],
          }))
        }
        onImportDistrict2030={(rows, sourceFile) =>
          setNotebookData((prev) => ({
            ...prev,
            district2030: rows,
            loadedFiles: prev.loadedFiles.includes(sourceFile)
              ? prev.loadedFiles
              : [...prev.loadedFiles, sourceFile],
          }))
        }
        onImportValidation={(report) =>
          setNotebookData((prev) => ({
            ...prev,
            validationReport: report,
            loadedFiles: prev.loadedFiles.includes(report.source)
              ? prev.loadedFiles
              : [...prev.loadedFiles, report.source],
          }))
        }
        onImportGeoJson={(geoJson, filename) => {
          setCustomGeoJson(geoJson);
          setCustomGeoJsonName(filename);
        }}
        customTileEndpoints={customTileEndpoints}
        onSaveTileEndpoint={(endpoint) => {
          setCustomTileEndpoints((prev) => ({ ...prev, [endpoint.layerId]: endpoint }));
          setActiveLayers((prev) =>
            prev.some((l) => l.layerId === endpoint.layerId)
              ? prev
              : [...prev, { layerId: endpoint.layerId, visible: true, opacity: 0.8 }],
          );
        }}
        onRemoveTileEndpoint={(layerId) =>
          setCustomTileEndpoints((prev) => {
            const next = { ...prev };
            delete next[layerId];
            return next;
          })
        }
        importedRecordCount={Object.keys(importedMetricsMap).length}
        loadedNotebookFiles={notebookData.loadedFiles}
        customGeoJsonName={customGeoJsonName}
      />

      {/* Analytics Dashboard & Model Validation Modal */}
      <AnalyticsValidationModal
        key={analyticsOpen ? `open-${analyticsInitialTab}` : 'closed'}
        isOpen={analyticsOpen}
        initialTab={analyticsInitialTab}
        onClose={() => setAnalyticsOpen(false)}
        viewMode={viewMode}
        activeYear={selectedYear}
        selectedUnit={selectedUnit}
        climateRecords={climateSeries?.records ?? []}
        climateSource={climateSeries?.source ?? 'ECMWF ERA5 Historical Reanalysis Archive'}
        climateLoading={climateLoading}
        notebookData={notebookData}
        backendValidation={backendValidation}
        onUploadValidation={(report) =>
          setNotebookData((prev) => ({
            ...prev,
            validationReport: report,
            loadedFiles: prev.loadedFiles.includes(report.source)
              ? prev.loadedFiles
              : [...prev.loadedFiles, report.source],
          }))
        }
        onOpenDataConnector={() => setDataConnectorOpen(true)}
      />

      {/* Export Center Modal (PNG Maps, District CSV, GeoJSON, PDF Report) */}
      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        viewMode={viewMode}
        activeYear={selectedYear}
        districts={districts}
        taluks={taluks}
        selectedUnit={selectedUnit}
        activeLayers={activeLayerDefinitions}
        metricsByKey={combinedExportMetrics}
        selectedMetrics={selectedMetrics}
        climateRecords={climateSeries?.records ?? []}
        notebookData={notebookData}
        validationReport={backendValidation}
        acquisitionSummary={acquisitionSummary}
      />
    </div>
  );
}
