import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  ALL_EVENT_CATEGORIES,
  EVENT_CATEGORY_META,
  type AiRecommendation,
  type CelestialEvent,
  type EventCategory,
  type IssTelemetry,
  type UserPreferences,
} from '../types/skycast';
import { formatLocalDate, formatLocalDateTime, formatLocalTime } from '../lib/format';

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
  const [viewMode, setViewMode] = useState<'list' | 'month' | 'week'>('list');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedCategory, setSelectedCategory] = useState<EventCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (selectedCategory !== 'all' && ev.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        ev.name.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        EVENT_CATEGORY_META[ev.category].label.toLowerCase().includes(q) ||
        ev.source.toLowerCase().includes(q)
      );
    });
  }, [events, selectedCategory, searchQuery]);

  const leadEvent = useMemo(() => {
    const now = Date.now() - 6 * 3600 * 1000;
    const future = filteredEvents.filter((e) => new Date(e.dateIso).getTime() >= now);
    return future.find((e) => e.importance === 'major') ?? future[0] ?? filteredEvents[0] ?? null;
  }, [filteredEvents]);

  const eventsByDateKey = useMemo(() => {
    const map = new Map<string, CelestialEvent[]>();
    for (const ev of filteredEvents) {
      const d = new Date(ev.dateIso);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    return map;
  }, [filteredEvents]);

  const toDateKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(
      2,
      '0'
    )}`;

  const monthGrid = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ date: Date; inMonth: boolean }> = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      cells.push({ date: new Date(year, month, -i), inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ date: new Date(year, month, day), inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1].date;
      cells.push({
        date: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1),
        inMonth: false,
      });
    }
    return cells;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const start = new Date(cursorDate);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  const navigatePeriod = (dir: -1 | 1) => {
    setSelectedDayKey(null);
    setCursorDate((prev) => {
      const next = new Date(prev);
      if (viewMode === 'month') next.setMonth(next.getMonth() + dir);
      else next.setDate(next.getDate() + dir * 7);
      return next;
    });
  };

  const monthLabel = cursorDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const weekLabel = `${weekDays[0].toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })} – ${weekDays[6].toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}`;
  const todayKey = toDateKey(new Date());

  const listEvents =
    viewMode === 'list'
      ? filteredEvents.filter((e) => e.id !== leadEvent?.id)
      : selectedDayKey
        ? eventsByDateKey.get(selectedDayKey) ?? []
        : viewMode === 'week'
          ? weekDays.flatMap((d) => eventsByDateKey.get(toDateKey(d)) ?? [])
          : filteredEvents.filter((ev) => {
              const d = new Date(ev.dateIso);
              return (
                d.getFullYear() === cursorDate.getFullYear() &&
                d.getMonth() === cursorDate.getMonth()
              );
            });

  return (
    <div className="max-w-[1360px] mx-auto px-6 md:px-10 pt-12 md:pt-16 pb-24 space-y-16">
      {/* Publication Masthead */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-white/[0.08]">
        <div className="space-y-2.5">
          <p className="text-sm font-medium text-[#B8B3E6]">
            Upcoming sky events · {prefs.locationName}
          </p>
          <h1 className="font-serif text-5xl md:text-6xl text-white leading-none">
            Calendar
          </h1>
        </div>

        {/* Plain view switch */}
        <div className="flex items-center gap-6 text-[15px]">
          {(['list', 'month', 'week'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setViewMode(mode);
                setSelectedDayKey(null);
              }}
              className={`min-h-[44px] pb-1 capitalize transition-colors whitespace-nowrap ${
                viewMode === mode
                  ? 'text-white border-b-2 border-[#D4AF6A] font-medium'
                  : 'text-[#98A1B8] hover:text-white'
              }`}
            >
              {mode === 'list' ? 'List' : mode}
            </button>
          ))}
        </div>
      </header>

      {/* Featured Lead Event Banner (List Mode) */}
      {viewMode === 'list' && leadEvent && !searchQuery ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <button
            type="button"
            onClick={() => onOpenEvent(leadEvent)}
            className="lg:col-span-7 overflow-hidden bg-[#0A0E18] rounded-2xl group text-left"
          >
            <img
              src={leadEvent.imageUrl || EVENT_CATEGORY_META[leadEvent.category].imageUrl}
              alt={leadEvent.name}
              referrerPolicy="no-referrer"
              className="w-full aspect-[16/10] object-cover group-hover:scale-[1.02] transition-transform duration-700"
            />
          </button>
          <div className="lg:col-span-5 space-y-5">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#D4AF6A]">
              Highlight · {EVENT_CATEGORY_META[leadEvent.category].shortLabel}
            </p>
            <h2 className="font-serif text-4xl md:text-5xl text-white leading-[1.06]">
              {leadEvent.name}
            </h2>
            <p className="text-sm text-[#C4CBE0]">
              {formatLocalDateTime(leadEvent.dateIso, prefs.timezone)} · {leadEvent.visibilitySummary}
            </p>
            <p className="text-base text-[#B2B9CC] leading-relaxed">{leadEvent.description}</p>
            <div className="pt-2 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onOpenEvent(leadEvent)}
                className="inline-flex items-center gap-2 min-h-[46px] px-6 rounded-full bg-[#F2F4F8] hover:bg-white text-[#05070B] text-sm font-semibold transition-colors"
              >
                See details <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onToggleSave(leadEvent)}
                className={`inline-flex items-center gap-2 min-h-[46px] px-4 rounded-full border text-sm font-medium transition-colors ${
                  savedEventIds.has(leadEvent.id)
                    ? 'border-[#D4AF6A] text-[#D4AF6A]'
                    : 'border-white/[0.18] text-[#E6EAF4] hover:border-white/40'
                }`}
              >
                {savedEventIds.has(leadEvent.id) ? (
                  <>
                    <BookmarkCheck className="w-4 h-4" /> Saved
                  </>
                ) : (
                  <>
                    <Bookmark className="w-4 h-4" /> Save
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Search & Category Filter Rail */}
      <div className="space-y-5 pt-2">
        <div className="relative max-w-md bg-[#0A0F1A] border border-white/[0.16] focus-within:border-[#D4AF6A] rounded-full transition-colors">
          <Search className="w-4 h-4 text-[#98A1B8] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.8} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search eclipses, meteor showers, planets..."
            aria-label="Search upcoming events"
            className="w-full bg-transparent pl-11 pr-4 min-h-[46px] text-base text-white placeholder:text-[#778096] outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[40px] pb-1 transition-colors whitespace-nowrap ${
              selectedCategory === 'all'
                ? 'text-white border-b-2 border-[#B8B3E6] font-medium'
                : 'text-[#98A1B8] hover:text-white'
            }`}
          >
            All
          </button>
          {ALL_EVENT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`pb-1 transition-colors whitespace-nowrap ${
                selectedCategory === cat
                  ? 'text-white border-b border-[#B8B3E6]'
                  : 'text-[#7D869E] hover:text-[#C7CDE0]'
              }`}
            >
              {EVENT_CATEGORY_META[cat].shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Calendar Controls (Month / Week modes) */}
      {viewMode !== 'list' ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                aria-label="Previous period"
                onClick={() => navigatePeriod(-1)}
                className="p-1.5 text-[#98A1B8] hover:text-white transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h2 className="font-serif text-2xl md:text-3xl text-white min-w-[200px] text-center">
                {viewMode === 'month' ? monthLabel : weekLabel}
              </h2>
              <button
                type="button"
                aria-label="Next period"
                onClick={() => navigatePeriod(1)}
                className="p-1.5 text-[#98A1B8] hover:text-white transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setCursorDate(new Date());
                setSelectedDayKey(null);
              }}
              className="text-xs tracking-[0.08em] text-[#B8B3E6] hover:text-white"
            >
              Today
            </button>
          </div>

          {viewMode === 'month' ? (
            <div className="border-t border-l border-white/[0.08]">
              <div className="grid grid-cols-7 border-b border-white/[0.08]">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                  <div
                    key={day}
                    className="py-3 text-center text-[11px] tracking-[0.14em] text-[#7D869E] border-r border-white/[0.08]"
                  >
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {monthGrid.map(({ date, inMonth }) => {
                  const key = toDateKey(date);
                  const dayEvents = eventsByDateKey.get(key) ?? [];
                  const isToday = key === todayKey;
                  const isSelected = key === selectedDayKey;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedDayKey((prev) => (prev === key ? null : key))}
                      className={`min-h-[86px] md:min-h-[108px] p-2.5 text-left flex flex-col gap-1.5 border-r border-b border-white/[0.08] transition-colors ${
                        isSelected
                          ? 'bg-[#B8B3E6]/10'
                          : inMonth
                            ? 'hover:bg-white/[0.025]'
                            : 'opacity-40 hover:opacity-70'
                      }`}
                    >
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          isToday ? 'text-[#D4AF6A] font-medium' : 'text-[#A2A9BD]'
                        }`}
                      >
                        {date.getDate()}
                      </span>
                      <div className="space-y-1 w-full overflow-hidden">
                        {dayEvents.slice(0, 2).map((ev) => (
                          <p
                            key={ev.id}
                            className="text-[11px] leading-tight text-[#E2E6F0] truncate"
                            title={ev.name}
                          >
                            {ev.name}
                          </p>
                        ))}
                        {dayEvents.length > 2 ? (
                          <p className="text-[10px] font-mono text-[#7D869E]">
                            +{dayEvents.length - 2}
                          </p>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-7 border-t border-white/[0.08]">
              {weekDays.map((d) => {
                const key = toDateKey(d);
                const dayEvents = eventsByDateKey.get(key) ?? [];
                const isToday = key === todayKey;
                return (
                  <div
                    key={key}
                    className={`py-5 md:px-4 border-b md:border-b-0 md:border-r last:border-r-0 border-white/[0.08] min-h-[140px] space-y-4 ${
                      isToday ? 'bg-[#D4AF6A]/[0.04]' : ''
                    }`}
                  >
                    <div>
                      <p className="text-[11px] tracking-[0.14em] text-[#7D869E]">
                        {d.toLocaleDateString(undefined, { weekday: 'short' })}
                      </p>
                      <p
                        className={`font-serif text-2xl tabular-nums ${
                          isToday ? 'text-[#D4AF6A]' : 'text-white'
                        }`}
                      >
                        {d.getDate()}
                      </p>
                    </div>
                    {dayEvents.length === 0 ? (
                      <p className="text-xs text-[#5B6378]">—</p>
                    ) : (
                      <div className="space-y-3">
                        {dayEvents.map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => onOpenEvent(ev)}
                            className="block text-left w-full group"
                          >
                            <p className="text-xs text-[#E2E6F0] group-hover:text-[#D4AF6A] leading-snug">
                              {ev.name}
                            </p>
                            <p className="text-[11px] font-mono text-[#7D869E] tabular-nums mt-0.5">
                              {formatLocalTime(ev.dateIso, prefs.timezone)}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Editorial Listing Rows */}
      <section className="space-y-2">
        {selectedDayKey ? (
          <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
            <h3 className="font-serif text-2xl text-white">
              {formatLocalDate(`${selectedDayKey}T12:00:00Z`, prefs.timezone)}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedDayKey(null)}
              className="text-xs text-[#B8B3E6] hover:text-white"
            >
              Show whole month
            </button>
          </div>
        ) : null}

        {listEvents.length === 0 ? (
          <div className="py-16 text-center border-t border-white/[0.08]">
            <p className="font-serif text-2xl text-white">No events match that search</p>
            <p className="text-base text-[#B2B9CC] mt-2">
              Try another category or clear your search to see all {events.length} upcoming events.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
            {listEvents.map((ev) => {
              const saved = savedEventIds.has(ev.id);
              return (
                <article
                  key={ev.id}
                  className="py-6 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-6 items-center hover:bg-white/[0.02] transition-colors px-2 -mx-2 rounded-lg"
                >
                  <span className="md:col-span-2 text-xs font-medium uppercase tracking-[0.1em] text-[#B8B3E6]">
                    {EVENT_CATEGORY_META[ev.category].shortLabel}
                  </span>

                  <button
                    type="button"
                    onClick={() => onOpenEvent(ev)}
                    className="md:col-span-5 text-left group space-y-1 min-h-[44px] flex flex-col justify-center"
                  >
                    <h3 className="font-serif text-2xl text-white group-hover:text-[#D4AF6A] transition-colors">
                      {ev.name}
                    </h3>
                  </button>

                  <span className="md:col-span-2 text-sm text-[#C4CBE0]">
                    {formatLocalDate(ev.dateIso, prefs.timezone)}
                  </span>

                  <div className="md:col-span-3 flex items-center md:justify-end gap-4">
                    <span className="text-sm text-[#B2B9CC] truncate max-w-[180px]">
                      {ev.visibilitySummary}
                    </span>
                    <button
                      type="button"
                      aria-label={saved ? `Unsave ${ev.name}` : `Save ${ev.name}`}
                      onClick={() => onToggleSave(ev)}
                      className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full border shrink-0 transition-colors ${
                        saved
                          ? 'border-[#D4AF6A] text-[#D4AF6A]'
                          : 'border-white/[0.14] text-[#C4CBE0] hover:text-white hover:border-white/35'
                      }`}
                    >
                      {saved ? (
                        <BookmarkCheck className="w-4 h-4" strokeWidth={1.8} />
                      ) : (
                        <Bookmark className="w-4 h-4" strokeWidth={1.8} />
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Personalized Picks */}
      {geminiAvailable ? (
      <section className="pt-4 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-white/[0.08]">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#B8B3E6] mb-1">
              Picked for you
            </p>
            <h2 className="font-serif text-3xl text-white">Worth watching</h2>
          </div>
          <button
            type="button"
            onClick={onRefreshRecommendations}
            disabled={recsLoading}
            className="inline-flex items-center gap-2 min-h-[44px] px-3 text-sm text-[#C4CBE0] hover:text-white transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${recsLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {recsLoading ? (
          <div className="py-6 flex items-center gap-2.5 text-base text-[#B2B9CC]">
            <Loader2 className="w-4 h-4 animate-spin text-[#D4AF6A]" />
            Finding the best picks for you…
          </div>
        ) : recsError ? (
          <p className="text-sm text-[#F0CC83]">{recsError}</p>
        ) : recommendations.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {recommendations.map((rec) => {
              const ev = events.find((e) => e.id === rec.eventId);
              if (!ev) return null;
              return (
                <button
                  key={rec.eventId}
                  type="button"
                  onClick={() => onOpenEvent(ev)}
                  className="text-left space-y-2.5 group bg-[#0A0E18] border border-white/[0.1] hover:border-[#D4AF6A]/60 rounded-2xl p-6 transition-colors"
                >
                  <p className="text-xs font-medium text-[#D4AF6A]">
                    {EVENT_CATEGORY_META[ev.category].shortLabel} · {formatLocalDate(ev.dateIso, prefs.timezone)}
                  </p>
                  <h3 className="font-serif text-2xl text-white group-hover:text-[#D4AF6A] transition-colors">
                    {rec.headline}
                  </h3>
                  <p className="text-sm text-[#C4CBE0] leading-relaxed">{rec.rationale}</p>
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
      {(apiStatus.neoError || apiStatus.cometsError) ? (
        <div className="pt-8 border-t border-white/[0.06] text-xs text-[#98A1B8] space-y-1.5 max-w-3xl">
          <p className="font-medium text-[#C4CBE0]">Some live feeds are temporarily unavailable</p>
          {apiStatus.neoError ? <p>Asteroid list: {apiStatus.neoError}</p> : null}
          {apiStatus.cometsError ? <p>Comet list: {apiStatus.cometsError}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
