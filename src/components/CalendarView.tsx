import { useEffect, useMemo, useState } from 'react';
import * as Astronomy from 'astronomy-engine';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  EVENT_CATEGORY_META,
  type AiRecommendation,
  type CelestialEvent,
  type EventCategory,
  type IssTelemetry,
  type UserPreferences,
} from '../types/skycast';
import { getMoonPhaseName } from '../lib/astronomy';
import { formatLocalDate, formatLocalDateTime, formatLocalTime } from '../lib/format';
import { MoonPhaseGraphic } from './MoonPhaseGraphic';

interface CalendarViewProps {
  prefs: UserPreferences;
  events: CelestialEvent[];
  savedEventIds: Set<string>;
  geminiAvailable: boolean;
  recommendations: AiRecommendation[];
  recsLoading: boolean;
  recsError: string | null;
  onRefreshRecommendations: () => void;
  apiStatus: {
    neoError: string | null;
    cometsError: string | null;
    iss: IssTelemetry | null;
  };
  onToggleSave: (event: CelestialEvent) => void;
  onOpenEvent: (event: CelestialEvent) => void;
}

type SimpleFilterId =
  | 'all'
  | 'moon'
  | 'planets'
  | 'meteors'
  | 'eclipses'
  | 'comets-asteroids'
  | 'saved';

const CATEGORY_COLOR: Record<EventCategory, { dot: string; text: string; label: string }> = {
  'solar-eclipse': { dot: '#F0B65A', text: '#F7CE84', label: 'Solar Eclipse' },
  'lunar-eclipse': { dot: '#E07A68', text: '#F2A396', label: 'Lunar Eclipse' },
  'meteor-shower': { dot: '#B8B3E6', text: '#D0CCF5', label: 'Meteor Shower' },
  conjunction: { dot: '#73C2FB', text: '#9FD5FC', label: 'Planets' },
  opposition: { dot: '#59B4E8', text: '#90CCF2', label: 'Opposition' },
  comet: { dot: '#6DD3B5', text: '#98E3CC', label: 'Comet' },
  asteroid: { dot: '#9FAAB9', text: '#C5CED9', label: 'Asteroid' },
  occultation: { dot: '#D9C89E', text: '#EDE0BF', label: 'Moon' },
  'iss-pass': { dot: '#F59E7A', text: '#F9BCA4', label: 'ISS Pass' },
};

function matchesSimpleFilter(
  ev: CelestialEvent,
  filter: SimpleFilterId,
  savedEventIds: Set<string>
): boolean {
  if (filter === 'all') return true;
  if (filter === 'saved') return savedEventIds.has(ev.id);
  if (filter === 'moon') {
    return (
      ev.category === 'lunar-eclipse' ||
      ev.category === 'occultation' ||
      ev.name.toLowerCase().includes('moon')
    );
  }
  if (filter === 'planets') {
    return ev.category === 'conjunction' || ev.category === 'opposition';
  }
  if (filter === 'meteors') {
    return ev.category === 'meteor-shower';
  }
  if (filter === 'eclipses') {
    return ev.category === 'solar-eclipse' || ev.category === 'lunar-eclipse';
  }
  if (filter === 'comets-asteroids') {
    return ev.category === 'comet' || ev.category === 'asteroid';
  }
  return true;
}

