import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Binoculars,
  Check,
  ChevronDown,
  Clock,
  Compass,
  Download,
  Eye,
  Loader2,
  MapPin,
  Orbit,
  ShieldAlert,
  Sparkles,
  Telescope,
  Trophy,
} from 'lucide-react';
import {
  EVENT_CATEGORY_META,
  type AiRecommendation,
  type CelestialEvent,
  type EquipmentChoice,
  type ExplanationLevel,
  type NavPage,
  type NightPlan,
  type SkyTonightData,
  type UserPreferences,
  type WeatherData,
} from '../types/skycast';
import { computeSkyMapObjects } from '../lib/astronomy';
import {
  computeTonightVerdict,
  describeEquipmentNeeded,
  describeWhereToLook,
  formatLocalDate,
  formatLocalTime,
  getObjectImageUrl,
} from '../lib/format';
import { downloadNightPlanShareCard } from '../lib/shareCard';
import { MoonPhaseGraphic } from './MoonPhaseGraphic';
import { LocationSearch } from './LocationSearch';
import { StarfieldCanvas } from './StarfieldCanvas';

interface DashboardViewProps {
  prefs: UserPreferences;
  skyTonight: SkyTonightData;
  weather: WeatherData | null;
  weatherLoading: boolean;
  geminiAvailable: boolean;
  events: CelestialEvent[];
  savedEventIds: Set<string>;
  recommendations: AiRecommendation[];
  recsLoading: boolean;
  recsError: string | null;
  onRefreshRecommendations: () => void;
  onToggleSave: (event: CelestialEvent) => void;
  onOpenEvent: (event: CelestialEvent) => void;
  onOpenSkyMap: (focusObjectId?: string) => void;
  onChangeLocation: (loc: {
    label: string;
    latitude: number;
    longitude: number;
    timezone: string;
  }) => void;
  onNavigate: (page: NavPage) => void;
}

interface TonightSight {
  id: string;
  name: string;
  subtitle: string;
  isMoon: boolean;
  imageUrl?: string;
  bestTime: string;
  whereToLook: string;
  equipment: string;
  isUpNow: boolean;
}

