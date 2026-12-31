import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import {
  EVENT_CATEGORY_META,
  type AiEventExplanation,
  type CelestialEvent,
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
    const timeoutTimer = window.setTimeout(() => controller.abort(), 25000);
    try {
      const res = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          event,
          location: {
            name: prefs.locationName,
            latitude: prefs.latitude,
            longitude: prefs.longitude,
            timezone: prefs.timezone,
          },
          weather: weather?.available ? weather.current : { available: false },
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
  const isNearFuture =
    Math.abs(new Date(event.dateIso).getTime() - Date.now()) < 48 * 3600 * 1000;

  return (
    <article className="pb-24">
      {/* Full-bleed Photographic Masthead */}
      <header className="relative w-full min-h-[50vh] flex items-end overflow-hidden border-b border-white/[0.08]">
        <img
          src={event.imageUrl || fallbackImg}
          alt={event.name}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#05070B] via-[#05070B]/65 to-[#05070B]/40" />

        <div className="relative z-10 max-w-[1200px] w-full mx-auto px-5 md:px-10 pt-16 pb-12 space-y-5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-[#E2E6F0] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          <div className="space-y-3 max-w-3xl">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#D4AF6A]">
              {EVENT_CATEGORY_META[event.category].label}
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl text-white leading-[1.04]">
              {event.name}
            </h1>
            <p className="text-base text-[#E2E6F0]">
              {formatLocalDateTime(event.dateIso, prefs.timezone)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onToggleSave(event)}
              className={`inline-flex items-center gap-2 min-h-[46px] px-5 rounded-full border text-sm font-medium transition-colors ${
                isSaved
                  ? 'border-[#D4AF6A] bg-[#D4AF6A]/15 text-[#F0CC83]'
                  : 'border-white/[0.24] bg-[#05070B]/60 text-white hover:border-[#D4AF6A]'
              }`}
            >
              {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
              <span>{isSaved ? 'Saved' : 'Save event'}</span>
            </button>
            <button
              type="button"
              onClick={() => onMarkObserved(event)}
              className={`inline-flex items-center gap-2 min-h-[46px] px-5 rounded-full border text-sm font-medium transition-colors ${
                isObserved
                  ? 'border-[#B8B3E6] bg-[#B8B3E6]/15 text-white'
                  : 'border-white/[0.2] bg-[#05070B]/50 text-[#DDE2EF] hover:border-white/40'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isObserved ? 'I saw this' : 'Mark as seen'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-[1200px] mx-auto px-5 md:px-10 pt-12 md:pt-16 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        {/* Reading Column */}
        <div className="lg:col-span-8 space-y-12">
          <section className="space-y-5">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#B8B3E6]">
              What is happening
            </p>
            <p className="font-serif text-2xl md:text-[28px] leading-[1.42] text-white max-w-[60ch]">
              {event.description}
            </p>
            <p className="text-base text-[#C4CBE0] leading-[1.75] max-w-[65ch]">
              {event.cause}
            </p>
            {event.externalUrl ? (
              <a
                href={event.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-[#B8B3E6] hover:text-white pt-1"
              >
                Read official NASA record
                <ExternalLink className="w-4 h-4" />
              </a>
            ) : null}
          </section>

          {/* Beginner-friendly AI Explanation */}
          {geminiAvailable ? (
          <section className="pt-10 border-t border-white/[0.08] space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#B8B3E6] mb-1">
                  Simple guide
                </p>
                <h2 className="font-serif text-3xl text-white">Explain it simply</h2>
              </div>
              <button
                type="button"
                onClick={handleGenerateExplanation}
                disabled={aiLoading}
                className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-full border border-white/[0.22] hover:border-[#D4AF6A] text-sm font-medium text-white transition-colors disabled:opacity-50"
              >
                {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {aiExplanation ? 'Refresh guide' : 'Explain with AI'}
              </button>
            </div>

            {aiLoading && aiSlow ? (
              <p className="text-sm text-[#B8B3E6]">Still writing your simple guide — hang tight…</p>
            ) : null}

            {aiError ? (
              <p className="text-sm text-[#F0CC83]">{aiError}</p>
            ) : aiExplanation ? (
              <div className="space-y-5 text-base text-[#D6DCEA] leading-[1.75] max-w-[65ch]">
                <p className="font-serif text-xl text-white leading-relaxed">
                  {aiExplanation.summary}
                </p>
                <div>
                  <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-[#98A1B8] mb-1.5">
                    Why it happens
                  </h3>
                  <p>{aiExplanation.whyItHappens}</p>
                </div>
                <div>
                  <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-[#98A1B8] mb-1.5">
                    How to spot it
                  </h3>
                  <p>{aiExplanation.observationAdvice}</p>
                </div>
                {aiExplanation.preparationChecklist.length > 0 ? (
                  <div>
                    <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-[#98A1B8] mb-1.5">
                      Quick checklist
                    </h3>
                    <ul className="list-disc pl-5 space-y-1.5 text-[#C4CBE0]">
                      {aiExplanation.preparationChecklist.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-base text-[#B2B9CC] max-w-[56ch] leading-relaxed">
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
                Ask a follow-up question
              </button>
            </div>
          </section>
          ) : null}

          {/* Collapsible More details (technical numbers + altitude chart) */}
          <section className="pt-8 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setShowMoreDetails((prev) => !prev)}
              className="inline-flex items-center gap-2 min-h-[44px] text-base font-medium text-[#B8B3E6] hover:text-white"
            >
              <span>{showMoreDetails ? 'Hide more details' : 'More details'}</span>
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
                    <div key={fact.label} className="py-3 flex flex-wrap justify-between gap-3">
                      <dt className="text-[#98A1B8]">{fact.label}</dt>
                      <dd className="font-mono text-xs text-[#E6EAF4] tabular-nums">{fact.value}</dd>
                    </div>
                  ))}
                  <div className="py-3 flex flex-wrap justify-between gap-3">
                    <dt className="text-[#98A1B8]">Data source</dt>
                    <dd className="text-xs text-[#C7CDE0]">{event.source}</dd>
                  </div>
                </dl>
              </div>
            ) : null}
          </section>
        </div>

        {/* Simple Summary Sidebar */}
        <aside className="lg:col-span-4 space-y-8 lg:border-l lg:border-white/[0.08] lg:pl-10">
          <div className="space-y-4">
            <h2 className="text-xs font-medium uppercase tracking-[0.16em] text-[#98A1B8]">
              Quick facts
            </h2>
            <dl className="divide-y divide-white/[0.08] text-base">
              <div className="py-3">
                <dt className="text-xs text-[#98A1B8]">Can I see it?</dt>
                <dd className="text-[#F0CC83] mt-0.5">{event.visibilitySummary}</dd>
              </div>
              {event.bestWindow ? (
                <div className="py-3">
                  <dt className="text-xs text-[#98A1B8]">Best time</dt>
                  <dd className="text-white mt-0.5">{event.bestWindow}</dd>
                </div>
              ) : null}
              {event.direction ? (
                <div className="py-3">
                  <dt className="text-xs text-[#98A1B8]">Where to look</dt>
                  <dd className="text-white mt-0.5">{event.direction}</dd>
                </div>
              ) : null}
            </dl>
          </div>

          <div className="space-y-2 pt-4 border-t border-white/[0.08]">
            <h2 className="text-xs font-medium uppercase tracking-[0.16em] text-[#98A1B8]">
              Do I need a telescope?
            </h2>
            <p className="text-base text-white leading-relaxed">{event.equipment}</p>
            <p className="text-sm text-[#B2B9CC] leading-relaxed">{event.guidance}</p>
          </div>

          <div className="space-y-2 pt-4 border-t border-white/[0.08]">
            <h2 className="text-xs font-medium uppercase tracking-[0.16em] text-[#98A1B8]">
              Weather
            </h2>
            {isNearFuture && weather?.available && weather.current ? (
              <p className="text-base text-white">
                {weather.current.cloudCover}% clouds · {Math.round(weather.current.temperatureC)}°C
                <span className="block text-sm text-[#B2B9CC] mt-1">
                  {describeWeatherCode(weather.current.weatherCode)}
                </span>
              </p>
            ) : (
              <p className="text-sm text-[#B2B9CC] leading-relaxed">
                {isNearFuture
                  ? 'Live weather isn’t available right now.'
                  : 'Cloud forecasts show up when this event is within 2 days.'}
              </p>
            )}
          </div>

          <div className="space-y-3 pt-4 border-t border-white/[0.08]">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em] text-[#98A1B8]">
              <Bell className="w-4 h-4 text-[#D4AF6A]" />
              Reminder
            </div>
            <select
              aria-label="Set a reminder"
              value={savedRecord?.reminderMinutesBefore ?? -1}
              onChange={(e) => handleReminderChange(Number(e.target.value))}
              className="w-full bg-[#0A0F1A] border border-white/[0.18] rounded-lg px-3 min-h-[46px] text-base text-white outline-none focus:border-[#D4AF6A]"
            >
              <option value={-1}>No reminder</option>
              <option value={30}>30 minutes before</option>
              <option value={60}>1 hour before</option>
              <option value={180}>3 hours before</option>
              <option value={1440}>1 day before</option>
            </select>
            <p className="text-[11px] text-[#6D758B] leading-relaxed">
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