function getVisibilityBadge(status: CelestialEvent['visibilityStatus']): {
  label: string;
  className: string;
  dotColor: string;
} {
  if (status === 'visible') {
    return {
      label: 'Visible from your city',
      className: 'text-[#9EE0BE]',
      dotColor: '#6DD3B5',
    };
  }
  if (status === 'possible') {
    return {
      label: 'May be visible',
      className: 'text-[#F2D593]',
      dotColor: '#D4AF6A',
    };
  }
  if (status === 'not-visible') {
    return {
      label: 'Not visible here',
      className: 'text-[#9BA4BA]',
      dotColor: '#6B748A',
    };
  }
  return {
    label: 'Telescope / tracking event',
    className: 'text-[#B9C2D8]',
    dotColor: '#8B95AC',
  };
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getCountdownParts(targetIso: string, nowMs: number) {
  const diff = Math.max(0, new Date(targetIso).getTime() - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { diff, days, hours, minutes, seconds };
}

function getEventMonthKey(dateIso: string): string {
  const d = new Date(dateIso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthHeading(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, 15).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function formatBigDay(dateIso: string, tz: string): { day: string; weekdayMonth: string } {
  const d = new Date(dateIso);
  try {
    const day = new Intl.DateTimeFormat('en-US', { timeZone: tz, day: '2-digit' }).format(d);
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(d);
    const month = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short' }).format(d);
    return { day, weekdayMonth: `${weekday} · ${month}`.toUpperCase() };
  } catch {
    return {
      day: String(d.getDate()).padStart(2, '0'),
      weekdayMonth: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short' }).toUpperCase(),
    };
  }
}

export function CalendarView({
  prefs,
  events,
  savedEventIds,
  geminiAvailable,
  recommendations,
  recsLoading,
  recsError,
  onRefreshRecommendations,
  apiStatus,
  onToggleSave,
  onOpenEvent,
}: CalendarViewProps) {
  const [viewMode, setViewMode] = useState<'timeline' | 'month'>('timeline');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedFilter, setSelectedFilter] = useState<SimpleFilterId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Live 1-second countdown ticker for Next Big Event banner
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Close day bottom sheet with Escape key
  useEffect(() => {
    if (!selectedDayKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedDayKey(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedDayKey]);

  // Real next big event banner (strictly future real event, prioritizing major)
  const nextBigEvent = useMemo(() => {
    const future = events.filter((e) => new Date(e.dateIso).getTime() > nowMs);
    return future.find((e) => e.importance === 'major') ?? future[0] ?? events[0] ?? null;
  }, [events, nowMs]);

  const countdown = useMemo(() => {
    if (!nextBigEvent) return null;
    return getCountdownParts(nextBigEvent.dateIso, nowMs);
  }, [nextBigEvent, nowMs]);

  // Build simple filter chips — ONLY show categories that actually have real events!
  const filterChips = useMemo(() => {
    const defs: Array<{ id: SimpleFilterId; label: string }> = [
      { id: 'all', label: 'All' },
      { id: 'moon', label: 'Moon' },
      { id: 'planets', label: 'Planets' },
      { id: 'meteors', label: 'Meteors' },
      { id: 'eclipses', label: 'Eclipses' },
      { id: 'comets-asteroids', label: 'Comets and asteroids' },
      { id: 'saved', label: 'Saved' },
    ];
    return defs
      .map((d) => ({
        ...d,
        count: events.filter((ev) => matchesSimpleFilter(ev, d.id, savedEventIds)).length,
      }))
      .filter((d) => d.id === 'all' || d.count > 0 || d.id === selectedFilter);
  }, [events, savedEventIds, selectedFilter]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (!matchesSimpleFilter(ev, selectedFilter, savedEventIds)) return false;
      if (!q) return true;
      return (
        ev.name.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        EVENT_CATEGORY_META[ev.category].label.toLowerCase().includes(q) ||
        CATEGORY_COLOR[ev.category].label.toLowerCase().includes(q) ||
        ev.source.toLowerCase().includes(q)
      );
    });
  }, [events, selectedFilter, savedEventIds, searchQuery]);

  // Group timeline events cleanly by real month
  const timelineGroups = useMemo(() => {
    const map = new Map<string, CelestialEvent[]>();
    for (const ev of filteredEvents) {
      const mKey = getEventMonthKey(ev.dateIso);
      const list = map.get(mKey) ?? [];
      list.push(ev);
      map.set(mKey, list);
    }
    return Array.from(map.entries()).map(([monthKey, items]) => ({
      monthKey,
      heading: formatMonthHeading(monthKey),
      items,
    }));
  }, [filteredEvents]);

  const eventsByDateKey = useMemo(() => {
    const map = new Map<string, CelestialEvent[]>();
    for (const ev of filteredEvents) {
      const key = toDateKey(new Date(ev.dateIso));
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    return map;
  }, [filteredEvents]);

  // Spacious Month grid with real Astronomy.MoonPhase per cell
  const monthGrid = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{
      date: Date;
      key: string;
      inMonth: boolean;
      moonPhaseAngleDeg: number;
      moonPhaseName: string;
      moonIllumPct: number;
      isSpecialMoon: boolean;
    }> = [];

    const makeCell = (date: Date, inMonth: boolean) => {
      const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
      const angle = Astronomy.MoonPhase(noon);
      const illum = Math.round(Astronomy.Illumination(Astronomy.Body.Moon, noon).phase_fraction * 100);
      const name = getMoonPhaseName(angle);
      return {
        date,
        key: toDateKey(date),
        inMonth,
        moonPhaseAngleDeg: angle,
        moonPhaseName: name,
        moonIllumPct: illum,
        isSpecialMoon: name === 'Full Moon' || name === 'New Moon',
      };
    };

    for (let i = startOffset - 1; i >= 0; i--) {
      cells.push(makeCell(new Date(year, month, -i), false));
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(makeCell(new Date(year, month, day), true));
    }
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1].date;
      cells.push(makeCell(new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1), false));
    }
    return cells;
  }, [cursorDate]);

  const todayKey = toDateKey(new Date());
  const monthLabel = cursorDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const selectedDayInfo = selectedDayKey
    ? monthGrid.find((c) => c.key === selectedDayKey) ?? null
    : null;
  const selectedDayEvents = selectedDayKey ? eventsByDateKey.get(selectedDayKey) ?? [] : [];

  const navigateMonth = (dir: -1 | 1) => {
    setSelectedDayKey(null);
    setCursorDate((prev) => {
      const next = new Date(prev);
      next.setDate(1);
      next.setMonth(next.getMonth() + dir);
      return next;
    });
  };

  const resetFilters = () => {
    setSelectedFilter('all');
    setSearchQuery('');
  };

  const renderDayPanelBody = () => {
    if (!selectedDayKey) {
      return (
        <div className="py-10 text-center space-y-2">
          <CalendarDays className="w-7 h-7 text-[#D4AF6A]/60 mx-auto" strokeWidth={1.5} />
          <p className="font-serif text-2xl text-white">Pick a date</p>
          <p className="text-sm text-[#A9B2C7] leading-relaxed max-w-[26ch] mx-auto">
            Tap any day on the calendar to see its Moon phase and scheduled sky events.
          </p>
        </div>
      );
    }

    const formattedDay = formatLocalDate(`${selectedDayKey}T12:00:00`, prefs.timezone);

    return (
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/[0.1]">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[#D4AF6A]">
              Selected date
            </p>
            <h3 className="font-serif text-3xl text-white mt-1 leading-tight">{formattedDay}</h3>
          </div>
          <button
            type="button"
            onClick={() => setSelectedDayKey(null)}
            aria-label="Close day details"
            className="w-9 h-9 rounded-full border border-white/[0.18] flex items-center justify-center text-[#C7D0E4] hover:text-white hover:border-[#D4AF6A] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {selectedDayInfo ? (
          <div className="flex items-center gap-3.5 py-1">
            <MoonPhaseGraphic phaseAngleDeg={selectedDayInfo.moonPhaseAngleDeg} size={42} />
            <div>
              <p className="text-sm font-medium text-white">{selectedDayInfo.moonPhaseName}</p>
              <p className="text-xs text-[#A9B2C7]">
                {selectedDayInfo.moonIllumPct}% illuminated
              </p>
            </div>
          </div>
        ) : null}

        {selectedDayEvents.length === 0 ? (
          <div className="py-8 border-t border-white/[0.08] space-y-1.5">
            <p className="font-serif text-xl text-white">A quiet sky night</p>
            <p className="text-sm text-[#A9B2C7] leading-relaxed">
              No major events match your filters on this date. It is still a great night to step out and check the Moon or planets on the Sky Map.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.08] border-t border-white/[0.08]">
            {selectedDayEvents.map((ev) => {
              const cat = CATEGORY_COLOR[ev.category];
              const vis = getVisibilityBadge(ev.visibilityStatus);
              const saved = savedEventIds.has(ev.id);
              return (
                <article key={ev.id} className="py-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenEvent(ev)}
                      className="w-16 h-16 rounded-xl overflow-hidden bg-[#070B14] shrink-0"
                    >
                      <img
                        src={ev.imageUrl || EVENT_CATEGORY_META[ev.category].imageUrl}
                        alt={ev.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: cat.dot }}
                        />
                        <span style={{ color: cat.text }}>{cat.label}</span>
                        <span className="text-[#778096]">·</span>
                        <span className="text-[#A9B2C7] tabular-nums">
                          {formatLocalTime(ev.dateIso, prefs.timezone)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenEvent(ev)}
                        className="text-left font-serif text-xl text-white hover:text-[#D4AF6A] leading-snug transition-colors"
                      >
                        {ev.name}
                      </button>
                      <p className={`text-xs flex items-center gap-1.5 ${vis.className}`}>
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: vis.dotColor }}
                        />
                        {vis.label}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenEvent(ev)}
                      className="flex-1 min-h-[40px] rounded-full bg-[#F2F4F8] hover:bg-white text-[#05070B] text-xs font-semibold transition-colors"
                    >
                      See details
                    </button>
                    <button
                      type="button"
                      aria-label={saved ? `Unsave ${ev.name}` : `Save ${ev.name}`}
                      onClick={() => onToggleSave(ev)}
                      className={`min-w-[40px] min-h-[40px] rounded-full border flex items-center justify-center transition-colors ${
                        saved
                          ? 'border-[#D4AF6A] bg-[#D4AF6A]/15 text-[#F0CC83]'
                          : 'border-white/[0.18] text-[#C7D0E4] hover:border-white/40 hover:text-white'
                      }`}
                    >
                      {saved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-[1380px] mx-auto px-5 md:px-10 pt-8 md:pt-12 pb-28 space-y-12 md:space-y-14">
      {/* 1. NEXT BIG EVENT HERO BANNER with image & live countdown */}
      {nextBigEvent ? (
        <section
          aria-label="Next big celestial event"
          className="relative rounded-3xl overflow-hidden border border-white/[0.12] bg-[#080C16] min-h-[380px] md:min-h-[430px] flex items-end"
        >
          <img
            src={nextBigEvent.imageUrl || EVENT_CATEGORY_META[nextBigEvent.category].imageUrl}
            alt={nextBigEvent.name}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#05070B] via-[#05070B]/70 to-[#05070B]/25" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#05070B]/92 via-[#05070B]/55 to-transparent" />

          <div className="relative z-10 w-full p-6 sm:p-9 md:p-12 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
            <div className="space-y-4 max-w-2xl">
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium uppercase tracking-[0.18em]">
                <span className="text-[#D4AF6A]">Next Big Event</span>
                <span className="text-white/30">·</span>
                <span
                  className="inline-flex items-center gap-1.5"
                  style={{ color: CATEGORY_COLOR[nextBigEvent.category].text }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: CATEGORY_COLOR[nextBigEvent.category].dot }}
                  />
                  {CATEGORY_COLOR[nextBigEvent.category].label}
                </span>
              </div>

              <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl text-white leading-[1.03]">
                {nextBigEvent.name}
              </h1>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#DDE2EF]">
                <span>{formatLocalDateTime(nextBigEvent.dateIso, prefs.timezone)}</span>
                <span className="text-white/30 hidden sm:inline">·</span>
                {(() => {
                  const vis = getVisibilityBadge(nextBigEvent.visibilityStatus);
                  return (
                    <span className={`inline-flex items-center gap-1.5 font-medium ${vis.className}`}>
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: vis.dotColor }}
                      />
                      {vis.label}
                    </span>
                  );
                })()}
              </div>

              <p className="text-sm sm:text-base text-[#C7CDE0] leading-relaxed max-w-[58ch] line-clamp-2">
                {nextBigEvent.description}
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenEvent(nextBigEvent)}
                  className="inline-flex items-center gap-2 min-h-[48px] px-6 rounded-full bg-[#D4AF6A] hover:bg-[#E2C282] text-[#05070B] text-sm font-semibold transition-colors"
                >
                  <span>See event details</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSave(nextBigEvent)}
                  className={`inline-flex items-center gap-2 min-h-[48px] px-5 rounded-full border text-sm font-medium transition-colors ${
                    savedEventIds.has(nextBigEvent.id)
                      ? 'border-[#D4AF6A] bg-[#D4AF6A]/18 text-[#F7DC9F]'
                      : 'border-white/[0.26] bg-[#05070B]/55 text-white hover:border-[#D4AF6A]'
                  }`}
                >
                  {savedEventIds.has(nextBigEvent.id) ? (
                    <>
                      <BookmarkCheck className="w-4 h-4" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-4 h-4" />
                      <span>Save</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Live Countdown */}
            {countdown && countdown.diff > 0 ? (
              <div
                aria-label="Countdown to next big event"
                className="flex items-end gap-4 sm:gap-6 shrink-0 pt-2 lg:pt-0"
              >
                {[
                  { label: 'Days', value: String(countdown.days) },
                  { label: 'Hours', value: String(countdown.hours).padStart(2, '0') },
                  { label: 'Min', value: String(countdown.minutes).padStart(2, '0') },
                  { label: 'Sec', value: String(countdown.seconds).padStart(2, '0') },
                ].map((unit) => (
                  <div key={unit.label} className="text-left">
                    <p className="font-serif text-4xl sm:text-5xl text-white tabular-nums leading-none">
                      {unit.value}
                    </p>
                    <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#D4AF6A] mt-1.5">
                      {unit.label}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="shrink-0">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF6A]">
                  Happening now
                </p>
              </div>
            )}
          </div>
        </section>
      ) : (
        <header className="pt-4 pb-6 border-b border-white/[0.08]">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#D4AF6A]">
            {prefs.locationName}
          </p>
          <h1 className="font-serif text-5xl text-white mt-2">Calendar</h1>
        </header>
      )}

      {/* 2. Toolbar: View Toggle (Timeline / Month) + Search + Simple Category Filter Chips */}
      <div className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Timeline / Month switcher */}
          <div
            role="tablist"
            aria-label="Calendar view mode"
            className="inline-flex items-center self-start p-1 rounded-full bg-[#0A0F1A] border border-white/[0.14]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'timeline'}
              onClick={() => {
                setViewMode('timeline');
                setSelectedDayKey(null);
              }}
              className={`inline-flex items-center gap-2 min-h-[40px] px-4 rounded-full text-sm font-medium transition-colors ${
                viewMode === 'timeline'
                  ? 'bg-[#D4AF6A] text-[#05070B]'
                  : 'text-[#C7D0E4] hover:text-white'
              }`}
            >
              <List className="w-4 h-4" />
              <span>Timeline</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'month'}
              onClick={() => setViewMode('month')}
              className={`inline-flex items-center gap-2 min-h-[40px] px-4 rounded-full text-sm font-medium transition-colors ${
                viewMode === 'month'
                  ? 'bg-[#D4AF6A] text-[#05070B]'
                  : 'text-[#C7D0E4] hover:text-white'
              }`}
            >
              <CalendarDays className="w-4 h-4" />
              <span>Month</span>
            </button>
          </div>

          {/* Search input */}
          <div className="relative w-full md:max-w-sm bg-[#0A0F1A] border border-white/[0.15] focus-within:border-[#D4AF6A] rounded-full transition-colors">
            <Search className="w-4 h-4 text-[#98A1B8] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search eclipses, meteors, planets…"
              aria-label="Search upcoming events"
              className="w-full bg-transparent pl-11 pr-9 min-h-[44px] text-sm text-white placeholder:text-[#778096] outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#98A1B8] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Simple Filter Chips (only showing real populated categories) */}
        <div
          className="flex items-center gap-2 overflow-x-auto pb-1 -mx-5 px-5 md:mx-0 md:px-0 md:flex-wrap"
          aria-label="Filter events by category"
        >
          {filterChips.map((chip) => {
            const active = selectedFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSelectedFilter(chip.id)}
                className={`shrink-0 inline-flex items-center gap-2 min-h-[40px] px-4 rounded-full text-sm font-medium border transition-colors ${
                  active
                    ? 'bg-[#F2F4F8] border-[#F2F4F8] text-[#05070B]'
                    : 'bg-transparent border-white/[0.16] text-[#C7D0E4] hover:border-[#D4AF6A] hover:text-white'
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`text-xs tabular-nums ${
                    active ? 'text-[#05070B]/65' : 'text-[#8993AA]'
                  }`}
                >
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. DEFAULT VIEW: TIMELINE GROUPED BY MONTH */}
      {viewMode === 'timeline' ? (
        <section aria-label="Upcoming events timeline" className="space-y-14">
          {timelineGroups.length === 0 ? (
            <div className="py-20 text-center border-t border-b border-white/[0.08] space-y-4">
              <Sparkles className="w-8 h-8 text-[#D4AF6A]/65 mx-auto" strokeWidth={1.4} />
              <h2 className="font-serif text-3xl text-white">
                {selectedFilter === 'saved'
                  ? 'No saved events yet'
                  : 'No events match right now'}
              </h2>
              <p className="text-base text-[#A9B2C7] max-w-md mx-auto leading-relaxed">
                {selectedFilter === 'saved'
                  ? 'Tap the bookmark icon on any eclipse, meteor shower, or planetary gathering to keep it right here.'
                  : 'Try switching back to All or clearing your search to browse every real upcoming event.'}
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-full border border-white/[0.2] hover:border-[#D4AF6A] text-sm font-medium text-white transition-colors"
              >
                Show all events
              </button>
            </div>
          ) : (
            timelineGroups.map((group) => (
              <div key={group.monthKey} className="space-y-6">
                <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-white/[0.12]">
                  <h2 className="font-serif text-3xl md:text-4xl text-white">
                    {group.heading}
                  </h2>
                  <span className="text-xs font-medium uppercase tracking-[0.16em] text-[#9BA4BA] tabular-nums">
                    {group.items.length} event{group.items.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="divide-y divide-white/[0.07]">
                  {group.items.map((ev) => {
                    const saved = savedEventIds.has(ev.id);
                    const cat = CATEGORY_COLOR[ev.category];
                    const vis = getVisibilityBadge(ev.visibilityStatus);
                    const dateBits = formatBigDay(ev.dateIso, prefs.timezone);

                    return (
                      <article
                        key={ev.id}
                        className="group py-6 grid grid-cols-12 gap-4 sm:gap-6 items-center hover:bg-white/[0.02] px-2 -mx-2 rounded-2xl transition-colors"
                      >
                        {/* Large date column */}
                        <div className="col-span-3 sm:col-span-2 text-left shrink-0">
                          <p className="font-serif text-4xl sm:text-5xl text-white leading-none tabular-nums">
                            {dateBits.day}
                          </p>
                          <p className="text-[11px] font-medium tracking-[0.12em] text-[#D4AF6A] mt-1">
                            {dateBits.weekdayMonth}
                          </p>
                        </div>

                        {/* Event image thumbnail */}
                        <button
                          type="button"
                          onClick={() => onOpenEvent(ev)}
                          aria-label={`Open ${ev.name}`}
                          className="col-span-3 sm:col-span-2 h-20 sm:h-24 rounded-2xl overflow-hidden bg-[#080D17] shrink-0"
                        >
                          <img
                            src={ev.imageUrl || EVENT_CATEGORY_META[ev.category].imageUrl}
                            alt={ev.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        </button>

                        {/* Name, category color, visibility status */}
                        <div className="col-span-6 sm:col-span-6 min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium">
                            <span
                              className="inline-flex items-center gap-1.5"
                              style={{ color: cat.text }}
                            >
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: cat.dot }}
                              />
                              {cat.label}
                            </span>
                            <span className={`inline-flex items-center gap-1.5 ${vis.className}`}>
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: vis.dotColor }}
                              />
                              {vis.label}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenEvent(ev)}
                            className="text-left block w-full"
                          >
                            <h3 className="font-serif text-xl sm:text-2xl md:text-[26px] text-white group-hover:text-[#D4AF6A] transition-colors leading-snug">
                              {ev.name}
                            </h3>
                          </button>

                          <p className="hidden sm:block text-sm text-[#9FA9BF] truncate">
                            {formatLocalTime(ev.dateIso, prefs.timezone)} · {ev.visibilitySummary}
                          </p>
                        </div>

                        {/* Save button (right aligned on desktop, clean row on narrow mobile) */}
                        <div className="col-span-12 sm:col-span-2 flex items-center justify-between sm:justify-end gap-3 pt-1 sm:pt-0">
                          <span className="sm:hidden text-xs text-[#9FA9BF]">
                            {formatLocalTime(ev.dateIso, prefs.timezone)} · {ev.visibilitySummary}
                          </span>
                          <button
                            type="button"
                            aria-label={saved ? `Unsave ${ev.name}` : `Save ${ev.name}`}
                            onClick={() => onToggleSave(ev)}
                            className={`inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-full border text-xs font-medium shrink-0 transition-colors ${
                              saved
                                ? 'border-[#D4AF6A] bg-[#D4AF6A]/14 text-[#F5DA9A]'
                                : 'border-white/[0.16] text-[#D2D9EB] hover:border-[#D4AF6A] hover:text-white'
                            }`}
                          >
                            {saved ? (
                              <>
                                <BookmarkCheck className="w-4 h-4" />
                                <span className="sm:hidden lg:inline">Saved</span>
                              </>
                            ) : (
                              <>
                                <Bookmark className="w-4 h-4" />
                                <span className="sm:hidden lg:inline">Save</span>
                              </>
                            )}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </section>
      ) : (
        /* 4. MONTH VIEW: Spacious grid with real Moon phases + colored event dots + side panel / bottom sheet */
        <section aria-label="Monthly calendar view" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-5">
            {/* Month controls */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 sm:gap-5">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => navigateMonth(-1)}
                  className="w-10 h-10 rounded-full border border-white/[0.16] flex items-center justify-center text-[#D2D9EB] hover:border-[#D4AF6A] hover:text-white transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h2 className="font-serif text-2xl sm:text-3xl text-white min-w-[175px] sm:min-w-[220px] text-center">
                  {monthLabel}
                </h2>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => navigateMonth(1)}
                  className="w-10 h-10 rounded-full border border-white/[0.16] flex items-center justify-center text-[#D2D9EB] hover:border-[#D4AF6A] hover:text-white transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCursorDate(now);
                  setSelectedDayKey(toDateKey(now));
                }}
                className="min-h-[40px] px-4 rounded-full border border-white/[0.16] text-xs font-medium text-[#D4AF6A] hover:border-[#D4AF6A] transition-colors"
              >
                Today
              </button>
            </div>

            {/* Grid */}
            <div className="rounded-2xl overflow-hidden border border-white/[0.1] bg-[#070B14]/75">
              <div className="grid grid-cols-7 border-b border-white/[0.08]">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                  <div
                    key={day}
                    className="py-3 text-center text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E98AF]"
                  >
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {monthGrid.map((cell) => {
                  const dayEvents = eventsByDateKey.get(cell.key) ?? [];
                  const isToday = cell.key === todayKey;
                  const isSelected = cell.key === selectedDayKey;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() =>
                        setSelectedDayKey((prev) => (prev === cell.key ? null : cell.key))
                      }
                      aria-label={`${formatLocalDate(`${cell.key}T12:00:00`, prefs.timezone)}, ${cell.moonPhaseName}, ${dayEvents.length} events`}
                      className={`min-h-[72px] sm:min-h-[96px] p-2 sm:p-3 border-r border-b border-white/[0.06] last:border-r-0 flex flex-col justify-between text-left transition-colors ${
                        isSelected
                          ? 'bg-[#D4AF6A]/15 ring-1 ring-inset ring-[#D4AF6A]/70'
                          : cell.inMonth
                            ? 'hover:bg-white/[0.04]'
                            : 'opacity-35 hover:opacity-65'
                      }`}
                    >
                      <div className="w-full flex items-start justify-between gap-1">
                        <span
                          className={`text-xs sm:text-sm font-medium tabular-nums ${
                            isToday
                              ? 'w-6 h-6 rounded-full bg-[#D4AF6A] text-[#05070B] flex items-center justify-center font-semibold'
                              : 'text-[#DDE3F2]'
                          }`}
                        >
                          {cell.date.getDate()}
                        </span>
                        <span
                          title={`${cell.moonPhaseName} (${cell.moonIllumPct}% lit)`}
                          className={cell.isSpecialMoon ? 'opacity-100' : 'opacity-65'}
                        >
                          <MoonPhaseGraphic phaseAngleDeg={cell.moonPhaseAngleDeg} size={15} />
                        </span>
                      </div>

                      {/* Colored event dots */}
                      <div className="flex flex-wrap items-center gap-1 pt-2">
                        {dayEvents.slice(0, 4).map((ev) => (
                          <span
                            key={ev.id}
                            title={ev.name}
                            className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: CATEGORY_COLOR[ev.category].dot }}
                          />
                        ))}
                        {dayEvents.length > 4 ? (
                          <span className="text-[10px] text-[#A9B2C7] font-medium leading-none">
                            +{dayEvents.length - 4}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Minimal color legend */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#9BA4BA] pt-1">
              {[
                { label: 'Eclipse', dot: '#F0B65A' },
                { label: 'Meteors', dot: '#B8B3E6' },
                { label: 'Planets', dot: '#73C2FB' },
                { label: 'Comets & Asteroids', dot: '#6DD3B5' },
                { label: 'Moon', dot: '#D9C89E' },
              ].map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: item.dot }}
                  />
                  {item.label}
                </span>
              ))}
            </div>
          </div>

          {/* Desktop Side Panel */}
          <aside className="hidden lg:block lg:col-span-4 sticky top-24 rounded-2xl bg-[#090D16] border border-white/[0.12] p-6">
            {renderDayPanelBody()}
          </aside>

          {/* Mobile Bottom Sheet */}
          {selectedDayKey ? (
            <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
              <button
                type="button"
                aria-label="Close day sheet"
                onClick={() => setSelectedDayKey(null)}
                className="absolute inset-0 bg-black/70"
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Events for selected date"
                className="relative z-10 max-h-[82vh] overflow-y-auto rounded-t-3xl bg-[#0A0F1A] border-t border-white/[0.16] px-5 pt-3 pb-10 shadow-2xl"
              >
                <div className="w-10 h-1 rounded-full bg-white/25 mx-auto mb-4" />
                {renderDayPanelBody()}
              </div>
            </div>
          ) : null}
        </section>
      )}

      {/* 5. Personalized Picks (Gemini AI — kept intact!) */}
      {geminiAvailable ? (
        <section className="pt-10 border-t border-white/[0.08] space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#D4AF6A] mb-1">
                Picked for you
              </p>
              <h2 className="font-serif text-3xl text-white">Worth watching</h2>
            </div>
            <button
              type="button"
              onClick={onRefreshRecommendations}
              disabled={recsLoading}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-full border border-white/[0.16] hover:border-[#D4AF6A] text-sm text-[#D2D9EB] hover:text-white transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${recsLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {recsLoading ? (
            <div className="py-6 flex items-center gap-2.5 text-sm text-[#B2B9CC]">
              <Loader2 className="w-4 h-4 animate-spin text-[#D4AF6A]" />
              Finding the best picks for your city…
            </div>
          ) : recsError ? (
            <p className="text-sm text-[#F0CC83]">{recsError}</p>
          ) : recommendations.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {recommendations.map((rec) => {
                const ev = events.find((e) => e.id === rec.eventId);
                if (!ev) return null;
                const cat = CATEGORY_COLOR[ev.category];
                return (
                  <button
                    key={rec.eventId}
                    type="button"
                    onClick={() => onOpenEvent(ev)}
                    className="text-left space-y-2.5 group rounded-2xl border border-white/[0.1] hover:border-[#D4AF6A]/60 bg-[#080C16] p-6 transition-colors"
                  >
                    <p className="text-xs font-medium flex items-center gap-2" style={{ color: cat.text }}>
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: cat.dot }}
                      />
                      <span>
                        {cat.label} · {formatLocalDate(ev.dateIso, prefs.timezone)}
                      </span>
                    </p>
                    <h3 className="font-serif text-2xl text-white group-hover:text-[#D4AF6A] transition-colors">
                      {rec.headline}
                    </h3>
                    <p className="text-sm text-[#B8C0D6] leading-relaxed">{rec.rationale}</p>
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              onClick={onRefreshRecommendations}
              className="min-h-[44px] px-5 rounded-full border border-white/[0.2] hover:border-[#D4AF6A] text-sm font-medium text-white transition-colors"
            >
              Suggest events for me
            </button>
          )}
        </section>
      ) : null}

      {/* Quiet notes when live feeds are unavailable */}
      {apiStatus.neoError || apiStatus.cometsError ? (
        <div className="pt-8 border-t border-white/[0.06] text-xs text-[#98A1B8] space-y-1.5 max-w-3xl">
          <p className="font-medium text-[#C4CBE0]">Some live feeds are temporarily unavailable</p>
          {apiStatus.neoError ? <p>Asteroid list: {apiStatus.neoError}</p> : null}
          {apiStatus.cometsError ? <p>Comet list: {apiStatus.cometsError}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
