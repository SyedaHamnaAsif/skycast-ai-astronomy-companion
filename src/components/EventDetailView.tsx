import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  BookmarkCheck,
  Calendar,
  CheckCircle2,
  Clock,
  Cloud,
  Compass,
  ExternalLink,
  Eye,
  Loader2,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import {
  EVENT_CATEGORY_META,
  type AiEventExplanation,
  type CelestialEvent,
  type EventCategory,
  type SavedEventRecord,
  type UserPreferences,
  type WeatherData,
} from '../types/skycast';
import { computeAltitudeCurve } from '../lib/astronomy';
import { describeWeatherCode, formatLocalDateTime } from '../lib/format';
import {
  formatReminderLead,
  getNotificationSupport,
  requestBrowserNotificationPermission,
} from '../lib/notifications';

interface EventDetailViewProps {
  event: CelestialEvent;
  prefs: UserPreferences;
  weather: WeatherData | null;
  savedRecord: SavedEventRecord | undefined;
  geminiAvailable?: boolean;
  onBack: () => void;
  onToggleSave: (event: CelestialEvent) => void;
  onUpdateReminder: (event: CelestialEvent, leadMinutes: number) => void;
  onMarkObserved: (event: CelestialEvent) => void;
  onAskAssistant: (prompt: string) => void;
}

const CATEGORY_ACCENT: Record<EventCategory, { dot: string; text: string }> = {
  'solar-eclipse': { dot: '#F0B65A', text: '#F7CE84' },
  'lunar-eclipse': { dot: '#E07A68', text: '#F2A396' },
  'meteor-shower': { dot: '#B8B3E6', text: '#D0CCF5' },
  conjunction: { dot: '#73C2FB', text: '#9FD5FC' },
  opposition: { dot: '#59B4E8', text: '#90CCF2' },
  comet: { dot: '#6DD3B5', text: '#98E3CC' },
  asteroid: { dot: '#9FAAB9', text: '#C5CED9' },
  occultation: { dot: '#D9C89E', text: '#EDE0BF' },
  'iss-pass': { dot: '#F59E7A', text: '#F9BCA4' },
};

function getVisibilityInfo(status: CelestialEvent['visibilityStatus']) {
  if (status === 'visible') return { label: 'Visible from your city', color: '#6DD3B5' };
  if (status === 'possible') return { label: 'May be visible from your city', color: '#D4AF6A' };
  if (status === 'not-visible') return { label: 'Not visible from your city', color: '#7D879E' };
  return { label: 'Telescope / tracking event', color: '#8E98AF' };
}

