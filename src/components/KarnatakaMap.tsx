import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  GeoJSON as LeafletGeoJSON,
  MapContainer,
  Marker,
  ScaleControl,
  TileLayer,
  Tooltip,
  WMSTileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { AlertCircle, Compass, Layers, Minus, Plus, RotateCcw } from 'lucide-react';
import { KARNATAKA_BOUNDS, KARNATAKA_CENTER } from '../data/karnatakaLocations';
import { BASE_MAPS, GIS_LAYERS } from '../data/layers';
import {
  ActiveLayerConfig,
  AdminUnit,
  BaseMapId,
  CustomTileEndpoint,
  ResolvedRasterLayer,
  ViewMode,
} from '../types/gis';
import { formatCoordinate } from '../utils/gisLogic';

interface KarnatakaMapProps {
  baseMap: BaseMapId;
  stateGeoJson: GeoJSON.FeatureCollection | null;
  districts: AdminUnit[];
  taluks: AdminUnit[];
  showStateBoundary: boolean;
  showDistrictBoundaries: boolean;
  showTalukBoundaries: boolean;
  showAdminLabels: boolean;
  selectedUnit: AdminUnit | null;
  onSelectUnit: (unit: AdminUnit) => void;
  activeLayers: ActiveLayerConfig[];
  resolvedLayers: Record<string, ResolvedRasterLayer>;
  customTileEndpoints: Record<string, CustomTileEndpoint>;
  customGeoJson: GeoJSON.GeoJsonObject | null;
  viewMode: ViewMode;
  selectedYear: number;
  focusRequest: {
    center: [number, number];
    bounds?: [[number, number], [number, number]];
    zoom?: number;
    pinLabel?: string;
    nonce: number;
  } | null;
  onResetExtent: () => void;
  layoutNonce: number;
}

const STATE_BOUNDARY_PATH_OPTIONS: L.PathOptions = {
  color: '#38bdf8',
  weight: 2.2,
  fillColor: '#0ea5e9',
  fillOpacity: 0.03,
};

const CUSTOM_GEOJSON_PATH_OPTIONS: L.PathOptions = {
  color: '#34d399',
  weight: 1.5,
  fillColor: '#10b981',
  fillOpacity: 0.1,
};

const MapController: React.FC<{
  focusRequest: KarnatakaMapProps['focusRequest'];
  layoutNonce: number;
  mapRef: React.MutableRefObject<L.Map | null>;
  coordDisplayRef: React.RefObject<HTMLSpanElement | null>;
  onZoomChange: (zoom: number) => void;
}> = ({ focusRequest, layoutNonce, mapRef, coordDisplayRef, onZoomChange }) => {
  const map = useMap();

  useEffect(() => {
    mapRef.current = map;
    const z = Math.round(map.getZoom());
    onZoomChange(z);
    return () => {
      if (mapRef.current === map) {
        mapRef.current = null;
      }
    };
  }, [map, mapRef, onZoomChange]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [map, layoutNonce]);

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.bounds) {
      map.flyToBounds(focusRequest.bounds, {
        padding: [42, 42],
        maxZoom: 11,
        duration: 0.75,
      });
    } else {
      map.flyTo(focusRequest.center, focusRequest.zoom ?? 10, { duration: 0.75 });
    }
  }, [map, focusRequest]);

  useMapEvents({
    mousemove(e) {
      if (coordDisplayRef.current) {
        coordDisplayRef.current.textContent = formatCoordinate(e.latlng.lat, e.latlng.lng, 4);
      }
    },
    zoomend() {
      onZoomChange(Math.round(map.getZoom()));
    },
  });

  return null;
};

