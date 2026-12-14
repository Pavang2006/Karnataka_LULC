import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Clock,
  Compass,
  Download,
  Globe2,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Mountain,
  PanelLeft,
  PanelRight,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { BASE_MAPS } from '../data/layers';
import { AdminUnit, BaseMapId, SearchResultItem, ViewMode } from '../types/gis';
import { searchLocations } from '../utils/gisLogic';

interface TopNavBarProps {
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  baseMap: BaseMapId;
  onChangeBaseMap: (baseMap: BaseMapId) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  compareMode: boolean;
  onToggleCompareMode: () => void;
  onOpenAnalytics: () => void;
  onOpenExport: () => void;
  districts: AdminUnit[];
  taluks: AdminUnit[];
  onSelectSearchResult: (result: SearchResultItem) => void;
  leftSidebarOpen: boolean;
  onToggleLeftSidebar: () => void;
  rightSidebarOpen: boolean;
  onToggleRightSidebar: () => void;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  viewMode,
  onChangeViewMode,
  baseMap,
  onChangeBaseMap,
  isFullscreen,
  onToggleFullscreen,
  compareMode,
  onToggleCompareMode,
  onOpenAnalytics,
  onOpenExport,
  districts,
  taluks,
  onSelectSearchResult,
  leftSidebarOpen,
  onToggleLeftSidebar,
  rightSidebarOpen,
  onToggleRightSidebar,
}) => {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [baseMapMenuOpen, setBaseMapMenuOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const baseMapRef = useRef<HTMLDivElement>(null);

  const results = searchLocations(query, districts, taluks, 8);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(target) &&
        (!mobileSearchRef.current || !mobileSearchRef.current.contains(target))
      ) {
        setSearchFocused(false);
      }
      if (baseMapRef.current && !baseMapRef.current.contains(target)) {
        setBaseMapMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [query]);

  const handleChooseResult = (item: SearchResultItem) => {
    onSelectSearchResult(item);
    setQuery(item.name);
    setSearchFocused(false);
    setMobileSearchOpen(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!searchFocused) setSearchFocused(true);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (results.length ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        results.length ? (prev - 1 + results.length) % results.length : 0,
      );
    } else if (e.key === 'Enter' && results[highlightedIdx]) {
      e.preventDefault();
      handleChooseResult(results[highlightedIdx]);
    } else if (e.key === 'Escape') {
      setSearchFocused(false);
      setMobileSearchOpen(false);
    }
  };

  const activeBaseMap = BASE_MAPS.find((b) => b.id === baseMap) ?? BASE_MAPS[0];

  const getBaseMapIcon = (id: BaseMapId) => {
    if (id === 'satellite') return <Globe2 className="w-3.5 h-3.5 shrink-0" />;
    if (id === 'terrain') return <Mountain className="w-3.5 h-3.5 shrink-0" />;
    return <MapIcon className="w-3.5 h-3.5 shrink-0" />;
  };

  const renderSearchDropdown = () => (
    <div
      role="listbox"
      aria-label="Location search results"
      className="absolute left-0 right-0 top-11 bg-[#0C162B] border border-slate-700/90 rounded-lg shadow-2xl overflow-hidden z-50"
    >
      {results.length === 0 ? (
        <div className="px-3.5 py-3 text-xs text-slate-400">
          No matching district, taluk, or coordinate found in Karnataka.
        </div>
      ) : (
        <ul className="max-h-72 overflow-y-auto gis-scroll py-1">
          {results.map((item, idx) => (
            <li key={item.id}>
              <button
                type="button"
                role="option"
                aria-selected={idx === highlightedIdx}
                onClick={() => handleChooseResult(item)}
                onMouseEnter={() => setHighlightedIdx(idx)}
                className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-3 transition-colors ${
                  idx === highlightedIdx
                    ? 'bg-sky-500/15 text-white'
                    : 'text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{item.name}</div>
                  <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                </div>
                <span className="font-mono-tabular text-[10px] text-slate-400 shrink-0">
                  {item.center[0].toFixed(2)}°N, {item.center[1].toFixed(2)}°E
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <header className="relative z-40 h-14 w-full bg-[#0A1324] border-b border-slate-800/90 px-2 sm:px-3 lg:px-4 flex items-center justify-between gap-1.5 sm:gap-2 lg:gap-4 shrink-0">
      {/* Left: Sidebar Toggle + Brand Identity */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onToggleLeftSidebar}
          aria-label={leftSidebarOpen ? 'Collapse layer sidebar' : 'Expand layer sidebar'}
          aria-expanded={leftSidebarOpen}
          title={leftSidebarOpen ? 'Hide Layers Panel' : 'Show Layers Panel'}
          className={`h-8 w-8 sm:h-9 sm:w-9 rounded-lg flex items-center justify-center border transition-colors shrink-0 ${
            leftSidebarOpen
              ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
              : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Custom Karnataka GeoAI emblem */}
          <div
            className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg bg-gradient-to-br from-sky-500/25 to-emerald-500/20 border border-sky-400/35 flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-sky-300" fill="none">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" strokeOpacity="0.6" />
              <path
                d="M9.8 5.2L13.5 6.4L15.8 9.2L14.6 13.8L12.9 18.4L10.3 17.6L8.7 13.2L8.2 8.6L9.8 5.2Z"
                fill="#38bdf8"
                fillOpacity="0.28"
                stroke="#38bdf8"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="11.5" r="1.5" fill="#34d399" />
            </svg>
          </div>

          <div className="flex flex-col leading-tight">
            <span className="text-xs sm:text-sm font-bold tracking-tight text-white whitespace-nowrap">
              Karnataka GeoAI
            </span>
            <span className="hidden sm:block text-[11px] font-medium text-slate-400 whitespace-nowrap">
              Land Intelligence System
            </span>
          </div>
        </div>
      </div>

      {/* Center: Desktop/Tablet Location Search Bar */}
      <div
        ref={searchContainerRef}
        className="hidden md:block relative flex-1 max-w-xs lg:max-w-md min-w-0"
      >
        <div className="relative flex items-center">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchFocused(true);
            }}
            onFocus={() => setSearchFocused(true)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search district, taluk, or lat, lon..."
            aria-label="Search Karnataka district, taluk, or coordinates"
            className="w-full h-9 pl-9 pr-8 rounded-lg bg-[#111D35] border border-slate-700/80 text-xs sm:text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-400/80 focus:ring-2 focus:ring-sky-500/20 transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSearchFocused(true);
              }}
              aria-label="Clear location search"
              className="absolute right-2 h-6 w-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700/60"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {searchFocused && renderSearchDropdown()}
      </div>

      {/* Right: Mobile Search Trigger + View Modes + Base Map Selector + Fullscreen + Right Sidebar Toggle */}
      <div className="flex items-center gap-1 sm:gap-1.5 lg:gap-2 shrink-0">
        {/* Mobile Search Button */}
        <button
          type="button"
          onClick={() => {
            setMobileSearchOpen((v) => !v);
            setSearchFocused(true);
          }}
          aria-label="Search Karnataka locations"
          aria-expanded={mobileSearchOpen}
          className={`md:hidden h-8 w-8 sm:h-9 sm:w-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
            mobileSearchOpen
              ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
              : 'bg-[#111D35] border-slate-700/80 text-slate-200'
          }`}
        >
          <Search className="w-4 h-4" />
        </button>

        {/* View Mode Segmented Controls (Desktop) */}
        <nav
          aria-label="Temporal view modes"
          className="hidden xl:flex items-center bg-[#111D35] p-0.5 rounded-lg border border-slate-800"
        >
          <button
            type="button"
            onClick={() => onChangeViewMode('historical')}
            aria-pressed={viewMode === 'historical'}
            className={`h-8 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              viewMode === 'historical'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Historical View</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeViewMode('present')}
            aria-pressed={viewMode === 'present'}
            className={`h-8 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              viewMode === 'present'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Present View</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeViewMode('prediction2030')}
            aria-pressed={viewMode === 'prediction2030'}
            className={`h-8 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              viewMode === 'prediction2030'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>2030 Prediction</span>
          </button>
        </nav>

        {/* Compact View Selector for medium/mobile viewports */}
        <div className="flex xl:hidden items-center">
          <label htmlFor="compact-view-mode" className="sr-only">
            Temporal view mode
          </label>
          <select
            id="compact-view-mode"
            value={viewMode}
            onChange={(e) => onChangeViewMode(e.target.value as ViewMode)}
            className="h-8 sm:h-9 w-[78px] sm:w-auto px-1.5 sm:px-2 rounded-lg bg-[#111D35] border border-slate-700/80 text-[11px] sm:text-xs font-medium text-slate-100 focus:outline-none focus:border-sky-400"
          >
            <option value="historical">History</option>
            <option value="present">Present</option>
            <option value="prediction2030">2030 AI</option>
          </select>
        </div>

        {/* Split-Screen Compare, Analytics Dashboard, & Export Tools */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleCompareMode}
            aria-pressed={compareMode}
            title="Split-Screen Map Comparison (2016 vs 2025 / 2020 vs 2025 / 2025 vs 2030)"
            className={`h-8 sm:h-9 px-2 sm:px-2.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              compareMode
                ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                : 'bg-[#111D35] border-slate-700/80 hover:border-slate-600 text-slate-200 hover:text-white'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden 2xl:inline">Compare</span>
          </button>

          <button
            type="button"
            onClick={onOpenAnalytics}
            title="Analytics Dashboard & Model Validation"
            className="h-8 sm:h-9 px-2 sm:px-2.5 rounded-lg bg-[#111D35] border border-slate-700/80 hover:border-slate-600 text-xs font-medium text-slate-200 hover:text-white flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0 text-sky-400" />
            <span className="hidden 2xl:inline">Analytics</span>
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            title="Export Maps (PNG), CSV Statistics, GeoJSON & PDF Report"
            className="h-8 sm:h-9 px-2 sm:px-2.5 rounded-lg bg-[#111D35] border border-slate-700/80 hover:border-slate-600 text-xs font-medium text-slate-200 hover:text-white flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            <span className="hidden 2xl:inline">Export</span>
          </button>
        </div>

        {/* Base Map Selector Dropdown */}
        <div ref={baseMapRef} className="relative">
          <button
            type="button"
            onClick={() => setBaseMapMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={baseMapMenuOpen}
            aria-label={`Base map selector: ${activeBaseMap.name}`}
            className="h-8 w-8 sm:h-9 sm:w-auto sm:px-2.5 rounded-lg bg-[#111D35] border border-slate-700/80 hover:border-slate-600 text-xs font-medium text-slate-100 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            {getBaseMapIcon(activeBaseMap.id)}
            <span className="hidden md:inline">{activeBaseMap.shortLabel}</span>
          </button>

          {baseMapMenuOpen && (
            <div
              role="menu"
              aria-label="Select base map"
              className="absolute right-0 top-11 w-52 bg-[#0C162B] border border-slate-700/90 rounded-lg shadow-2xl py-1 z-50"
            >
              <div className="px-3 py-1.5 text-[11px] font-medium text-slate-400 border-b border-slate-800">
                Base Map Layer
              </div>
              {BASE_MAPS.map((bm) => {
                const selected = bm.id === baseMap;
                return (
                  <button
                    key={bm.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    onClick={() => {
                      onChangeBaseMap(bm.id);
                      setBaseMapMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                      selected
                        ? 'bg-sky-500/15 text-sky-300 font-semibold'
                        : 'text-slate-200 hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {getBaseMapIcon(bm.id)}
                      <span>{bm.name}</span>
                    </span>
                    {selected && <span className="text-[10px] font-mono-tabular">Active</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Fullscreen Button */}
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit full-screen mode' : 'Enter full-screen mode'}
          title={isFullscreen ? 'Exit Full-Screen' : 'Full-Screen Mode'}
          className="hidden sm:flex h-9 w-9 rounded-lg bg-[#111D35] border border-slate-700/80 hover:border-slate-600 text-slate-200 hover:text-white items-center justify-center shrink-0 transition-colors"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>

        {/* Right Panel Toggle */}
        <button
          type="button"
          onClick={onToggleRightSidebar}
          aria-label={rightSidebarOpen ? 'Collapse district information panel' : 'Expand district information panel'}
          aria-expanded={rightSidebarOpen}
          title={rightSidebarOpen ? 'Hide Region Inspector' : 'Show Region Inspector'}
          className={`h-8 w-8 sm:h-9 sm:w-9 rounded-lg flex items-center justify-center border transition-colors shrink-0 ${
            rightSidebarOpen
              ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
              : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <PanelRight className="w-4 h-4" />
        </button>
      </div>

      {/* Mobile Floating Search Drawer */}
      {mobileSearchOpen && (
        <div
          ref={mobileSearchRef}
          className="md:hidden absolute inset-x-0 top-14 bg-[#0A1324] border-b border-slate-800 px-3 py-2.5 shadow-2xl z-50"
        >
          <div className="relative flex items-center">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchFocused(true);
              }}
              onFocus={() => setSearchFocused(true)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search Karnataka district, taluk, or lat, lon..."
              aria-label="Search Karnataka district, taluk, or coordinates"
              className="w-full h-9 pl-9 pr-8 rounded-lg bg-[#111D35] border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-400/80"
            />
            <button
              type="button"
              onClick={() => {
                if (query) {
                  setQuery('');
                } else {
                  setMobileSearchOpen(false);
                }
              }}
              aria-label="Close mobile location search"
              className="absolute right-2 h-6 w-6 rounded flex items-center justify-center text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {searchFocused && renderSearchDropdown()}
        </div>
      )}
    </header>
  );
};