function formatShortCountdown(targetIso: string, nowMs: number): string | null {
  const diff = new Date(targetIso).getTime() - nowMs;
  if (diff <= 0) return null;
  const totalHours = Math.floor(diff / 3600000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const mins = Math.floor((diff % 3600000) / 60000);
  if (days > 0) return `In ${days}d ${hours}h`;
  if (hours > 0) return `In ${hours}h ${mins}m`;
  return `In ${Math.max(1, mins)}m`;
}

export function EventDetailView({
  event,
  prefs,
  weather,
  savedRecord,
  geminiAvailable = true,
  onBack,
  onToggleSave,
  onUpdateReminder,
  onMarkObserved,
  onAskAssistant,
}: EventDetailViewProps) {
  const [aiExplanation, setAiExplanation] = useState<AiEventExplanation | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSlow, setAiSlow] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState(getNotificationSupport());
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const altitudeCurve = useMemo(
    () => computeAltitudeCurve(event, prefs.latitude, prefs.longitude),
    [event, prefs.latitude, prefs.longitude]
  );

  const handleGenerateExplanation = async () => {
    setAiLoading(true);
    setAiSlow(false);
    setAiError(null);
    const controller = new AbortController();
    const slowTimer = window.setTimeout(() => setAiSlow(true), 7000);
    const timeoutTimer = window.setTimeout(() => controller.abort(), 30000);
    try {
      const res = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          event: {
            name: event.name,
            category: event.category,
            dateIso: event.dateIso,
            visibilityStatus: event.visibilityStatus,
            visibilitySummary: event.visibilitySummary,
            bestWindow: event.bestWindow,
            direction: event.direction,
            equipment: event.equipment,
            description: event.description.slice(0, 260),
          },
          location: { name: prefs.locationName },
          weather:
            weather?.available && weather.current
              ? {
                  available: true,
                  cloudCover: weather.current.cloudCover,
                  temperatureC: weather.current.temperatureC,
                }
              : { available: false },
          explanationLevel: prefs.explanationLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load a simpler explanation right now.');
      }
      setAiExplanation(data.explanation);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setAiError('That took too long to answer. Please try again in a moment.');
      } else {
        setAiError(err instanceof Error ? err.message : 'Unable to reach Ask AI right now.');
      }
    } finally {
      window.clearTimeout(slowTimer);
      window.clearTimeout(timeoutTimer);
      setAiSlow(false);
      setAiLoading(false);
    }
  };

  const handleReminderChange = async (minutes: number) => {
    if (minutes >= 0 && notifPerm === 'default') {
      const perm = await requestBrowserNotificationPermission();
      setNotifPerm(perm);
    }
    onUpdateReminder(event, minutes);
  };

  const isSaved = Boolean(savedRecord);
  const isObserved = savedRecord?.status === 'observed';
  const fallbackImg = EVENT_CATEGORY_META[event.category].imageUrl;
  const cat = CATEGORY_ACCENT[event.category];
  const vis = getVisibilityInfo(event.visibilityStatus);
  const countdownText = formatShortCountdown(event.dateIso, nowMs);
  const isNearFuture =
    Math.abs(new Date(event.dateIso).getTime() - nowMs) < 48 * 3600 * 1000;

  return (
    <article className="pb-28">
      {/* Cinematic Photographic Hero */}
      <header className="relative w-full min-h-[54vh] md:min-h-[58vh] flex items-end overflow-hidden border-b border-white/[0.08]">
        <img
          src={event.imageUrl || fallbackImg}
          alt={event.name}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#05070B] via-[#05070B]/70 to-[#05070B]/35" />

        <div className="relative z-10 max-w-[1200px] w-full mx-auto px-5 md:px-10 pt-10 pb-12 space-y-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-full bg-[#05070B]/65 border border-white/[0.16] text-sm font-medium text-[#E8ECF5] hover:border-[#D4AF6A] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Calendar</span>
          </button>

          <div className="space-y-3.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium uppercase tracking-[0.16em]">
              <span className="inline-flex items-center gap-1.5" style={{ color: cat.text }}>
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cat.dot }} />
                {EVENT_CATEGORY_META[event.category].label}
              </span>
              {countdownText ? (
                <span className="text-[#D4AF6A]">{countdownText}</span>
              ) : null}
            </div>

            <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl text-white leading-[1.03]">
              {event.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm sm:text-base text-[#E2E6F0]">
              <span className="inline-flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#D4AF6A]" />
                {formatLocalDateTime(event.dateIso, prefs.timezone)}
              </span>
              <span className="inline-flex items-center gap-2 font-medium" style={{ color: vis.color }}>
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: vis.color }} />
                {vis.label}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onToggleSave(event)}
              className={`inline-flex items-center gap-2 min-h-[48px] px-6 rounded-full text-sm font-semibold transition-colors ${
                isSaved
                  ? 'bg-[#D4AF6A] text-[#05070B]'
                  : 'bg-[#F2F4F8] hover:bg-white text-[#05070B]'
              }`}
            >
              {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
              <span>{isSaved ? 'Saved' : 'Save event'}</span>
            </button>
            <button
              type="button"
              onClick={() => onMarkObserved(event)}
              className={`inline-flex items-center gap-2 min-h-[48px] px-5 rounded-full border text-sm font-medium transition-colors ${
                isObserved
                  ? 'border-[#B8B3E6] bg-[#B8B3E6]/18 text-white'
                  : 'border-white/[0.24] bg-[#05070B]/55 text-[#E8ECF5] hover:border-[#D4AF6A]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isObserved ? 'Marked as seen' : 'Mark as seen'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Editorial Grid */}
      <div className="max-w-[1200px] mx-auto px-5 md:px-10 pt-12 md:pt-16 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        <div className="lg:col-span-8 space-y-12">
          {/* Overview */}
          <section className="space-y-5">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#D4AF6A]">
              What is happening
            </p>
            <p className="font-serif text-2xl md:text-[29px] leading-[1.38] text-white max-w-[60ch]">
              {event.description}
            </p>
            <p className="text-base text-[#C4CBE0] leading-[1.78] max-w-[65ch]">
              {event.cause}
            </p>
            {event.externalUrl ? (
              <a
                href={event.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#D4AF6A] hover:text-white pt-1 transition-colors"
              >
                <span>Read official NASA record</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            ) : null}
          </section>

          {/* Beginner-friendly AI Guide */}
          {geminiAvailable ? (
            <section className="pt-10 border-t border-white/[0.1] space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#B8B3E6] mb-1">
                    Simple guide
                  </p>
                  <h2 className="font-serif text-3xl md:text-4xl text-white">Explain it simply</h2>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateExplanation}
                  disabled={aiLoading}
                  className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-full border border-[#D4AF6A]/60 hover:bg-[#D4AF6A]/15 text-sm font-medium text-white transition-colors disabled:opacity-50"
                >
                  {aiLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#D4AF6A]" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-[#D4AF6A]" />
                  )}
                  <span>{aiExplanation ? 'Refresh guide' : 'Explain with AI'}</span>
                </button>
              </div>

              {aiLoading && aiSlow ? (
                <p className="text-sm text-[#B8B3E6]">Still writing your simple guide — hang tight…</p>
              ) : null}

              {aiError ? (
                <p className="text-sm text-[#F0CC83]">{aiError}</p>
              ) : aiExplanation ? (
                <div className="space-y-6 text-base text-[#D6DCEA] leading-[1.78] max-w-[65ch]">
                  <p className="font-serif text-xl text-white leading-relaxed">
                    {aiExplanation.summary}
                  </p>
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-medium uppercase tracking-[0.16em] text-[#D4AF6A]">
                      Why it happens
                    </h3>
                    <p>{aiExplanation.whyItHappens}</p>
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-medium uppercase tracking-[0.16em] text-[#D4AF6A]">
                      How to spot it
                    </h3>
                    <p>{aiExplanation.observationAdvice}</p>
                  </div>
                  {aiExplanation.preparationChecklist.length > 0 ? (
                    <div className="space-y-2">
                      <h3 className="text-xs font-medium uppercase tracking-[0.16em] text-[#D4AF6A]">
                        Quick checklist
                      </h3>
                      <ul className="space-y-2 text-[#D6DCEA]">
                        {aiExplanation.preparationChecklist.map((item, i) => (
                          <li key={i} className="flex items-start gap-2.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF6A] mt-2.5 shrink-0" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-base text-[#A9B2C7] max-w-[56ch] leading-relaxed">
                  Tap “Explain with AI” for a short, plain-language guide to watching this event from {prefs.locationName}.
                </p>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() =>
                    onAskAssistant(
                      `In simple words, what is ${event.name} and when should I look outside from ${prefs.locationName}?`
                    )
                  }
                  className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-[#D4AF6A] hover:text-white transition-colors"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Ask a follow-up question</span>
                </button>
              </div>
            </section>
          ) : null}

          {/* Collapsible More details */}
          <section className="pt-8 border-t border-white/[0.1]">
            <button
              type="button"
              onClick={() => setShowMoreDetails((prev) => !prev)}
              className="inline-flex items-center gap-2 min-h-[44px] text-base font-medium text-[#B8B3E6] hover:text-white transition-colors"
            >
              <span>{showMoreDetails ? 'Hide technical details' : 'More details & sky height'}</span>
            </button>

            {showMoreDetails ? (
              <div className="mt-6 space-y-8">
                {altitudeCurve.length > 0 ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-serif text-2xl text-white">Height across the night</h3>
                      <span className="font-mono text-xs text-[#98A1B8]">
                        ±12h around peak · {prefs.locationName}
                      </span>
                    </div>
                    <AltitudeChart points={altitudeCurve} />
                  </div>
                ) : null}

                <dl className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08] text-sm">
                  {event.calculatedFacts.map((fact) => (
                    <div key={fact.label} className="py-3.5 flex flex-wrap justify-between gap-3">
                      <dt className="text-[#98A1B8]">{fact.label}</dt>
                      <dd className="font-mono text-xs text-[#E6EAF4] tabular-nums">{fact.value}</dd>
                    </div>
                  ))}
                  <div className="py-3.5 flex flex-wrap justify-between gap-3">
                    <dt className="text-[#98A1B8]">Data source</dt>
                    <dd className="text-xs text-[#C7CDE0]">{event.source}</dd>
                  </div>
                </dl>
              </div>
            ) : null}
          </section>
        </div>

        {/* Clean Sidebar */}
        <aside className="lg:col-span-4 space-y-8 lg:border-l lg:border-white/[0.1] lg:pl-10">
          <div className="space-y-4">
            <h2 className="text-xs font-medium uppercase tracking-[0.18em] text-[#D4AF6A]">
              Quick facts
            </h2>
            <dl className="divide-y divide-white/[0.08] text-base">
              <div className="py-3.5 space-y-1">
                <dt className="text-xs text-[#98A1B8] flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" /> Can I see it?
                </dt>
                <dd className="text-[#F5DC9F] font-medium">{event.visibilitySummary}</dd>
              </div>
              {event.bestWindow ? (
                <div className="py-3.5 space-y-1">
                  <dt className="text-xs text-[#98A1B8] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Best time
                  </dt>
                  <dd className="text-white">{event.bestWindow}</dd>
                </div>
              ) : null}
              {event.direction ? (
                <div className="py-3.5 space-y-1">
                  <dt className="text-xs text-[#98A1B8] flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5" /> Where to look
                  </dt>
                  <dd className="text-white">{event.direction}</dd>
                </div>
              ) : null}
            </dl>
          </div>

          <div className="space-y-2.5 pt-5 border-t border-white/[0.08]">
            <h2 className="text-xs font-medium uppercase tracking-[0.18em] text-[#98A1B8]">
              Do I need a telescope?
            </h2>
            <p className="text-base text-white leading-relaxed">{event.equipment}</p>
            <p className="text-sm text-[#A9B2C7] leading-relaxed">{event.guidance}</p>
          </div>

          <div className="space-y-2.5 pt-5 border-t border-white/[0.08]">
            <h2 className="text-xs font-medium uppercase tracking-[0.18em] text-[#98A1B8] flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5" /> Weather
            </h2>
            {isNearFuture && weather?.available && weather.current ? (
              <p className="text-base text-white">
                {weather.current.cloudCover}% clouds · {Math.round(weather.current.temperatureC)}°C
                <span className="block text-sm text-[#A9B2C7] mt-1">
                  {describeWeatherCode(weather.current.weatherCode)}
                </span>
              </p>
            ) : (
              <p className="text-sm text-[#A9B2C7] leading-relaxed">
                {isNearFuture
                  ? 'Live weather isn’t available right now.'
                  : 'Cloud forecasts show up when this event is within 2 days.'}
              </p>
            )}
          </div>

          <div className="space-y-3 pt-5 border-t border-white/[0.08]">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-[#D4AF6A]">
              <Bell className="w-4 h-4" />
              <span>Reminder</span>
            </div>
            <select
              aria-label="Set a reminder"
              value={savedRecord?.reminderMinutesBefore ?? -1}
              onChange={(e) => handleReminderChange(Number(e.target.value))}
              className="w-full bg-[#0A0F1A] border border-white/[0.18] rounded-xl px-3.5 min-h-[46px] text-base text-white outline-none focus:border-[#D4AF6A]"
            >
              <option value={-1}>No reminder</option>
              <option value={30}>30 minutes before</option>
              <option value={60}>1 hour before</option>
              <option value={180}>3 hours before</option>
              <option value={1440}>1 day before</option>
            </select>
            <p className="text-[11px] text-[#7D879E] leading-relaxed">
              {formatReminderLead(savedRecord?.reminderMinutesBefore ?? -1)} · Permission: {notifPerm}
            </p>
          </div>
        </aside>
      </div>
    </article>
  );
}

function AltitudeChart({
  points,
}: {
  points: Array<{ label: string; hourOffset: number; altitudeDeg: number }>;
}) {
  const w = 680;
  const h = 210;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 32;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const yForAlt = (alt: number) => {
    const clamped = Math.max(-90, Math.min(90, alt));
    return padT + ((90 - clamped) / 180) * innerH;
  };
  const xForIdx = (i: number) => padL + (i / Math.max(1, points.length - 1)) * innerW;

  const horizonY = yForAlt(0);
  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xForIdx(i).toFixed(1)} ${yForAlt(p.altitudeDeg).toFixed(1)}`)
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" role="img" aria-label="Object altitude vs time">
      {[-60, 0, 45, 90].map((alt) => (
        <g key={alt}>
          <line
            x1={padL}
            x2={w - padR}
            y1={yForAlt(alt)}
            y2={yForAlt(alt)}
            stroke={alt === 0 ? 'rgba(212,175,106,0.55)' : 'rgba(242,244,248,0.08)'}
            strokeWidth={alt === 0 ? 1 : 0.8}
            strokeDasharray={alt === 0 ? '3 5' : undefined}
          />
          <text
            x={padL - 8}
            y={yForAlt(alt) + 3.5}
            textAnchor="end"
            className="fill-[#6D758B] text-[10px] font-mono"
          >
            {alt}°
          </text>
        </g>
      ))}
      <text
        x={w - padR}
        y={horizonY - 6}
        textAnchor="end"
        className="fill-[#D4AF6A] text-[10px] font-mono opacity-80"
      >
        Horizon
      </text>
      <path d={pathD} fill="none" stroke="#B8B3E6" strokeWidth="1.6" />
      {points.map((p, i) => (
        <g key={p.label}>
          <circle
            cx={xForIdx(i)}
            cy={yForAlt(p.altitudeDeg)}
            r={p.hourOffset === 0 ? 4 : 2.2}
            fill={p.altitudeDeg > 0 ? '#D4AF6A' : '#4E566B'}
          />
          {i % 2 === 0 || p.hourOffset === 0 ? (
            <text
              x={xForIdx(i)}
              y={h - 8}
              textAnchor="middle"
              className="fill-[#7D869E] text-[10px] font-mono"
            >
              {p.label}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}