const searchPinIcon = L.divIcon({
  className: '',
  html: `<div style="width:16px;height:16px;border-radius:9999px;background:#38bdf8;border:3px solid #0b1426;box-shadow:0 0 0 3px rgba(56,189,248,0.45);"></div>`,
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

const adminLabelIconCache = new Map<string, L.DivIcon>();

function getAdminLabelIcon(text: string, isSelected: boolean): L.DivIcon {
  const key = `${text}::${isSelected ? '1' : '0'}`;
  const cached = adminLabelIconCache.get(key);
  if (cached) return cached;
  const icon = L.divIcon({
    className: 'gis-district-label',
    html: `<span style="display:inline-block;transform:translate(-50%,-50%);color:${isSelected ? '#7dd3fc' : '#f8fafc'};font-size:${isSelected ? '11px' : '10px'};font-weight:${isSelected ? '700' : '600'}">${text}</span>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
  adminLabelIconCache.set(key, icon);
  return icon;
}

interface AdminBoundaryFeatureProps {
  unit: AdminUnit;
  variant: 'district' | 'taluk';
  isSelected: boolean;
  showLabel: boolean;
  onSelectUnit: (unit: AdminUnit) => void;
}

const AdminBoundaryFeature: React.FC<AdminBoundaryFeatureProps> = React.memo(
  ({ unit, variant, isSelected, showLabel, onSelectUnit }) => {
    const feature = useMemo<GeoJSON.Feature | null>(() => {
      if (!unit.geometry) return null;
      return {
        type: 'Feature',
        properties: { id: unit.id, name: unit.name },
        geometry: unit.geometry,
      };
    }, [unit.id, unit.name, unit.geometry]);

    const baseStyle = useMemo<L.PathOptions>(() => {
      if (variant === 'district') {
        return {
          color: isSelected ? '#38bdf8' : 'rgba(226, 232, 240, 0.78)',
          weight: isSelected ? 2.6 : 1.1,
          fillColor: isSelected ? '#38bdf8' : 'transparent',
          fillOpacity: isSelected ? 0.22 : 0,
        };
      }
      return {
        color: isSelected ? '#fbbf24' : 'rgba(251, 191, 36, 0.72)',
        weight: isSelected ? 2.4 : 0.85,
        dashArray: isSelected ? undefined : '4 3',
        fillColor: isSelected ? '#fbbf24' : 'transparent',
        fillOpacity: isSelected ? 0.22 : 0,
      };
    }, [variant, isSelected]);

    const hoverStyle = useMemo<L.PathOptions>(() => {
      if (variant === 'district') {
        return {
          color: isSelected ? '#38bdf8' : '#7dd3fc',
          weight: isSelected ? 2.6 : 2,
          fillColor: '#38bdf8',
          fillOpacity: isSelected ? 0.24 : 0.12,
        };
      }
      return {
        color: isSelected ? '#fbbf24' : '#fcd34d',
        weight: isSelected ? 2.4 : 1.8,
        dashArray: isSelected ? undefined : '4 3',
        fillColor: '#fbbf24',
        fillOpacity: isSelected ? 0.24 : 0.14,
      };
    }, [variant, isSelected]);

    const eventHandlers = useMemo(
      () => ({
        click: () => onSelectUnit(unit),
        mouseover: (e: L.LeafletEvent) => {
          const target = e.target as L.GeoJSON;
          if (typeof target.setStyle === 'function') {
            target.setStyle(hoverStyle);
          }
        },
        mouseout: (e: L.LeafletEvent) => {
          const target = e.target as L.GeoJSON;
          if (typeof target.setStyle === 'function') {
            target.setStyle(baseStyle);
          }
        },
      }),
      [unit, onSelectUnit, hoverStyle, baseStyle],
    );

    const labelIcon = useMemo(
      () => (showLabel ? getAdminLabelIcon(unit.name, isSelected) : null),
      [showLabel, unit.name, isSelected],
    );

    if (!feature) return null;

    return (
      <>
        <LeafletGeoJSON data={feature} pathOptions={baseStyle} eventHandlers={eventHandlers}>
          <Tooltip sticky direction="top" className="gis-tooltip">
            <div>
              <div className="font-semibold text-white">{unit.name}</div>
              <div className="text-[11px] text-slate-300">
                {variant === 'district' ? (
                  <>
                    District{unit.areaKm2 ? ` · ${unit.areaKm2.toLocaleString()} km²` : ''} · Click
                    to inspect
                  </>
                ) : (
                  <>
                    Taluk · {unit.parentDistrict}
                    {unit.areaKm2 ? ` · ${unit.areaKm2.toLocaleString()} km²` : ''}
                  </>
                )}
              </div>
            </div>
          </Tooltip>
        </LeafletGeoJSON>

        {showLabel && labelIcon && (
          <Marker position={unit.center} icon={labelIcon} interactive={false} />
        )}
      </>
    );
  },
);

export const KarnatakaMap: React.FC<KarnatakaMapProps> = ({
  baseMap,
  stateGeoJson,
  districts,
  taluks,
  showStateBoundary,
  showDistrictBoundaries,
  showTalukBoundaries,
  showAdminLabels,
  selectedUnit,
  onSelectUnit,
  activeLayers,
  resolvedLayers,
  customTileEndpoints,
  customGeoJson,
  viewMode,
  selectedYear,
  focusRequest,
  onResetExtent,
  layoutNonce,
}) => {
  const mapRef = useRef<L.Map | null>(null);
  const coordDisplayRef = useRef<HTMLSpanElement | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(7);

  const handleZoomChange = useCallback((nextZoom: number) => {
    setCurrentZoom((prev) => (prev === nextZoom ? prev : nextZoom));
  }, []);

  const activeBaseMap = useMemo(
    () => BASE_MAPS.find((b) => b.id === baseMap) ?? BASE_MAPS[0],
    [baseMap],
  );

  // Ordered bottom-to-top for Leaflet zIndex, reversed for legend display
  const activeLayerEntries = useMemo(
    () =>
      activeLayers
        .map((cfg, idx) => {
          const def = GIS_LAYERS.find((l) => l.id === cfg.layerId);
          if (!def) return null;
          return { cfg, def, zIndex: 200 + idx * 10 };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [activeLayers],
  );

  const handleZoomIn = () => {
    mapRef.current?.zoomIn();
  };

  const handleZoomOut = () => {
    mapRef.current?.zoomOut();
  };

  const handleFitKarnataka = () => {
    mapRef.current?.flyToBounds(KARNATAKA_BOUNDS, {
      padding: [28, 28],
      duration: 0.7,
    });
    onResetExtent();
  };

  const showDistrictLabels = showAdminLabels && !showTalukBoundaries && currentZoom >= 6;
  const showTalukLabels = showAdminLabels && currentZoom >= 9;

  return (
    <div
      data-testid="karnataka-map-viewport"
      className="relative flex-1 h-full w-full overflow-hidden bg-[#0B1324]"
    >
      <MapContainer
        center={KARNATAKA_CENTER}
        zoom={7}
        minZoom={5}
        maxZoom={18}
        zoomControl={false}
        scrollWheelZoom={true}
        className="h-full w-full z-0"
      >
        <MapController
          focusRequest={focusRequest}
          layoutNonce={layoutNonce}
          mapRef={mapRef}
          coordDisplayRef={coordDisplayRef}
          onZoomChange={handleZoomChange}
        />

        {/* Active Base Map Tiles */}
        <TileLayer
          key={activeBaseMap.id}
          url={activeBaseMap.tileUrl}
          attribution={activeBaseMap.attribution}
          maxZoom={activeBaseMap.maxZoom}
          zIndex={1}
        />

        {/* Reference labels on Satellite imagery only when custom admin labels are off */}
        {activeBaseMap.overlayLabelsUrl && !showAdminLabels && (
          <TileLayer
            url={activeBaseMap.overlayLabelsUrl}
            maxZoom={activeBaseMap.maxZoom}
            opacity={0.78}
            zIndex={5}
          />
        )}

        {/* Real GIS Raster Layers (XYZ, WMTS, COG, GEE, and OGC WMS) rendered in user stack order */}
        {activeLayerEntries.map(({ cfg, def, zIndex }) => {
          if (!cfg.visible) return null;

          // Custom user-supplied GEE / COG / XYZ endpoint takes highest precedence
          const customEndpoint = customTileEndpoints[cfg.layerId];
          if (customEndpoint?.tileUrl) {
            return (
              <TileLayer
                key={`custom-${cfg.layerId}-${customEndpoint.tileUrl}-${viewMode}-${selectedYear}`}
                url={customEndpoint.tileUrl}
                opacity={cfg.opacity}
                zIndex={zIndex}
                attribution={customEndpoint.attribution ?? def.datasetSource}
              />
            );
          }

          const resolved = resolvedLayers[cfg.layerId];
          if (!resolved || !resolved.available || !resolved.tileUrl) {
            // Strict data integrity: never render fake or random map colors for unavailable datasets
            return null;
          }

          if (resolved.protocol === 'wms' && resolved.wmsParams) {
            return (
              <WMSTileLayer
                key={`wms-${cfg.layerId}-${resolved.tileUrl}-${resolved.wmsParams.layers}`}
                url={resolved.tileUrl}
                layers={resolved.wmsParams.layers}
                format={resolved.wmsParams.format ?? 'image/png'}
                transparent={resolved.wmsParams.transparent ?? true}
                version={resolved.wmsParams.version ?? '1.1.1'}
                opacity={cfg.opacity}
                zIndex={zIndex}
                attribution={resolved.attribution ?? def.datasetSource}
              />
            );
          }

          return (
            <TileLayer
              key={`xyz-${cfg.layerId}-${resolved.tileUrl}-${viewMode}-${selectedYear}`}
              url={resolved.tileUrl}
              opacity={cfg.opacity}
              zIndex={zIndex}
              maxNativeZoom={resolved.maxNativeZoom ?? 12}
              maxZoom={18}
              attribution={resolved.attribution ?? def.datasetSource}
            />
          );
        })}

        {/* Official Karnataka State Boundary (Real GeoJSON) */}
        {showStateBoundary && stateGeoJson && (
          <LeafletGeoJSON
            key="karnataka-state-boundary"
            data={stateGeoJson}
            interactive={false}
            pathOptions={STATE_BOUNDARY_PATH_OPTIONS}
          />
        )}

        {/* User-Uploaded Custom GeoJSON Boundary Overlay */}
        {customGeoJson && (
          <LeafletGeoJSON
            key="custom-geojson-layer"
            data={customGeoJson}
            pathOptions={CUSTOM_GEOJSON_PATH_OPTIONS}
          />
        )}

        {/* Real Official Karnataka District Boundaries (GeoJSON) */}
        {showDistrictBoundaries &&
          districts.map((dist) => (
            <AdminBoundaryFeature
              key={dist.id}
              unit={dist}
              variant="district"
              isSelected={selectedUnit?.id === dist.id}
              showLabel={showDistrictLabels}
              onSelectUnit={onSelectUnit}
            />
          ))}

        {/* Real Official Karnataka Taluk Boundaries (228 Taluks GeoJSON) */}
        {showTalukBoundaries &&
          taluks.map((taluk) => (
            <AdminBoundaryFeature
              key={taluk.id}
              unit={taluk}
              variant="taluk"
              isSelected={selectedUnit?.id === taluk.id}
              showLabel={showTalukLabels}
              onSelectUnit={onSelectUnit}
            />
          ))}

        {/* Search / Selected Location Pin */}
        {focusRequest?.pinLabel && (
          <Marker position={focusRequest.center} icon={searchPinIcon}>
            <Tooltip permanent direction="top" offset={[0, -10]} className="gis-tooltip">
              {focusRequest.pinLabel}
            </Tooltip>
          </Marker>
        )}

        {/* Native Leaflet Metric Scale Bar */}
        <ScaleControl position="bottomleft" imperial={false} maxWidth={140} />
      </MapContainer>

      {/* Top-Left Floating Active Layer Legend */}
      {activeLayerEntries.length > 0 && (
        <div
          aria-label="Active layer legend"
          className="pointer-events-auto absolute top-3 left-3 z-20 max-w-[270px] bg-[#0B1426]/92 backdrop-blur-md border border-slate-700/80 rounded-lg shadow-xl p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-200 border-b border-slate-800 pb-1.5">
            <span className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-sky-400" />
              <span>Active Layer Legend</span>
            </span>
            <span
              className={`font-mono-tabular ${
                viewMode === 'prediction2030'
                  ? 'text-amber-300'
                  : viewMode === 'present'
                    ? 'text-emerald-300'
                    : 'text-sky-300'
              }`}
            >
              {viewMode === 'historical'
                ? `${selectedYear} Obs.`
                : viewMode === 'present'
                  ? '2026 YTD'
                  : '2030 Pred.'}
            </span>
          </div>

          <div className="space-y-2.5 max-h-56 overflow-y-auto gis-scroll pr-0.5">
            {[...activeLayerEntries].reverse().map(({ cfg, def }) => {
              const isCustom = Boolean(customTileEndpoints[cfg.layerId]?.tileUrl);
              const resolved = resolvedLayers[cfg.layerId];
              const isAvailable = isCustom || Boolean(resolved?.available);
              const isModelPred =
                resolved?.observationType === 'model-prediction' || def.category === 'prediction';

              return (
                <div
                  key={cfg.layerId}
                  className={`space-y-1 ${cfg.visible ? '' : 'opacity-45'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-white truncate">
                      {def.name}
                    </span>
                    <span
                      className={`text-[10px] shrink-0 ${
                        !cfg.visible
                          ? 'text-slate-500'
                          : isModelPred
                            ? 'text-amber-300'
                            : isAvailable
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                      }`}
                    >
                      {!cfg.visible
                        ? 'Hidden'
                        : isModelPred
                          ? 'Model Pred.'
                          : isCustom
                            ? 'Custom XYZ'
                            : isAvailable
                              ? resolved?.isPartialYear
                                ? '2026 YTD'
                                : resolved?.protocol === 'wms'
                                  ? 'Live WMS'
                                  : 'Live Raster'
                              : 'Unavailable'}
                    </span>
                  </div>

                  {resolved?.acquisitionDate && (
                    <div className="text-[10px] font-mono-tabular text-slate-400">
                      Date: {resolved.acquisitionDate}
                    </div>
                  )}

                  {!isAvailable && resolved?.reason ? (
                    <div className="flex items-start gap-1 text-[10px] text-amber-300/90 leading-snug min-w-0">
                      <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                        {resolved.reason}
                      </span>
                    </div>
                  ) : def.renderType === 'continuous' && def.palette.length > 1 ? (
                    <div>
                      <div
                        className="h-2 w-full rounded-sm border border-white/10"
                        style={{
                          background: `linear-gradient(90deg, ${def.palette.join(', ')})`,
                        }}
                      />
                      {def.rangeLabel && (
                        <div className="text-[10px] font-mono-tabular text-slate-400 mt-0.5">
                          {def.rangeLabel}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                      {(def.legendStops ?? [{ label: def.name, color: def.swatchColor }]).map(
                        (stop) => (
                          <span
                            key={stop.label}
                            className="inline-flex items-center gap-1.5 text-[10px] text-slate-300"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-xs border border-white/20 shrink-0"
                              style={{ backgroundColor: stop.color }}
                            />
                            <span>{stop.label}</span>
                          </span>
                        ),
                      )}
                    </div>
                  )}

                  {isAvailable && resolved?.source && (
                    <div className="text-[9px] text-slate-400 truncate">{resolved.source}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Top-Right Floating Google Maps-Style Navigation Controls */}
      <div
        aria-label="Map zoom and extent controls"
        className="pointer-events-auto absolute top-3 right-3 z-20 flex flex-col gap-1.5"
      >
        <div className="flex flex-col bg-[#0B1426]/92 backdrop-blur-md border border-slate-700/80 rounded-lg shadow-xl overflow-hidden divide-y divide-slate-800">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in"
            title="Zoom in"
            className="h-9 w-9 flex items-center justify-center text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Zoom out"
            title="Zoom out"
            className="h-9 w-9 flex items-center justify-center text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleFitKarnataka}
          aria-label="Reset map view to Karnataka"
          title="Reset to Karnataka Extent"
          className="h-9 w-9 rounded-lg bg-[#0B1426]/92 backdrop-blur-md border border-slate-700/80 shadow-xl flex items-center justify-center text-slate-200 hover:bg-slate-800/80 hover:text-sky-300 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Top-Right (beside zoom stack) Live Coordinates & Zoom HUD */}
      <div
        aria-label="Live map coordinates"
        className="pointer-events-none hidden sm:flex items-center gap-2 absolute top-3 right-14 z-20 bg-[#0B1426]/90 backdrop-blur-md border border-slate-700/80 rounded-md px-3 py-1.5 text-[11px] font-mono-tabular text-slate-200 shadow-lg whitespace-nowrap"
      >
        <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
        <span ref={coordDisplayRef} data-testid="live-map-coords">
          {formatCoordinate(KARNATAKA_CENTER[0], KARNATAKA_CENTER[1], 4)}
        </span>
        <span className="text-slate-600" aria-hidden="true">
          |
        </span>
        <span className="text-slate-400">Zoom {currentZoom}</span>
      </div>
    </div>
  );
};