export function DashboardView({
  prefs,
  skyTonight,
  weather,
  weatherLoading,
  geminiAvailable,
  events,
  onOpenEvent,
  onOpenSkyMap,
  onChangeLocation,
  onNavigate,
}: DashboardViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showLocationPicker, setShowLocationPicker] = useState(false);

  // "Plan my night" state
  const [planLevel, setPlanLevel] = useState<ExplanationLevel>(prefs.explanationLevel);
  const [equipment, setEquipment] = useState<EquipmentChoice>('eyes');
  const [nightPlan, setNightPlan] = useState<NightPlan | null>(null);
  const [planSource, setPlanSource] = useState<'ai' | 'fallback'>('ai');
  const [planLoading, setPlanLoading] = useState(false);
  const [planSlow, setPlanSlow] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planRenderKey, setPlanRenderKey] = useState(0);
  const [shareState, setShareState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [shareError, setShareError] = useState<string | null>(null);
  const [heroBgOffset, setHeroBgOffset] = useState({ x: 0, y: 0, scrollY: 0 });
  const planSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setPlanLevel(prefs.explanationLevel);
  }, [prefs.explanationLevel]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  // Subtle hero backdrop parallax (strictly off under prefers-reduced-motion)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) return;

    let rafId = 0;
    let nextX = 0;
    let nextY = 0;
    let nextScroll = window.scrollY || 0;

    const flush = () => {
      rafId = 0;
      setHeroBgOffset({ x: nextX, y: nextY, scrollY: Math.min(nextScroll, 600) });
    };

    const onMove = (e: PointerEvent) => {
      if (mq.matches) return;
      nextX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * -18;
      nextY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * -12;
      if (!rafId) rafId = window.requestAnimationFrame(flush);
    };

    const onScroll = () => {
      if (mq.matches) return;
      nextScroll = window.scrollY || 0;
      if (!rafId) rafId = window.requestAnimationFrame(flush);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const verdict = useMemo(
    () =>
      computeTonightVerdict(
        weather,
        weatherLoading,
        skyTonight.moonIlluminationPct,
        skyTonight.moonPhaseName
      ),
    [weather, weatherLoading, skyTonight.moonIlluminationPct, skyTonight.moonPhaseName]
  );

  // Build up to 3 real visible sights tonight from calculated sky positions
  const tonightSights = useMemo<TonightSight[]>(() => {
    const list: TonightSight[] = [];

    if (skyTonight.moonIlluminationPct >= 4) {
      const moonRiseText = skyTonight.moonriseIso
        ? formatLocalTime(skyTonight.moonriseIso, prefs.timezone)
        : null;
      const moonSetText = skyTonight.moonsetIso
        ? formatLocalTime(skyTonight.moonsetIso, prefs.timezone)
        : null;
      const moonBestTime =
        moonRiseText && moonSetText
          ? `Rises ${moonRiseText}, sets ${moonSetText}`
          : moonRiseText
            ? `Rises around ${moonRiseText}`
            : moonSetText
              ? `Visible until ${moonSetText}`
              : 'Check after sunset';

      list.push({
        id: 'moon',
        name: 'The Moon',
        subtitle: `${skyTonight.moonPhaseName} · ${skyTonight.moonIlluminationPct}% lit`,
        isMoon: true,
        bestTime: moonBestTime,
        whereToLook: skyTonight.moonriseIso
          ? 'Easy to spot — look toward the brightest glow in the sky'
          : 'Check the Sky Map for its exact spot',
        equipment: 'No telescope needed — look with your eyes',
        isUpNow: true,
      });
    }

    const planetsUp = [...skyTonight.visiblePlanets]
      .filter((p) => p.isUpNow)
      .sort((a, b) => a.magnitude - b.magnitude);

    const planetsUpcoming = [...skyTonight.visiblePlanets]
      .filter((p) => !p.isUpNow)
      .sort((a, b) => a.magnitude - b.magnitude);

    for (const p of [...planetsUp, ...planetsUpcoming]) {
      if (list.length >= 3) break;
      const riseStr = p.riseIso ? formatLocalTime(p.riseIso, prefs.timezone) : null;
      const setStr = p.setIso ? formatLocalTime(p.setIso, prefs.timezone) : null;
      const bestTime = p.isUpNow
        ? setStr
          ? `Visible now until about ${setStr}`
          : 'Visible right now'
        : riseStr
          ? `Best after it rises at ${riseStr}`
          : 'Check the Sky Map time slider';

      list.push({
        id: p.name.toLowerCase(),
        name: p.name,
        subtitle: p.isUpNow ? 'Up in the sky right now' : 'Coming up later tonight',
        isMoon: false,
        imageUrl: getObjectImageUrl(p.name, 'planet'),
        bestTime,
        whereToLook: describeWhereToLook(p.altitudeDeg, p.azimuthDeg),
        equipment: describeEquipmentNeeded(p.name, p.magnitude),
        isUpNow: p.isUpNow,
      });
    }

    return list.slice(0, 3);
  }, [skyTonight, prefs.timezone]);

  const skyObjectsNow = useMemo(
    () => computeSkyMapObjects(prefs.latitude, prefs.longitude, new Date(nowMs)),
    [prefs.latitude, prefs.longitude, nowMs]
  );

  const handlePlanNight = async () => {
    setPlanLoading(true);
    setPlanSlow(false);
    setPlanError(null);

    const slowTimer = window.setTimeout(() => setPlanSlow(true), 6000);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 16500);

    const visibleObjects = [
      ...(skyTonight.moonriseIso ||
      skyObjectsNow.some((o) => o.id === 'moon' && o.altitudeDeg >= 0)
        ? [
            {
              name: 'Moon',
              type: 'moon',
              whereToLook: (() => {
                const m = skyObjectsNow.find((o) => o.id === 'moon');
                return m && m.altitudeDeg >= 0
                  ? describeWhereToLook(m.altitudeDeg, m.azimuthDeg)
                  : skyTonight.moonriseIso
                    ? `Rises around ${formatLocalTime(skyTonight.moonriseIso, prefs.timezone)}`
                    : 'Check Sky Map';
              })(),
              bestTime: skyTonight.moonsetIso
                ? `Until ${formatLocalTime(skyTonight.moonsetIso, prefs.timezone)}`
                : 'Tonight',
            },
          ]
        : []),
      ...skyTonight.visiblePlanets
        .filter((p) => p.isUpNow || p.riseIso)
        .slice(0, 3)
        .map((p) => ({
          name: p.name,
          type: 'planet',
          whereToLook: p.isUpNow
            ? describeWhereToLook(p.altitudeDeg, p.azimuthDeg)
            : p.riseIso
              ? `Rises around ${formatLocalTime(p.riseIso, prefs.timezone)}`
              : 'Low on horizon',
          bestTime: p.setIso
            ? `Until ${formatLocalTime(p.setIso, prefs.timezone)}`
            : 'After dark',
        })),
      ...skyObjectsNow
        .filter((o) => o.type === 'star' && o.altitudeDeg >= 12 && (o.magnitude ?? 99) <= 1.8)
        .sort((a, b) => (a.magnitude ?? 99) - (b.magnitude ?? 99))
        .slice(0, 2)
        .map((s) => ({
          name: s.name,
          type: 'star',
          whereToLook: describeWhereToLook(s.altitudeDeg, s.azimuthDeg),
          bestTime: 'After dark',
        })),
    ].slice(0, 6);

    const sunsetLocal = skyTonight.sunsetIso
      ? formatLocalTime(skyTonight.sunsetIso, prefs.timezone)
      : null;

    const buildLocalQuickPlan = (): NightPlan => {
      const clouds = weather?.available && weather.current ? Math.round(weather.current.cloudCover) : null;
      const temp = weather?.available && weather.current ? Math.round(weather.current.temperatureC) : null;
      const verdict =
        clouds !== null
          ? clouds <= 25
            ? `Clear skies likely in ${prefs.locationName}`
            : clouds <= 60
              ? `Partly cloudy tonight in ${prefs.locationName}`
              : `Cloudy skies expected in ${prefs.locationName}`
          : `Live weather unavailable for ${prefs.locationName}`;
      const bestWindow = sunsetLocal ? `After ${sunsetLocal}` : 'Once fully dark tonight';
      const weatherLine =
        clouds !== null
          ? `Cloud cover is currently ${clouds}%${temp !== null ? ` at ${temp}°C` : ''}.`
          : 'Cloud cover could not be confirmed right now, so step out and check the sky first.';
      const equipTip =
        equipment === 'telescope'
          ? 'Start with your lowest-power eyepiece to center it before zooming in.'
          : equipment === 'binoculars'
            ? 'Steady your elbows against a wall or railing for a calmer view.'
            : 'No gear needed — let your eyes adjust to darkness for a few minutes.';

      return {
        verdict,
        bestWindow,
        summary: `${weatherLine} The Moon is a ${skyTonight.moonPhaseName} (${skyTonight.moonIlluminationPct}% lit).`,
        stops: visibleObjects.slice(0, 3).map((obj) => ({
          name: obj.name,
          bestTime: obj.bestTime,
          whereToLook: obj.whereToLook,
          tip:
            obj.type === 'moon'
              ? `Currently ${skyTonight.moonPhaseName} (${skyTonight.moonIlluminationPct}% lit). ${equipTip}`
              : equipTip,
        })),
        whatToBring: [
          equipment === 'telescope'
            ? 'Telescope & low-power eyepiece'
            : equipment === 'binoculars'
              ? 'Binoculars & strap'
              : 'Warm jacket or blanket',
          'Dim red light or low-brightness phone',
          temp !== null && temp <= 12 ? 'Extra warm layers' : 'Water & light layer',
        ],
        safetyNote:
          'Give your eyes 10–15 minutes to adjust to darkness, dress warmly, and never look directly at the Sun without certified ISO 12312-2 solar protection.',
      };
    };

    try {
      const res = await fetch('/api/ai/plan-night', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          location: prefs.locationName,
          weather:
            weather?.available && weather.current
              ? {
                  available: true,
                  cloudCoverPct: weather.current.cloudCover,
                  temperatureC: weather.current.temperatureC,
                }
              : {
                  available: false,
                  note: weather?.error ?? 'Live weather is unavailable right now.',
                },
          moon: {
            phaseName: skyTonight.moonPhaseName,
            illuminationPct: skyTonight.moonIlluminationPct,
            sunsetLocal,
            moonriseLocal: skyTonight.moonriseIso
              ? formatLocalTime(skyTonight.moonriseIso, prefs.timezone)
              : null,
            moonsetLocal: skyTonight.moonsetIso
              ? formatLocalTime(skyTonight.moonsetIso, prefs.timezone)
              : null,
          },
          visibleObjects,
          explanationLevel: planLevel,
          equipment,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.plan) {
        throw new Error(data.error || 'AI planner unavailable');
      }
      setNightPlan(data.plan as NightPlan);
      setPlanSource(data.source === 'fallback' ? 'fallback' : 'ai');
      setPlanRenderKey((k) => k + 1);
      setShareState('idle');
      setShareError(null);
    } catch {
      setNightPlan(buildLocalQuickPlan());
      setPlanSource('fallback');
      setPlanRenderKey((k) => k + 1);
      setShareState('idle');
      setShareError(null);
    } finally {
      window.clearTimeout(slowTimer);
      window.clearTimeout(timeoutId);
      setPlanSlow(false);
      setPlanLoading(false);
    }
  };

  const handleDownloadShareCard = async () => {
    if (!nightPlan || shareState === 'saving') return;
    setShareState('saving');
    setShareError(null);
    try {
      await downloadNightPlanShareCard(nightPlan);
      setShareState('saved');
      window.setTimeout(() => setShareState('idle'), 2400);
    } catch (err) {
      setShareState('error');
      setShareError(
        err instanceof Error ? err.message : 'Could not save the share card right now.'
      );
    }
  };

  const findMatchingObjectId = (name: string): string | null => {
    const q = name.trim().toLowerCase();
    const match = skyObjectsNow.find(
      (o) => q.includes(o.name.toLowerCase()) || o.name.toLowerCase().includes(q)
    );
    return match ? match.id : null;
  };

  const upcomingEvents = useMemo(
    () =>
      events
        .filter((ev) => new Date(ev.dateIso).getTime() >= nowMs - 6 * 3600 * 1000)
        .slice(0, 4),
    [events, nowMs]
  );

  const primaryFocusId =
    tonightSights.find((s) => s.isUpNow && s.id !== 'moon')?.id ?? tonightSights[0]?.id ?? 'moon';

  const verdictAccentClass =
    verdict.tone === 'great'
      ? 'text-[#A8E6BE]'
      : verdict.tone === 'okay'
        ? 'text-[#F0CC83]'
        : verdict.tone === 'poor'
          ? 'text-[#F2A7A0]'
          : 'text-[#D8DDF0]';

  const verdictDotClass =
    verdict.tone === 'great'
      ? 'bg-[#6ED398]'
      : verdict.tone === 'okay'
        ? 'bg-[#D4AF6A]'
        : verdict.tone === 'poor'
          ? 'bg-[#E07A70]'
          : 'bg-[#B8B3E6]';

  return (
    <div className="bg-[#05070B]">
      {/* 1. FULL-SCREEN HERO: Starry sky + parallax + shooting stars + verdict & realistic Moon */}
      <section className="relative overflow-hidden border-b border-white/[0.08] min-h-[calc(100svh-64px)] flex flex-col justify-between">
        <img
          src="/src/assets/images/hero_observatory_night_1798651312662.jpg"
          alt="Star-filled dark night sky over a calm mountain horizon"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-40 scale-[1.08] will-change-transform"
          style={{
            transform: `translate3d(${heroBgOffset.x.toFixed(1)}px, ${(
              heroBgOffset.y +
              heroBgOffset.scrollY * 0.14
            ).toFixed(1)}px, 0) scale(1.08)`,
          }}
        />
        <StarfieldCanvas
          className="absolute inset-0 w-full h-full opacity-90"
          density={140}
          parallax
          shootingStars
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#05070B]/58 via-[#05070B]/70 to-[#05070B]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_76%_42%,rgba(212,175,106,0.12),transparent_48%)] pointer-events-none" />

        <div className="relative z-10 max-w-[1200px] w-full mx-auto px-5 md:px-10 pt-8 md:pt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowLocationPicker((prev) => !prev)}
              className="inline-flex items-center gap-2 min-h-[42px] px-3 -ml-3 rounded-lg text-sm text-[#E2E7F4] hover:text-white hover:bg-white/[0.07] transition-colors"
            >
              <MapPin className="w-4 h-4 text-[#D4AF6A] shrink-0" />
              <span className="truncate max-w-[260px] sm:max-w-none">{prefs.locationName}</span>
              <span className="text-[#D4AF6A] underline underline-offset-4 ml-1 whitespace-nowrap">
                Change city
              </span>
            </button>

            <span className="text-sm text-[#C4CBE0]">
              {formatLocalDate(new Date(nowMs).toISOString(), prefs.timezone)}
              {skyTonight.sunsetIso
                ? ` · Sunset ${formatLocalTime(skyTonight.sunsetIso, prefs.timezone)}`
                : ''}
            </span>
          </div>

          {showLocationPicker ? (
            <div className="mt-4 bg-[#090D16]/95 border border-white/[0.16] rounded-xl p-4 md:p-5 max-w-2xl shadow-2xl">
              <LocationSearch
                autoFocus
                currentLocationName={prefs.locationName}
                onSelect={(loc) => {
                  onChangeLocation(loc);
                  setShowLocationPicker(false);
                  setNightPlan(null);
                }}
              />
            </div>
          ) : null}
        </div>

        {/* Center stage: Large Verdict + Realistic Current Moon Phase */}
        <div className="relative z-10 max-w-[1200px] w-full mx-auto px-5 md:px-10 py-10 md:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          <div className="lg:col-span-8 space-y-6 order-2 lg:order-1">
            <p className="inline-flex items-center gap-2.5 text-sm font-medium tracking-[0.08em] uppercase text-[#DCE1EE]">
              <span className={`w-2.5 h-2.5 rounded-full ${verdictDotClass}`} aria-hidden="true" />
              <span>Tonight’s stargazing outlook</span>
            </p>

            <h1
              className={`font-serif text-[clamp(2.85rem,6.5vw,5.4rem)] leading-[1.0] font-normal ${verdictAccentClass}`}
            >
              {verdict.headline}
            </h1>

            <p className="text-lg md:text-xl text-[#E8ECF6] leading-relaxed max-w-[54ch]">
              {verdict.reason}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => onOpenSkyMap(primaryFocusId)}
                className="inline-flex items-center justify-center gap-3 px-8 min-h-[54px] rounded-full bg-[#F2F4F8] hover:bg-white text-[#05070B] text-base font-semibold transition-colors shadow-lg w-full sm:w-auto"
              >
                <Compass className="w-5 h-5" strokeWidth={2} />
                <span>Show me in the sky</span>
                <ArrowRight className="w-5 h-5" strokeWidth={2} />
              </button>

              {geminiAvailable ? (
                <button
                  type="button"
                  onClick={() => {
                    planSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    if (!nightPlan && !planLoading) {
                      void handlePlanNight();
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2.5 px-7 min-h-[54px] rounded-full border border-[#D4AF6A]/70 bg-[#090D16]/75 hover:bg-[#D4AF6A]/18 text-white text-base font-medium transition-colors w-full sm:w-auto"
                >
                  <Sparkles className="w-4 h-4 text-[#D4AF6A]" />
                  <span>Plan my night</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col items-center justify-center order-1 lg:order-2">
            <button
              type="button"
              onClick={() => onOpenSkyMap('moon')}
              aria-label={`Open Moon (${skyTonight.moonPhaseName}, ${skyTonight.moonIlluminationPct}% lit) on Sky Map`}
              className="group relative flex flex-col items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF6A] rounded-3xl p-4"
            >
              <div
                aria-hidden="true"
                className="animate-skycast-moon-aura absolute inset-0 m-auto w-56 h-56 md:w-72 md:h-72 rounded-full bg-[radial-gradient(circle,rgba(232,223,200,0.22)_0%,rgba(184,179,230,0.08)_48%,transparent_72%)] pointer-events-none"
              />
              <div className="relative hidden sm:block">
                <MoonPhaseGraphic
                  phaseAngleDeg={skyTonight.moonPhaseAngleDeg}
                  size={252}
                  className="group-hover:scale-[1.04] transition-transform duration-500"
                />
              </div>
              <div className="relative sm:hidden">
                <MoonPhaseGraphic phaseAngleDeg={skyTonight.moonPhaseAngleDeg} size={172} />
              </div>
              <div className="relative mt-4 text-center space-y-0.5">
                <p className="font-serif text-2xl md:text-[26px] text-white group-hover:text-[#D4AF6A] transition-colors">
                  {skyTonight.moonPhaseName}
                </p>
                <p className="text-sm text-[#C7CDE0]">
                  {skyTonight.moonIlluminationPct}% lit right now
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Gentle scroll cue */}
        <div className="relative z-10 max-w-[1200px] w-full mx-auto px-5 md:px-10 pb-6 flex justify-center">
          <a
            href="#tonight-sights"
            className="animate-skycast-scroll-cue inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em] text-[#B8C0D6] hover:text-white transition-colors min-h-[36px]"
          >
            <span>What to look for tonight</span>
            <ChevronDown className="w-4 h-4 text-[#D4AF6A]" />
          </a>
        </div>
      </section>

      {/* 2. UP TO 3 THINGS VISIBLE TONIGHT */}
      <section
        id="tonight-sights"
        className="max-w-[1200px] mx-auto px-5 md:px-10 py-14 md:py-20 space-y-8 scroll-mt-16"
      >
        <div className="space-y-1.5">
          <h2 className="font-serif text-3xl md:text-4xl text-white">
            What to look for tonight
          </h2>
          <p className="text-base text-[#B2B9CC]">
            Tap any sight to jump straight to it on the Sky Map.
          </p>
        </div>

        {tonightSights.length === 0 ? (
          <div className="py-10 border-t border-b border-white/[0.1]">
            <p className="text-lg text-white">Nothing bright is calculated above your horizon right now.</p>
            <p className="text-base text-[#B2B9CC] mt-1">
              Open the Sky Map and slide the time forward to see what rises later tonight.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {tonightSights.map((sight) => (
              <button
                key={sight.id}
                type="button"
                onClick={() => onOpenSkyMap(sight.id)}
                className="group text-left flex flex-col transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF6A] rounded-2xl"
              >
                <div className="h-52 w-full bg-[#070B14] rounded-2xl flex items-center justify-center overflow-hidden relative">
                  {sight.isMoon ? (
                    <MoonPhaseGraphic
                      phaseAngleDeg={skyTonight.moonPhaseAngleDeg}
                      size={148}
                      className="group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <img
                      src={sight.imageUrl}
                      alt={sight.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  )}
                </div>

                <div className="pt-5 flex-1 flex flex-col gap-3.5 w-full">
                  <div>
                    <h3 className="font-serif text-3xl text-white group-hover:text-[#D4AF6A] transition-colors">
                      {sight.name}
                    </h3>
                    <p className="text-sm text-[#B8B3E6] mt-0.5">{sight.subtitle}</p>
                  </div>

                  <dl className="space-y-2.5 text-[15px] text-[#DCE1EE]">
                    <div className="flex items-start gap-2.5">
                      <Clock className="w-4 h-4 text-[#D4AF6A] shrink-0 mt-1" />
                      <div>
                        <dt className="sr-only">Best time</dt>
                        <dd>{sight.bestTime}</dd>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <Compass className="w-4 h-4 text-[#B8B3E6] shrink-0 mt-1" />
                      <div>
                        <dt className="sr-only">Where to look</dt>
                        <dd>{sight.whereToLook}</dd>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <Eye className="w-4 h-4 text-[#98A1B8] shrink-0 mt-1" />
                      <div>
                        <dt className="sr-only">Equipment</dt>
                        <dd className="text-[#BFC6D9]">{sight.equipment}</dd>
                      </div>
                    </div>
                  </dl>

                  <span className="mt-auto pt-3 border-t border-white/[0.08] inline-flex items-center gap-2 text-sm font-medium text-[#D4AF6A]">
                    <span>Find it on Sky Map</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 3. PLAN MY NIGHT (AI Viewing Plan — shown only when server Gemini is configured) */}
      {geminiAvailable ? (
        <section
          ref={planSectionRef}
          id="plan-my-night"
          className="max-w-[1200px] mx-auto px-5 md:px-10 py-14 md:py-20 border-t border-white/[0.08] scroll-mt-20"
        >
          <div className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#D4AF6A]">
                  Personalized viewing plan
                </p>
                <h2 className="font-serif text-4xl md:text-5xl text-white">Plan my night</h2>
                <p className="text-base text-[#B2B9CC] max-w-[58ch]">
                  Tell us your comfort level and gear. We’ll write a simple step-by-step plan from tonight’s real weather, Moon phase, and visible objects.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <p className="text-sm font-medium text-[#E6EAF4]">Experience level</p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'beginner', label: 'Beginner' },
                      { id: 'intermediate', label: 'Curious' },
                      { id: 'advanced', label: 'Experienced' },
                    ] as Array<{ id: ExplanationLevel; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPlanLevel(opt.id)}
                      className={`min-h-[44px] px-4 rounded-full border text-sm font-medium transition-colors ${
                        planLevel === opt.id
                          ? 'border-[#D4AF6A] bg-[#D4AF6A]/15 text-white'
                          : 'border-white/[0.16] text-[#C4CBE0] hover:border-white/35'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-sm font-medium text-[#E6EAF4]">What are you using?</p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'eyes', label: 'Just my eyes', icon: Eye },
                      { id: 'binoculars', label: 'Binoculars', icon: Binoculars },
                      { id: 'telescope', label: 'Telescope', icon: Telescope },
                    ] as Array<{ id: EquipmentChoice; label: string; icon: typeof Eye }>
                  ).map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEquipment(opt.id)}
                        className={`inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border text-sm font-medium transition-colors ${
                          equipment === opt.id
                            ? 'border-[#B8B3E6] bg-[#B8B3E6]/15 text-white'
                            : 'border-white/[0.16] text-[#C4CBE0] hover:border-white/35'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => void handlePlanNight()}
                disabled={planLoading}
                className="inline-flex items-center justify-center gap-2.5 px-7 min-h-[50px] rounded-full bg-[#D4AF6A] hover:bg-[#E2BF7C] text-[#05070B] text-base font-semibold transition-colors disabled:opacity-60"
              >
                {planLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {planLoading
                    ? 'Writing your plan…'
                    : nightPlan
                      ? 'Update my plan'
                      : 'Plan my night'}
                </span>
              </button>

              {planLoading && planSlow ? (
                <span className="text-sm text-[#B2B9CC]">
                  Still writing your plan — this can take a few extra seconds…
                </span>
              ) : null}
            </div>

            {planError ? (
              <div className="rounded-xl bg-[#D4AF6A]/10 border border-[#D4AF6A]/35 px-4 py-3 text-sm text-[#F0CC83]">
                {planError}
              </div>
            ) : null}

            {nightPlan ? (
              <div
                key={planRenderKey}
                className="pt-7 border-t border-white/[0.1] space-y-8 animate-skycast-rise-in"
              >
                {planSource === 'fallback' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#D4AF6A]/10 border border-[#D4AF6A]/40 px-4 py-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[#F4D99B]">
                        Quick plan (AI unavailable)
                      </p>
                      <p className="text-xs text-[#E4D5B0]">
                        Built straight from your real location, weather, Moon, and sky data while AI is busy or slow.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handlePlanNight()}
                      disabled={planLoading}
                      className="inline-flex items-center gap-2 min-h-[38px] px-4 rounded-full bg-[#D4AF6A] hover:bg-[#E2BF7C] text-[#05070B] text-xs font-semibold transition-colors disabled:opacity-60"
                    >
                      {planLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>Try AI again</span>
                    </button>
                  </div>
                ) : null}

                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
                  <div className="space-y-2 max-w-[65ch]">
                    <p className="inline-flex items-center gap-2 text-sm font-medium text-[#D4AF6A]">
                      <Clock className="w-4 h-4 shrink-0" />
                      <span>Best window: {nightPlan.bestWindow}</span>
                    </p>
                    <h3 className="font-serif text-3xl md:text-4xl text-white">
                      {nightPlan.verdict}
                    </h3>
                    <p className="text-base text-[#DCE1EE] leading-relaxed">{nightPlan.summary}</p>
                  </div>

                  <div className="flex flex-col items-start lg:items-end gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleDownloadShareCard()}
                      disabled={shareState === 'saving'}
                      className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-full border border-[#B8B3E6]/60 bg-[#B8B3E6]/10 hover:bg-[#B8B3E6]/20 hover:border-white/50 text-sm font-medium text-white transition-colors disabled:opacity-60"
                    >
                      {shareState === 'saving' ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#D4AF6A]" />
                      ) : shareState === 'saved' ? (
                        <Check className="w-4 h-4 text-[#A8E6BE]" />
                      ) : (
                        <Download className="w-4 h-4 text-[#B8B3E6]" />
                      )}
                      <span>
                        {shareState === 'saving'
                          ? 'Creating image…'
                          : shareState === 'saved'
                            ? 'Share card saved'
                            : 'Download share card'}
                      </span>
                    </button>
                    {shareError ? (
                      <p className="text-xs text-[#F0CC83]">{shareError}</p>
                    ) : null}
                  </div>
                </div>

                {/* Animated vertical timeline */}
                {nightPlan.stops.length > 0 ? (
                  <div className="relative pl-12 md:pl-16 space-y-6">
                    <div
                      aria-hidden="true"
                      className="animate-skycast-rail absolute left-[19px] md:left-[23px] top-5 bottom-5 w-[2px] rounded-full bg-gradient-to-b from-[#D4AF6A]/85 via-[#B8B3E6]/55 to-white/10"
                    />

                    {nightPlan.stops.map((stop, idx) => {
                      const matchedId = findMatchingObjectId(stop.name);
                      const isMoonStop = stop.name.toLowerCase().includes('moon');
                      const stopImage = isMoonStop ? null : getObjectImageUrl(stop.name);
                      return (
                        <div
                          key={`${stop.name}-${idx}`}
                          className="relative animate-skycast-rise-in"
                          style={{ animationDelay: `${110 + idx * 130}ms` }}
                        >
                          {/* Glowing numbered timeline node */}
                          <span
                            aria-hidden="true"
                            className="absolute -left-12 md:-left-16 top-5 w-10 h-10 md:w-12 md:h-12 rounded-full bg-[#090D16] border-2 border-[#D4AF6A] text-[#F7E7C0] text-sm md:text-base font-semibold flex items-center justify-center shadow-[0_0_20px_rgba(212,175,106,0.28)]"
                          >
                            {idx + 1}
                          </span>

                          <div className="group rounded-2xl bg-[#05070B]/80 border border-white/[0.11] hover:border-[#D4AF6A]/55 overflow-hidden transition-colors grid grid-cols-1 sm:grid-cols-12">
                            {/* Stop picture */}
                            <div className="sm:col-span-4 md:col-span-3 h-40 sm:h-auto bg-[#070B14] flex items-center justify-center overflow-hidden relative">
                              {isMoonStop ? (
                                <MoonPhaseGraphic
                                  phaseAngleDeg={skyTonight.moonPhaseAngleDeg}
                                  size={112}
                                  className="group-hover:scale-105 transition-transform duration-500"
                                />
                              ) : (
                                <img
                                  src={stopImage ?? undefined}
                                  alt={stop.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                />
                              )}
                            </div>

                            {/* Stop details */}
                            <div className="sm:col-span-8 md:col-span-9 p-5 md:p-6 flex flex-col gap-2.5">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#D4AF6A]">
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                  {stop.bestTime}
                                </span>
                                <span className="text-white/25" aria-hidden="true">
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1.5 text-sm text-[#B8B3E6]">
                                  <Compass className="w-3.5 h-3.5 shrink-0" />
                                  {stop.whereToLook}
                                </span>
                              </div>

                              <h4 className="font-serif text-3xl text-white leading-tight">
                                {stop.name}
                              </h4>

                              <p className="text-[15px] text-[#CFD5E6] leading-relaxed">
                                {stop.tip}
                              </p>

                              {matchedId ? (
                                <div className="pt-2 mt-auto">
                                  <button
                                    type="button"
                                    onClick={() => onOpenSkyMap(matchedId)}
                                    className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-full border border-[#D4AF6A]/55 bg-[#D4AF6A]/10 hover:bg-[#D4AF6A]/20 text-sm font-medium text-[#F7E7C0] transition-colors"
                                  >
                                    <Compass className="w-4 h-4 text-[#D4AF6A]" />
                                    <span>Show on map</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {nightPlan.whatToBring.length > 0 ? (
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-medium uppercase tracking-[0.14em] text-[#98A1B8]">
                      What to bring outside
                    </h4>
                    <ul className="flex flex-wrap gap-2">
                      {nightPlan.whatToBring.map((item, i) => (
                        <li
                          key={i}
                          className="px-3.5 py-2 rounded-full bg-white/[0.05] border border-white/[0.1] text-sm text-[#E6EAF4]"
                        >
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="flex items-start gap-3 rounded-xl bg-white/[0.04] border border-white/[0.1] p-4 text-sm text-[#DCE1EE]">
                  <ShieldAlert className="w-5 h-5 text-[#D4AF6A] shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{nightPlan.safetyNote}</p>
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* 4. UPCOMING EVENTS */}
      <section className="max-w-[1200px] mx-auto px-5 md:px-10 pb-20 md:pb-24">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-4 pb-4 border-b border-white/[0.1]">
          <h2 className="font-serif text-3xl md:text-4xl text-white">Coming up next</h2>
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="inline-flex items-center gap-2 min-h-[44px] text-base font-medium text-[#D4AF6A] hover:text-white transition-colors"
          >
            <span>See full calendar</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {upcomingEvents.length === 0 ? (
          <p className="text-base text-[#B2B9CC] py-8">
            Loading upcoming events for your city…
          </p>
        ) : (
          <div className="divide-y divide-white/[0.08]">
            {upcomingEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => onOpenEvent(ev)}
                className="w-full text-left py-6 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-6 items-center group hover:bg-white/[0.025] transition-colors px-2 -mx-2 rounded-lg"
              >
                <span className="md:col-span-2 text-sm font-medium text-[#B8B3E6]">
                  {EVENT_CATEGORY_META[ev.category].shortLabel}
                </span>
                <span className="md:col-span-5 font-serif text-2xl md:text-[26px] text-white group-hover:text-[#D4AF6A] transition-colors">
                  {ev.name}
                </span>
                <span className="md:col-span-2 text-sm text-[#B2B9CC]">
                  {formatLocalDate(ev.dateIso, prefs.timezone)}
                </span>
                <span className="md:col-span-3 md:text-right text-sm text-[#DDE2EF] flex md:justify-end items-center gap-2">
                  <span className="truncate">{ev.visibilitySummary}</span>
                  <ArrowRight className="w-4 h-4 text-[#98A1B8] group-hover:text-white shrink-0" />
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 5. EXPLORE FURTHER — Minimal hairline links to signature experiences */}
      <section className="max-w-[1200px] mx-auto px-5 md:px-10 pb-24">
        <div className="border-t border-white/[0.1] pt-12 grid grid-cols-1 md:grid-cols-3 gap-10">
          <button
            type="button"
            onClick={() => onNavigate('birthday-sky')}
            className="group text-left flex flex-col gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF6A] rounded-lg"
          >
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-[#D4AF6A]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Personal Poster</span>
            </div>
            <h3 className="font-serif text-3xl text-white group-hover:text-[#D4AF6A] transition-colors">
              Your Birthday Sky
            </h3>
            <p className="text-sm text-[#A9B2C7] leading-relaxed">
              See the real stars and Moon phase from the exact moment you were born, then download a keepsake poster.
            </p>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#E8ECF5] group-hover:text-[#D4AF6A] pt-1 transition-colors">
              Create your poster <ArrowRight className="w-4 h-4" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('solar-system')}
            className="group text-left flex flex-col gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF6A] rounded-lg"
          >
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-[#D4AF6A]">
              <Orbit className="w-3.5 h-3.5" />
              <span>Interactive 3D</span>
            </div>
            <h3 className="font-serif text-3xl text-white group-hover:text-[#D4AF6A] transition-colors">
              3D Night Sky
            </h3>
            <p className="text-sm text-[#A9B2C7] leading-relaxed">
              Look around the real 3D stars, constellations, Milky Way, and planets above you — or switch to the 3D Solar System.
            </p>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#E8ECF5] group-hover:text-[#D4AF6A] pt-1 transition-colors">
              Enter 3D Sky <ArrowRight className="w-4 h-4" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenSkyMap()}
            className="group text-left flex flex-col gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF6A] rounded-lg"
          >
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-[#D4AF6A]">
              <Trophy className="w-3.5 h-3.5" />
              <span>Sky Missions</span>
            </div>
            <h3 className="font-serif text-3xl text-white group-hover:text-[#D4AF6A] transition-colors">
              Sky Quest
            </h3>
            <p className="text-sm text-[#A9B2C7] leading-relaxed">
              Spot the Moon, planets, and bright stars really above you tonight to unlock badges and quick AI facts.
            </p>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#E8ECF5] group-hover:text-[#D4AF6A] pt-1 transition-colors">
              Start a quest <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
