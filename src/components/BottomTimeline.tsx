import React from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { TIMELINE_MAX_YEAR, TIMELINE_MIN_YEAR, TIMELINE_YEARS } from '../data/layers';
import { ComparePresetId, ViewMode } from '../types/gis';

interface BottomTimelineProps {
  selectedYear: number;
  onSelectYear: (year: number) => void;
  onPrevYear: () => void;
  onNextYear: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  viewMode: ViewMode;
  onQuickCompare: (preset: ComparePresetId) => void;
}

export const BottomTimeline: React.FC<BottomTimelineProps> = ({
  selectedYear,
  onSelectYear,
  onPrevYear,
  onNextYear,
  isPlaying,
  onTogglePlay,
  viewMode,
  onQuickCompare,
}) => {
  const modeDescriptor =
    viewMode === 'historical'
      ? 'Historical Satellite Observations'
      : viewMode === 'present'
        ? 'Present · 2026 Partial YTD'
        : '2030 Model Prediction (RF / Markov)';

  const displayYearLabel =
    viewMode === 'historical'
      ? String(selectedYear)
      : viewMode === 'present'
        ? '2026 YTD'
        : '2030 Pred.';

  const comparePreset: ComparePresetId =
    viewMode === 'prediction2030' ? '2025-vs-2030' : '2016-vs-2025';
  const compareLabel = viewMode === 'prediction2030' ? 'Compare 2025 vs 2030' : 'Compare 2016 vs 2025';

  return (
    <div
      role="region"
      aria-label="Historical Timeline 2016 to 2025"
      className="pointer-events-auto w-full max-w-2xl bg-[#0B1426]/95 backdrop-blur-md border border-slate-700/80 rounded-xl shadow-2xl px-3.5 py-2.5 sm:px-4"
    >
      <div className="flex items-center justify-between gap-2 sm:gap-3 mb-2">
        {/* Playback Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrevYear}
            disabled={viewMode === 'historical' && selectedYear <= TIMELINE_MIN_YEAR}
            aria-label="Previous year"
            title="Previous year"
            className="h-8 w-8 rounded-lg bg-[#12203B] hover:bg-[#192B4D] disabled:opacity-40 disabled:cursor-not-allowed border border-slate-700/80 text-slate-200 flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={
              isPlaying ? 'Pause historical timeline animation' : 'Play historical timeline animation'
            }
            title={isPlaying ? 'Pause' : 'Play 2016–2025 Animation'}
            className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              isPlaying
                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onNextYear}
            disabled={viewMode === 'historical' && selectedYear >= TIMELINE_MAX_YEAR}
            aria-label="Next year"
            title="Next year"
            className="h-8 w-8 rounded-lg bg-[#12203B] hover:bg-[#192B4D] disabled:opacity-40 disabled:cursor-not-allowed border border-slate-700/80 text-slate-200 flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onQuickCompare(comparePreset)}
            className="hidden md:inline-flex h-8 px-2.5 rounded-lg bg-[#12203B] hover:bg-[#192B4D] border border-slate-700/80 text-[11px] font-medium text-sky-300 items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3 h-3" />
            <span>{compareLabel}</span>
          </button>
        </div>

        {/* Selected Year & Mode Context */}
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="hidden sm:inline text-[11px] text-slate-400 truncate">
            {modeDescriptor}
          </span>
          <span className="hidden sm:inline text-slate-600" aria-hidden="true">
            ·
          </span>
          <span
            data-testid="selected-year-display"
            className={`font-mono-tabular text-sm sm:text-base font-semibold leading-none whitespace-nowrap ${
              viewMode === 'prediction2030'
                ? 'text-amber-300'
                : viewMode === 'present'
                  ? 'text-emerald-300'
                  : 'text-sky-300'
            }`}
          >
            {displayYearLabel}
          </span>
        </div>
      </div>

      {/* Slider Track + Clickable Year Ticks (2016 - 2025) */}
      <div className="flex flex-col gap-1.5">
        <input
          type="range"
          min={TIMELINE_MIN_YEAR}
          max={TIMELINE_MAX_YEAR}
          step={1}
          value={selectedYear}
          onChange={(e) => onSelectYear(Number(e.target.value))}
          aria-label="Select historical year from 2016 to 2025"
          className="w-full gis-range"
        />

        <div className="grid grid-cols-10 gap-0.5">
          {TIMELINE_YEARS.map((year) => {
            const isSelected = viewMode === 'historical' && year === selectedYear;
            return (
              <button
                key={year}
                type="button"
                onClick={() => onSelectYear(year)}
                aria-label={`Select year ${year}`}
                aria-pressed={isSelected}
                className={`py-0.5 rounded text-[10px] sm:text-[11px] font-mono-tabular text-center transition-colors ${
                  isSelected
                    ? 'bg-sky-500/20 text-sky-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <span className="hidden sm:inline">{year}</span>
                <span className="sm:hidden">&apos;{String(year).slice(2)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
