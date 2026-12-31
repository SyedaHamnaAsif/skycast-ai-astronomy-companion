import { useEffect, useMemo, useState } from 'react';
import * as Astronomy from 'astronomy-engine';
import { Check, Download, Loader2, Sparkles } from 'lucide-react';
import { CONSTELLATION_LINES } from '../data/starCatalog';
import { computeSkyMapObjects, getMoonPhaseName } from '../lib/astronomy';
import { downloadBirthdaySkyPoster } from '../lib/birthdayPoster';
import { describeWhereToLook } from '../lib/format';
import type { UserPreferences } from '../types/skycast';
import { LocationSearch } from './LocationSearch';
import { MoonPhaseGraphic } from './MoonPhaseGraphic';
import { StarfieldCanvas } from './StarfieldCanvas';

interface BirthdaySkyViewProps {
  prefs: UserPreferences;
  geminiAvailable: boolean;
}

/**
 * Converts a local calendar date (YYYY-MM-DD) and time (HH:mm) in a given IANA timezone
 * into the exact UTC Date instant (handles DST transitions accurately).
 */
function localDateTimeInZoneToUtc(dateStr: string, timeStr: string, timeZone: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d) return new Date();
  const safeH = Number.isFinite(hh) ? hh : 21;
  const safeMin = Number.isFinite(mm) ? mm : 0;

  const guessUtc = Date.UTC(y, m - 1, d, safeH, safeMin, 0);
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || 'UTC',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = dtf.formatToParts(new Date(guessUtc));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const asUtcFromLocal = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour'),
      get('minute'),
      get('second')
    );
    const offsetMs = asUtcFromLocal - guessUtc;
    return new Date(guessUtc - offsetMs);
  } catch {
    return new Date(guessUtc);
  }
}

export function BirthdaySkyView({ prefs, geminiAvailable }: BirthdaySkyViewProps) {
  const [dateStr, setDateStr] = useState('2000-07-15');
  const [timeStr, setTimeStr] = useState('22:00');
  const [city, setCity] = useState({
    label: prefs.locationName,
    latitude: prefs.latitude,
    longitude: prefs.longitude,
    timezone: prefs.timezone,
  });

  useEffect(() => {
    setCity({
      label: prefs.locationName,
      latitude: prefs.latitude,
      longitude: prefs.longitude,
      timezone: prefs.timezone,
    });
    setAiDescription(null);
    setAiError(null);
  }, [prefs.locationName, prefs.latitude, prefs.longitude, prefs.timezone]);

  const [aiDescription, setAiDescription] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSlow, setAiSlow] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [posterState, setPosterState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [posterError, setPosterError] = useState<string | null>(null);

  const momentUtc = useMemo(
    () => localDateTimeInZoneToUtc(dateStr, timeStr, city.timezone),
    [dateStr, timeStr, city.timezone]
  );

  const skyData = useMemo(() => {
    const objects = computeSkyMapObjects(city.latitude, city.longitude, momentUtc);
    const phaseAngle = Astronomy.MoonPhase(momentUtc);
    const illum = Astronomy.Illumination(Astronomy.Body.Moon, momentUtc);
    const phasePct = Math.round(illum.phase_fraction * 100);
    const phaseName = getMoonPhaseName(phaseAngle);
    const sunObj = objects.find((o) => o.id === 'sun');
    const isDaytime = Boolean(sunObj && sunObj.altitudeDeg > 0);
    const visiblePlanets = objects
      .filter((o) => o.type === 'planet' && o.altitudeDeg >= 2)
      .map((o) => ({
        name: o.name,
        whereToLook: describeWhereToLook(o.altitudeDeg, o.azimuthDeg),
      }));
    const brightestStars = objects
      .filter((o) => o.type === 'star' && o.altitudeDeg >= 10 && (o.magnitude ?? 99) <= 1.6)
      .sort((a, b) => (a.magnitude ?? 99) - (b.magnitude ?? 99))
      .slice(0, 6)
      .map((o) => ({
        name: o.name,
        constellation: o.constellation,
      }));

    return {
      objects,
      phaseAngle,
      phasePct,
      phaseName,
      isDaytime,
      visiblePlanets,
      brightestStars,
    };
  }, [city.latitude, city.longitude, momentUtc]);

  const localDateLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: city.timezone || 'UTC',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }).format(momentUtc);
    } catch {
      return dateStr;
    }
  }, [momentUtc, city.timezone, dateStr]);

  const localTimeLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: city.timezone || 'UTC',
        hour: 'numeric',
        minute: '2-digit',
      }).format(momentUtc);
    } catch {
      return timeStr;
    }
  }, [momentUtc, city.timezone, timeStr]);

  const handleResetStoryOnChange = () => {
    setAiDescription(null);
    setAiError(null);
  };

  const handleWriteStory = async () => {
    setAiLoading(true);
    setAiSlow(false);
    setAiError(null);
    const slowTimer = window.setTimeout(() => setAiSlow(true), 7000);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 32000);
    try {
      const res = await fetch('/api/ai/birthday-sky', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          city: city.label,
          localDateLabel: `${localDateLabel} at ${localTimeLabel}`,
          moonPhaseName: skyData.phaseName,
          moonIlluminationPct: skyData.phasePct,
          isDaytime: skyData.isDaytime,
          visiblePlanets: skyData.visiblePlanets,
          brightestStars: skyData.brightestStars,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.description) {
        throw new Error(data.error || 'Could not write a description right now.');
      }
      setAiDescription(data.description);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setAiError('Writing your sky note took too long. Please try again.');
      } else {
        setAiError(
          err instanceof Error ? err.message : 'Could not write a description right now.'
        );
      }
    } finally {
      window.clearTimeout(slowTimer);
      window.clearTimeout(timeoutId);
      setAiSlow(false);
      setAiLoading(false);
    }
  };

  const handleDownloadPoster = async () => {
    if (posterState === 'saving') return;
    setPosterState('saving');
    setPosterError(null);
    try {
      await downloadBirthdaySkyPoster({
        city: city.label,
        latitude: city.latitude,
        longitude: city.longitude,
        localDateLabel,
        localTimeLabel,
        moonPhaseName: skyData.phaseName,
        moonPhaseAngleDeg: skyData.phaseAngle,
        moonIlluminationPct: skyData.phasePct,
        objects: skyData.objects,
        aiDescription,
      });
      setPosterState('saved');
      window.setTimeout(() => setPosterState('idle'), 2600);
    } catch (err) {
      setPosterState('error');
      setPosterError(
        err instanceof Error ? err.message : 'Could not download the poster right now.'
      );
    }
  };

  // Dome projection constants
  const size = 640;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 266;
  const project = (altDeg: number, azDeg: number) => {
    const clamped = Math.max(-2, altDeg);
    const rr = ((90 - clamped) / 90) * radius;
    const theta = ((azDeg - 90) * Math.PI) / 180;
    return {
      x: cx - Math.cos(theta) * rr,
      y: cy + Math.sin(theta) * rr,
    };
  };
  const objectById = useMemo(
    () => new Map(skyData.objects.map((o) => [o.id, o])),
    [skyData.objects]
  );

  return (
    <div className="relative min-h-[calc(100svh-64px)] bg-[#05070B] overflow-hidden">
      <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-55" density={95} />

      <div className="relative z-10 max-w-[1280px] mx-auto px-5 md:px-10 pt-10 md:pt-14 pb-20 space-y-12">
        {/* Editorial Heading */}
        <header className="max-w-3xl space-y-3">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#D4AF6A]">
            Time-travel planetarium
          </p>
          <h1 className="font-serif text-[clamp(2.6rem,5.5vw,4.5rem)] text-white leading-[1.02]">
            Your Birthday Sky
          </h1>
          <p className="text-base md:text-lg text-[#C4CBE0] leading-relaxed">
            Enter any date, time, and city to recreate the real Moon phase, planets, and stars above that spot — calculated live from orbital mechanics.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-start">
          {/* Left: Clean Star Dome Visual */}
          <div className="lg:col-span-6 flex flex-col items-center space-y-6">
            <div className="w-full max-w-[520px] relative">
              <div
                aria-hidden="true"
                className="absolute inset-4 rounded-full bg-[radial-gradient(circle,rgba(212,175,106,0.12)_0%,transparent_70%)] pointer-events-none"
              />
              <svg
                viewBox={`0 0 ${size} ${size}`}
                className="relative w-full h-auto select-none"
                role="img"
                aria-label={`Calculated sky map for ${localDateLabel} at ${localTimeLabel} in ${city.label}`}
              >
                <defs>
                  <radialGradient id="bday-dome-bg" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#121B33" />
                    <stop offset="68%" stopColor="#070B15" />
                    <stop offset="100%" stopColor="#04060B" />
                  </radialGradient>
                  <clipPath id="bday-dome-clip">
                    <circle cx={cx} cy={cy} r={radius} />
                  </clipPath>
                </defs>

                <circle
                  cx={cx}
                  cy={cy}
                  r={radius + 10}
                  fill="none"
                  stroke="rgba(242,244,248,0.12)"
                  strokeWidth="1"
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="url(#bday-dome-bg)"
                  stroke="rgba(212,175,106,0.65)"
                  strokeWidth="1.6"
                />

                {[30, 60].map((alt) => (
                  <circle
                    key={alt}
                    cx={cx}
                    cy={cy}
                    r={((90 - alt) / 90) * radius}
                    fill="none"
                    stroke="rgba(242,244,248,0.08)"
                    strokeDasharray="3 6"
                  />
                ))}

                <g clipPath="url(#bday-dome-clip)">
                  {CONSTELLATION_LINES.map((group) =>
                    group.segments.map(([aId, bId]) => {
                      const a = objectById.get(aId);
                      const b = objectById.get(bId);
                      if (!a || !b || (a.altitudeDeg < -4 && b.altitudeDeg < -4)) return null;
                      const p1 = project(a.altitudeDeg, a.azimuthDeg);
                      const p2 = project(b.altitudeDeg, b.azimuthDeg);
                      return (
                        <line
                          key={`${group.name}-${aId}-${bId}`}
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          stroke="rgba(184,179,230,0.42)"
                          strokeWidth="1.15"
                        />
                      );
                    })
                  )}

                  {skyData.objects
                    .filter((o) => o.altitudeDeg >= 0)
                    .map((obj, idx) => {
                      const pt = project(obj.altitudeDeg, obj.azimuthDeg);
                      const isMajor =
                        obj.type === 'moon' || obj.type === 'sun' || obj.type === 'planet';
                      const mag = obj.magnitude ?? 2;
                      const dotR =
                        obj.type === 'sun'
                          ? 8.5
                          : obj.type === 'moon'
                            ? 8
                            : obj.type === 'planet'
                              ? 5.2
                              : Math.max(2, Math.min(4, 3.6 - mag * 0.5));
                      return (
                        <g key={obj.id}>
                          {isMajor ? (
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={dotR * 2.8}
                              fill={obj.color}
                              opacity="0.2"
                            />
                          ) : null}
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={dotR}
                            fill={obj.color}
                            className={obj.type === 'star' ? 'animate-skycast-soft-twinkle' : undefined}
                            style={
                              obj.type === 'star'
                                ? {
                                    animationDuration: `${(4 + (idx % 6) * 0.7).toFixed(1)}s`,
                                    animationDelay: `${((idx % 8) * -0.5).toFixed(1)}s`,
                                  }
                                : undefined
                            }
                          />
                          {isMajor || mag <= 1.2 ? (
                            <text
                              x={pt.x + dotR + 6}
                              y={pt.y + 4}
                              className={
                                isMajor
                                  ? 'fill-white text-[13px] font-sans font-semibold'
                                  : 'fill-[#C8D0E4] text-[11px] font-sans'
                              }
                              style={{ paintOrder: 'stroke', stroke: '#05070B', strokeWidth: 3 }}
                            >
                              {obj.name}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                </g>

                <text x={cx} y={cy - radius - 18} textAnchor="middle" className="fill-[#D4AF6A] text-[18px] font-sans font-bold">N</text>
                <text x={cx} y={cy + radius + 30} textAnchor="middle" className="fill-[#E6EAF4] text-[18px] font-sans font-bold">S</text>
                <text x={cx - radius - 24} y={cy + 6} textAnchor="middle" className="fill-[#E6EAF4] text-[18px] font-sans font-bold">E</text>
                <text x={cx + radius + 24} y={cy + 6} textAnchor="middle" className="fill-[#E6EAF4] text-[18px] font-sans font-bold">W</text>
              </svg>
            </div>

            <div className="flex items-center gap-5 pt-2">
              <MoonPhaseGraphic phaseAngleDeg={skyData.phaseAngle} size={92} />
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#B8B3E6]">
                  Moon phase
                </p>
                <p className="font-serif text-3xl text-white leading-tight">{skyData.phaseName}</p>
                <p className="text-sm text-[#C4CBE0]">{skyData.phasePct}% lit that moment</p>
              </div>
            </div>
          </div>

          {/* Right: Controls + Factual 3-line Gemini Note + Download Poster */}
          <div className="lg:col-span-6 space-y-9">
            {/* Inputs */}
            <div className="space-y-6 pb-8 border-b border-white/[0.1]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-2 block">
                  <span className="text-sm font-medium text-[#E6EAF4]">Date</span>
                  <input
                    type="date"
                    value={dateStr}
                    min="1900-01-01"
                    max="2100-12-31"
                    onChange={(e) => {
                      setDateStr(e.target.value);
                      handleResetStoryOnChange();
                    }}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0F1B] border border-white/[0.16] focus:border-[#D4AF6A] text-white text-base outline-none [color-scheme:dark]"
                  />
                </label>

                <label className="space-y-2 block">
                  <span className="text-sm font-medium text-[#E6EAF4]">Local time</span>
                  <input
                    type="time"
                    value={timeStr}
                    onChange={(e) => {
                      setTimeStr(e.target.value);
                      handleResetStoryOnChange();
                    }}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0F1B] border border-white/[0.16] focus:border-[#D4AF6A] text-white text-base outline-none [color-scheme:dark]"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-[#E6EAF4]">City</p>
                <LocationSearch
                  currentLocationName={city.label}
                  onSelect={(loc) => {
                    setCity(loc);
                    handleResetStoryOnChange();
                  }}
                />
              </div>
            </div>

            {/* Verified snapshot */}
            <div className="space-y-4">
              <div className="space-y-1">
                <p className="font-serif text-3xl text-white">
                  {localDateLabel} · {localTimeLabel}
                </p>
                <p className="text-sm text-[#B2B9CC]">{city.label}</p>
              </div>

              {skyData.isDaytime ? (
                <p className="text-sm text-[#F0CC83] leading-relaxed">
                  The Sun was above the horizon at this time, so stars were hidden by daylight. Try an evening hour (like 10:00 PM) to see the night sky clearly.
                </p>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 text-sm">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#98A1B8]">
                    Planets above horizon
                  </p>
                  {skyData.visiblePlanets.length === 0 ? (
                    <p className="text-[#C4CBE0]">None above the horizon at this moment.</p>
                  ) : (
                    <ul className="space-y-1 text-[#E6EAF4]">
                      {skyData.visiblePlanets.map((p) => (
                        <li key={p.name}>
                          <span className="font-medium text-white">{p.name}</span> — {p.whereToLook}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#98A1B8]">
                    Brightest stars up
                  </p>
                  {skyData.brightestStars.length === 0 ? (
                    <p className="text-[#C4CBE0]">No first-magnitude stars above 10°.</p>
                  ) : (
                    <p className="text-[#E6EAF4] leading-relaxed">
                      {skyData.brightestStars.map((s) => s.name).join(', ')}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* AI 3-line factual note */}
            {geminiAvailable ? (
              <div className="pt-6 border-t border-white/[0.1] space-y-4">
                {aiDescription ? (
                  <p className="font-serif text-2xl md:text-[26px] leading-[1.42] text-[#F4F1E8]">
                    {aiDescription}
                  </p>
                ) : (
                  <p className="text-sm text-[#B2B9CC]">
                    Ask AI for a 3-line factual description based only on the Moon, planets, and stars calculated above (no astrology or predictions).
                  </p>
                )}

                {aiLoading && aiSlow ? (
                  <p className="text-sm text-[#B8B3E6]">Still writing your sky note…</p>
                ) : null}

                {aiError ? (
                  <p className="text-sm text-[#F0CC83]">{aiError}</p>
                ) : null}
              </div>
            ) : null}

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              {geminiAvailable ? (
                <button
                  type="button"
                  onClick={() => void handleWriteStory()}
                  disabled={aiLoading}
                  className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-7 rounded-full bg-[#D4AF6A] hover:bg-[#E2BF7C] text-[#05070B] text-base font-semibold transition-colors disabled:opacity-60 w-full sm:w-auto"
                >
                  {aiLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {aiLoading
                      ? 'Writing note…'
                      : aiDescription
                        ? 'Rewrite 3-line note'
                        : 'Write 3-line sky note'}
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => void handleDownloadPoster()}
                disabled={posterState === 'saving'}
                className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-7 rounded-full border border-white/[0.24] hover:border-[#D4AF6A] bg-white/[0.04] hover:bg-white/[0.08] text-white text-base font-medium transition-colors disabled:opacity-60 w-full sm:w-auto"
              >
                {posterState === 'saving' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#D4AF6A]" />
                ) : posterState === 'saved' ? (
                  <Check className="w-4 h-4 text-[#A8E6BE]" />
                ) : (
                  <Download className="w-4 h-4 text-[#D4AF6A]" />
                )}
                <span>
                  {posterState === 'saving'
                    ? 'Creating poster…'
                    : posterState === 'saved'
                      ? 'Poster downloaded'
                      : 'Download poster'}
                </span>
              </button>
            </div>

            {posterError ? <p className="text-xs text-[#F0CC83]">{posterError}</p> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
