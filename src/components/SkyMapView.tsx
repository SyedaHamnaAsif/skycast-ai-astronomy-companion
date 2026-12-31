import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Eye,
  Maximize2,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { CONSTELLATION_LINES } from '../data/starCatalog';
import { computeSkyMapObjects, computeSkyTonight } from '../lib/astronomy';
import {
  describeEquipmentNeeded,
  describePlainBrightness,
  describeWhereToLook,
  formatDec,
  formatLocalDateTime,
  formatLocalTime,
  formatRa,
  getObjectImageUrl,
} from '../lib/format';
import type { SkyMapObject, UserPreferences } from '../types/skycast';
import {
  buildLiveQuestMissions,
  EMPTY_QUEST_PROGRESS,
  loadQuestProgress,
  saveQuestProgress,
  type QuestProgress,
} from '../lib/skyQuest';
import { MoonPhaseGraphic } from './MoonPhaseGraphic';
import { SkyQuestPanel, type QuestCelebration } from './SkyQuestPanel';
import { StarfieldCanvas } from './StarfieldCanvas';

interface SkyMapViewProps {
  prefs: UserPreferences;
  initialFocusId?: string | null;
  onConsumeInitialFocus?: () => void;
  geminiAvailable?: boolean;
  onOpen3DSky?: (focusObjectId?: string) => void;
}

export function SkyMapView({
  prefs,
  initialFocusId = null,
  onConsumeInitialFocus,
  geminiAvailable = true,
  onOpen3DSky,
}: SkyMapViewProps) {
  const [hourOffset, setHourOffset] = useState(0);
  const [dayOffset, setDayOffset] = useState(0);
  const [showLines, setShowLines] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(initialFocusId);
  const [zoomed, setZoomed] = useState(Boolean(initialFocusId));
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [prefersReduced, setPrefersReduced] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [cameraStyle, setCameraStyle] = useState<{ transform: string; transitionMs: number }>({
    transform: 'translate(0px, 0px) scale(1)',
    transitionMs: 820,
  });
  const flyTimerRef = useRef<number | null>(null);
  const prevTargetRef = useRef<string | null>(initialFocusId);
  const questAbortRef = useRef<AbortController | null>(null);
  const questSlowTimerRef = useRef<number | null>(null);
  const questTimeoutRef = useRef<number | null>(null);
  const [questProgress, setQuestProgress] = useState<QuestProgress>(() => loadQuestProgress());
  const [celebration, setCelebration] = useState<QuestCelebration | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => {
      mq.removeEventListener('change', onChange);
      if (flyTimerRef.current) window.clearTimeout(flyTimerRef.current);
      if (questSlowTimerRef.current) window.clearTimeout(questSlowTimerRef.current);
      if (questTimeoutRef.current) window.clearTimeout(questTimeoutRef.current);
      questAbortRef.current?.abort();
    };
  }, []);

  const viewDate = useMemo(() => {
    const d = new Date();
    d.setTime(d.getTime() + (dayOffset * 24 + hourOffset) * 3600 * 1000);
    return d;
  }, [dayOffset, hourOffset]);

  const objects = useMemo(
    () => computeSkyMapObjects(prefs.latitude, prefs.longitude, viewDate),
    [prefs.latitude, prefs.longitude, viewDate]
  );

  const skyMeta = useMemo(
    () => computeSkyTonight(prefs.latitude, prefs.longitude, viewDate),
    [prefs.latitude, prefs.longitude, viewDate]
  );

  useEffect(() => {
    if (initialFocusId) {
      setSelectedId(initialFocusId);
      setZoomed(true);
      setShowMoreDetails(false);
      onConsumeInitialFocus?.();
    }
  }, [initialFocusId, onConsumeInitialFocus]);

  const objectById = useMemo(() => {
    const m = new Map<string, SkyMapObject>();
    for (const obj of objects) m.set(obj.id, obj);
    return m;
  }, [objects]);

  const selectedObj = selectedId ? objectById.get(selectedId) ?? null : null;

  const searchSuggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      // Helpful default suggestions for beginners
      return objects
        .filter((o) =>
          ['moon', 'jupiter', 'saturn', 'mars', 'venus', 'sirius', 'polaris'].includes(o.id)
        )
        .slice(0, 6);
    }
    return objects
      .filter(
        (o) =>
          o.name.toLowerCase().includes(q) ||
          o.constellation.toLowerCase().includes(q) ||
          o.type.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [objects, search]);

  const size = 760;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 320;

  const project = (altDeg: number, azDeg: number) => {
    const clampedAlt = Math.max(-2, altDeg);
    const r = ((90 - clampedAlt) / 90) * radius;
    const theta = ((azDeg - 90) * Math.PI) / 180;
    return {
      x: cx - Math.cos(theta) * r,
      y: cy + Math.sin(theta) * r,
    };
  };

  const aboveHorizon = useMemo(
    () => objects.filter((o) => o.altitudeDeg >= 0),
    [objects]
  );

  const liveMissions = useMemo(
    () => buildLiveQuestMissions(aboveHorizon),
    [aboveHorizon]
  );

  const isDaytime = useMemo(() => {
    const sun = objects.find((o) => o.type === 'sun');
    return Boolean(sun && sun.altitudeDeg > 0);
  }, [objects]);

  // Subtle decorative background dust stars inside dome (deterministic, non-interactive)
  const ambientDust = useMemo(() => {
    let seed = 9137;
    const next = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    return Array.from({ length: 90 }, (_, i) => {
      const ang = next() * Math.PI * 2;
      const dist = Math.sqrt(next()) * (radius - 10);
      return {
        id: i,
        x: cx + Math.cos(ang) * dist,
        y: cy + Math.sin(ang) * dist,
        r: next() < 0.85 ? 0.8 + next() * 0.7 : 1.5 + next() * 0.6,
        dur: (3.8 + next() * 5.2).toFixed(2),
        delay: (next() * -6).toFixed(2),
        color: i % 9 === 0 ? '#F2E5C7' : i % 6 === 0 ? '#D7D2F7' : '#E6ECF8',
      };
    });
  }, []);

  const buildTransformForPoint = (pt: { x: number; y: number }, scale: number) => {
    const dx = cx - pt.x;
    const dy = cy - pt.y;
    return `translate(${cx}px, ${cy}px) scale(${scale}) translate(${-cx + dx}px, ${-cy + dy}px)`;
  };

  // Smooth fly-to animation (with brief zoom-out arc when switching between two zoomed objects)
  useEffect(() => {
    if (flyTimerRef.current) {
      window.clearTimeout(flyTimerRef.current);
      flyTimerRef.current = null;
    }

    if (!zoomed || !selectedObj || selectedObj.altitudeDeg < 0) {
      prevTargetRef.current = null;
      setCameraStyle({
        transform: 'translate(0px, 0px) scale(1)',
        transitionMs: prefersReduced ? 0 : 720,
      });
      return;
    }

    const pt = project(selectedObj.altitudeDeg, selectedObj.azimuthDeg);
    const targetTransform = buildTransformForPoint(pt, 2.02);

    if (prefersReduced) {
      prevTargetRef.current = selectedObj.id;
      setCameraStyle({ transform: targetTransform, transitionMs: 0 });
      return;
    }

    const prevId = prevTargetRef.current;
    prevTargetRef.current = selectedObj.id;

    if (prevId && prevId !== selectedObj.id) {
      const prevObj = objectById.get(prevId);
      if (prevObj && prevObj.altitudeDeg >= 0) {
        const prevPt = project(prevObj.altitudeDeg, prevObj.azimuthDeg);
        const midPt = {
          x: (prevPt.x + pt.x) / 2,
          y: (prevPt.y + pt.y) / 2,
        };
        setCameraStyle({
          transform: buildTransformForPoint(midPt, 1.2),
          transitionMs: 260,
        });
        flyTimerRef.current = window.setTimeout(() => {
          setCameraStyle({
            transform: targetTransform,
            transitionMs: 680,
          });
        }, 220);
        return;
      }
    }

    setCameraStyle({
      transform: targetTransform,
      transitionMs: 850,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomed, selectedObj?.id, selectedObj?.altitudeDeg, selectedObj?.azimuthDeg, prefersReduced]);

  const fetchQuestFact = async (
    missionTitle: string,
    obj: SkyMapObject
  ) => {
    if (!geminiAvailable) return;
    questAbortRef.current?.abort();
    if (questSlowTimerRef.current) window.clearTimeout(questSlowTimerRef.current);
    if (questTimeoutRef.current) window.clearTimeout(questTimeoutRef.current);

    const controller = new AbortController();
    questAbortRef.current = controller;

    setCelebration((prev) =>
      prev ? { ...prev, factLoading: true, factSlow: false, factError: null, fact: null } : prev
    );

    questSlowTimerRef.current = window.setTimeout(() => {
      setCelebration((prev) => (prev && prev.factLoading ? { ...prev, factSlow: true } : prev));
    }, 7000);

    questTimeoutRef.current = window.setTimeout(() => {
      controller.abort();
    }, 32000);

    try {
      const res = await fetch('/api/ai/quest-fact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          objectName: obj.name,
          objectType: obj.type,
          constellation: obj.constellation,
          missionTitle,
          whereToLook: describeWhereToLook(obj.altitudeDeg, obj.azimuthDeg),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load an AI fact right now.');
      }
      setCelebration((prev) =>
        prev
          ? {
              ...prev,
              fact: typeof data.fact === 'string' ? data.fact : null,
              factLoading: false,
              factSlow: false,
            }
          : prev
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setCelebration((prev) =>
          prev
            ? {
                ...prev,
                factLoading: false,
                factSlow: false,
                factError: 'The AI fact took too long to load — your badge is saved!',
              }
            : prev
        );
      } else {
        setCelebration((prev) =>
          prev
            ? {
                ...prev,
                factLoading: false,
                factSlow: false,
                factError: 'Badge saved! An AI fact is unavailable right now.',
              }
            : prev
        );
      }
    } finally {
      if (questSlowTimerRef.current) window.clearTimeout(questSlowTimerRef.current);
      if (questTimeoutRef.current) window.clearTimeout(questTimeoutRef.current);
    }
  };

  const evaluateSkyQuest = (obj: SkyMapObject) => {
    if (obj.type === 'sun' || obj.altitudeDeg < 0) return;

    const alreadySpotted = questProgress.spottedObjectIds.includes(obj.id);
    const nextSpotted = alreadySpotted
      ? questProgress.spottedObjectIds
      : [...questProgress.spottedObjectIds, obj.id];

    const completedSet = new Set(questProgress.completedMissionIds);
    const unlocked = liveMissions.find((mission) => {
      if (completedSet.has(mission.id)) return false;
      if (mission.id === 'explorer-trio') {
        return nextSpotted.length >= (mission.requiredCount ?? 3);
      }
      return mission.targetIds.includes(obj.id);
    });

    if (unlocked) {
      const nextProgress: QuestProgress = {
        completedMissionIds: [...questProgress.completedMissionIds, unlocked.id],
        earnedBadges: [
          ...questProgress.earnedBadges,
          {
            missionId: unlocked.id,
            badgeName: unlocked.badgeName,
            objectName: obj.name,
            completedAtIso: new Date().toISOString(),
          },
        ],
        spottedObjectIds: nextSpotted,
      };
      setQuestProgress(nextProgress);
      saveQuestProgress(nextProgress);
      setCelebration({
        badgeName: unlocked.badgeName,
        missionTitle: unlocked.title,
        objectName: obj.name,
        fact: null,
        factLoading: false,
        factSlow: false,
        factError: null,
      });
      void fetchQuestFact(unlocked.title, obj);
      return;
    }

    if (!alreadySpotted) {
      const nextProgress: QuestProgress = {
        ...questProgress,
        spottedObjectIds: nextSpotted,
      };
      setQuestProgress(nextProgress);
      saveQuestProgress(nextProgress);
    }
  };

  const handleSelectObject = (id: string) => {
    setSelectedId(id);
    setZoomed(true);
    setShowMoreDetails(false);
    setSearch('');
    setSearchOpen(false);
    const obj = objectById.get(id);
    if (obj) evaluateSkyQuest(obj);
  };

  const handleResetQuest = () => {
    setQuestProgress(EMPTY_QUEST_PROGRESS);
    saveQuestProgress(EMPTY_QUEST_PROGRESS);
    setCelebration(null);
  };

  const handleResetView = () => {
    setZoomed(false);
    setSelectedId(null);
    setShowMoreDetails(false);
  };

  const handleJumpToNow = () => {
    setHourOffset(0);
    setDayOffset(0);
  };

  // Best time helper from real sky data
  const getBestTimeForObject = (obj: SkyMapObject): string => {
    if (obj.type === 'moon') {
      const r = skyMeta.moonriseIso ? formatLocalTime(skyMeta.moonriseIso, prefs.timezone) : null;
      const s = skyMeta.moonsetIso ? formatLocalTime(skyMeta.moonsetIso, prefs.timezone) : null;
      if (obj.altitudeDeg >= 0) {
        return s ? `Visible right now until around ${s}` : 'Visible right now';
      }
      return r ? `Rises around ${r}` : 'Slide the time bar to see when it appears';
    }
    if (obj.type === 'planet') {
      const match = skyMeta.visiblePlanets.find(
        (p) => p.name.toLowerCase() === obj.name.toLowerCase()
      );
      if (match) {
        const r = match.riseIso ? formatLocalTime(match.riseIso, prefs.timezone) : null;
        const s = match.setIso ? formatLocalTime(match.setIso, prefs.timezone) : null;
        if (obj.altitudeDeg >= 0) {
          return s ? `Visible right now until around ${s}` : 'Visible right now';
        }
        return r ? `Rises around ${r}` : 'Not up at this hour — try sliding the time bar';
      }
    }
    return obj.altitudeDeg >= 0
      ? 'Above the horizon right now — best in a dark sky after sunset'
      : 'Below the horizon at this time — slide the time bar to look later';
  };

  return (
    <div className="relative min-h-[calc(100vh-64px)] bg-[#04060A] overflow-hidden flex flex-col">
      <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-65" density={85} />

      {/* Top Controls Bar */}
      <div className="relative z-20 max-w-[1400px] w-full mx-auto px-5 md:px-10 pt-6 pb-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl md:text-4xl text-white">Sky Map</h1>
            <p className="text-sm text-[#B2B9CC] mt-0.5">
              {prefs.locationName} · {formatLocalDateTime(viewDate.toISOString(), prefs.timezone)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleJumpToNow}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border border-white/[0.2] hover:border-[#D4AF6A] text-sm font-medium text-white transition-colors"
            >
              <Clock className="w-4 h-4 text-[#D4AF6A]" />
              <span>Now</span>
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border border-white/[0.2] hover:border-[#B8B3E6] text-sm font-medium text-white transition-colors"
            >
              {zoomed ? <Maximize2 className="w-4 h-4 text-[#B8B3E6]" /> : <RotateCcw className="w-4 h-4 text-[#B8B3E6]" />}
              <span>Reset view</span>
            </button>
            {onOpen3DSky ? (
              <button
                type="button"
                onClick={() => onOpen3DSky(selectedId ?? undefined)}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full bg-[#D4AF6A] hover:bg-[#E2C282] text-sm font-semibold text-[#05070B] transition-colors"
              >
                <Compass className="w-4 h-4" />
                <span>Open 3D Sky</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Search box with beginner suggestions + toggles */}
        <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-6">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#98A1B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
              onChange={(e) => {
                setSearch(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search Moon, Jupiter, Sirius..."
              aria-label="Search for a planet, star, or the Moon"
              className="w-full bg-[#0A0F1A] border border-white/[0.18] focus:border-[#D4AF6A] rounded-full pl-10 pr-4 min-h-[46px] text-base text-white placeholder:text-[#778096] outline-none"
            />
            {searchOpen ? (
              <div className="absolute left-0 right-0 top-full mt-2 bg-[#090D16] border border-white/[0.16] rounded-xl divide-y divide-white/[0.08] max-h-64 overflow-y-auto z-30 shadow-xl">
                {searchSuggestions.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-[#98A1B8]">
                    No match found. Try “Moon”, “Mars”, “Jupiter”, or “Orion”.
                  </p>
                ) : (
                  searchSuggestions.map((obj) => (
                    <button
                      key={obj.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectObject(obj.id)}
                      className="w-full px-4 min-h-[46px] text-left flex items-center justify-between gap-3 text-base text-white hover:bg-white/[0.06]"
                    >
                      <span>{obj.name}</span>
                      <span className="text-xs text-[#B2B9CC]">
                        {obj.altitudeDeg >= 0 ? describeWhereToLook(obj.altitudeDeg, obj.azimuthDeg) : 'Below horizon'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-5 text-sm">
            <button
              type="button"
              onClick={() => setShowLines((s) => !s)}
              className={`min-h-[40px] px-1 border-b-2 transition-colors ${
                showLines ? 'border-[#B8B3E6] text-white font-medium' : 'border-transparent text-[#98A1B8] hover:text-white'
              }`}
            >
              Star shapes
            </button>
            <button
              type="button"
              onClick={() => setShowLabels((s) => !s)}
              className={`min-h-[40px] px-1 border-b-2 transition-colors ${
                showLabels ? 'border-[#B8B3E6] text-white font-medium' : 'border-transparent text-[#98A1B8] hover:text-white'
              }`}
            >
              Labels
            </button>
          </div>
        </div>
      </div>

      {/* Main Stage: Sky Dome + Selected Object Card */}
      <div className="relative z-10 flex-1 max-w-[1400px] w-full mx-auto px-5 md:px-10 pb-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Dome */}
        <div className="lg:col-span-8 flex flex-col items-center">
          <div className="w-full max-w-[680px]">
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="w-full h-auto select-none overflow-hidden rounded-full"
              role="img"
              aria-label="Interactive sky map showing the Moon, planets, bright stars, and N E S W directions"
            >
              <defs>
                <radialGradient id="dome-void-easy" cx="50%" cy="48%" r="54%">
                  <stop offset="0%" stopColor="#121B31" />
                  <stop offset="62%" stopColor="#080C17" />
                  <stop offset="100%" stopColor="#04060A" />
                </radialGradient>
                <radialGradient id="dome-nebula-haze" cx="38%" cy="32%" r="48%">
                  <stop offset="0%" stopColor="#B8B3E6" stopOpacity="0.1" />
                  <stop offset="100%" stopColor="#080C17" stopOpacity="0" />
                </radialGradient>
                <filter id="planet-glow-filter" x="-120%" y="-120%" width="340%" height="340%">
                  <feGaussianBlur stdDeviation="5.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <clipPath id="dome-clip-easy">
                  <circle cx={cx} cy={cy} r={radius} />
                </clipPath>
              </defs>

              <g
                style={{
                  transform: cameraStyle.transform,
                  transformOrigin: '0px 0px',
                  transformBox: 'view-box',
                  transition:
                    cameraStyle.transitionMs > 0
                      ? `transform ${cameraStyle.transitionMs}ms cubic-bezier(0.16, 1, 0.3, 1)`
                      : 'none',
                }}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="url(#dome-void-easy)"
                  stroke="rgba(242,244,248,0.24)"
                  strokeWidth="1.5"
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="url(#dome-nebula-haze)"
                  clipPath="url(#dome-clip-easy)"
                />

                {/* Faint twinkling background stars inside dome */}
                <g clipPath="url(#dome-clip-easy)" pointerEvents="none">
                  {ambientDust.map((st) => (
                    <circle
                      key={st.id}
                      cx={st.x}
                      cy={st.y}
                      r={st.r}
                      fill={st.color}
                      className="animate-skycast-twinkle"
                      style={{
                        animationDuration: `${st.dur}s`,
                        animationDelay: `${st.delay}s`,
                      }}
                    />
                  ))}
                </g>

                {[30, 60].map((alt) => (
                  <circle
                    key={alt}
                    cx={cx}
                    cy={cy}
                    r={((90 - alt) / 90) * radius}
                    fill="none"
                    stroke="rgba(242,244,248,0.08)"
                    strokeDasharray="3 6"
                    strokeWidth="1"
                  />
                ))}

                <line x1={cx - radius} y1={cy} x2={cx + radius} y2={cy} stroke="rgba(242,244,248,0.07)" />
                <line x1={cx} y1={cy - radius} x2={cx} y2={cy + radius} stroke="rgba(242,244,248,0.07)" />

                {showLines ? (
                  <g clipPath="url(#dome-clip-easy)">
                    {CONSTELLATION_LINES.map((group) =>
                      group.segments.map(([aId, bId]) => {
                        const a = objectById.get(aId);
                        const b = objectById.get(bId);
                        if (!a || !b || (a.altitudeDeg < -5 && b.altitudeDeg < -5)) return null;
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
                            strokeWidth="1.2"
                          />
                        );
                      })
                    )}
                  </g>
                ) : null}

                <g clipPath="url(#dome-clip-easy)">
                  {aboveHorizon.map((obj, idx) => {
                    const pt = project(obj.altitudeDeg, obj.azimuthDeg);
                    const isSelected = selectedObj?.id === obj.id;
                    const mag = obj.magnitude ?? 2;
                    const isMajor =
                      obj.type === 'moon' || obj.type === 'sun' || obj.type === 'planet';
                    const dotR =
                      obj.type === 'sun'
                        ? 11
                        : obj.type === 'moon'
                          ? 10.5
                          : obj.type === 'planet'
                            ? 6.8
                            : Math.max(2.6, Math.min(5, 4.5 - mag * 0.65));

                    const shouldLabel =
                      showLabels && (isMajor || mag <= 1.6 || isSelected);

                    const twinkleDur = (3.8 + (idx % 7) * 0.65).toFixed(2);
                    const twinkleDelay = ((idx % 9) * -0.55).toFixed(2);

                    return (
                      <g
                        key={obj.id}
                        onClick={() => handleSelectObject(obj.id)}
                        className="cursor-pointer"
                      >
                        {/* Invisible wider tap target for phones */}
                        <circle cx={pt.x} cy={pt.y} r={Math.max(18, dotR + 10)} fill="transparent" />

                        {/* Soft atmospheric glow around planets, Moon, and Sun */}
                        {isMajor ? (
                          <>
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={dotR * 3.1}
                              fill={obj.color}
                              opacity={obj.type === 'sun' ? 0.24 : 0.16}
                            />
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={dotR * 1.9}
                              fill={obj.color}
                              opacity={obj.type === 'sun' ? 0.36 : 0.26}
                            />
                          </>
                        ) : null}

                        {/* Soft selection pulse ring */}
                        {isSelected ? (
                          <>
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={dotR + 16}
                              fill="none"
                              stroke="rgba(212,175,106,0.75)"
                              strokeWidth="1.6"
                              className="animate-skycast-pulse-ring"
                            />
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={dotR + 12}
                              fill="rgba(212,175,106,0.14)"
                              stroke="#D4AF6A"
                              strokeWidth="2"
                            />
                          </>
                        ) : null}

                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={dotR}
                          fill={obj.color}
                          filter={isMajor ? 'url(#planet-glow-filter)' : undefined}
                          className={
                            obj.type === 'star' && !isSelected
                              ? 'animate-skycast-soft-twinkle'
                              : undefined
                          }
                          style={
                            obj.type === 'star' && !isSelected
                              ? {
                                  animationDuration: `${twinkleDur}s`,
                                  animationDelay: `${twinkleDelay}s`,
                                }
                              : undefined
                          }
                        />
                        {shouldLabel ? (
                          <text
                            x={pt.x + dotR + 9}
                            y={pt.y + 5}
                            className={
                              isMajor || isSelected
                                ? 'fill-white text-[17px] font-sans font-semibold'
                                : 'fill-[#C8D0E4] text-[14px] font-sans font-medium'
                            }
                            style={{ paintOrder: 'stroke', stroke: '#05070B', strokeWidth: 4 }}
                          >
                            {obj.name}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                </g>

                {/* Clear N / E / S / W Horizon Markers */}
                <text
                  x={cx}
                  y={cy - radius - 16}
                  textAnchor="middle"
                  className="fill-[#D4AF6A] text-[24px] font-sans font-bold"
                >
                  N
                </text>
                <text
                  x={cx}
                  y={cy + radius + 30}
                  textAnchor="middle"
                  className="fill-[#F2F4F8] text-[24px] font-sans font-bold"
                >
                  S
                </text>
                <text
                  x={cx - radius - 22}
                  y={cy + 8}
                  textAnchor="middle"
                  className="fill-[#F2F4F8] text-[24px] font-sans font-bold"
                >
                  E
                </text>
                <text
                  x={cx + radius + 22}
                  y={cy + 8}
                  textAnchor="middle"
                  className="fill-[#F2F4F8] text-[24px] font-sans font-bold"
                >
                  W
                </text>
              </g>
            </svg>
          </div>

          {/* Time Slider directly under the map */}
          <div className="w-full max-w-[640px] mt-5 bg-[#090D16] border border-white/[0.12] rounded-2xl p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between text-sm mb-2">
                <label htmlFor="sky-hour-slider" className="font-medium text-white">
                  Slide through tonight
                </label>
                <span className="font-medium text-[#D4AF6A]">
                  {hourOffset === 0
                    ? 'Right now'
                    : hourOffset > 0
                      ? `+${hourOffset} hour${hourOffset === 1 ? '' : 's'} later`
                      : `${hourOffset} hour${hourOffset === -1 ? '' : 's'} earlier`}
                </span>
              </div>
              <input
                id="sky-hour-slider"
                type="range"
                min={-12}
                max={12}
                step={1}
                value={hourOffset}
                onChange={(e) => setHourOffset(Number(e.target.value))}
                className="w-full h-2 accent-[#D4AF6A] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-sm mb-2">
                <label htmlFor="sky-day-slider" className="text-[#C7CDE0]">
                  Change date
                </label>
                <span className="text-[#B8B3E6]">
                  {dayOffset === 0
                    ? 'Today'
                    : dayOffset > 0
                      ? `${dayOffset} day${dayOffset === 1 ? '' : 's'} ahead`
                      : `${Math.abs(dayOffset)} day${Math.abs(dayOffset) === 1 ? '' : 's'} ago`}
                </span>
              </div>
              <input
                id="sky-day-slider"
                type="range"
                min={-180}
                max={180}
                step={1}
                value={dayOffset}
                onChange={(e) => setDayOffset(Number(e.target.value))}
                className="w-full h-2 accent-[#B8B3E6] cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Short, friendly tapped object card + Sky Quest */}
        <aside className="lg:col-span-4 space-y-5">
          <SkyQuestPanel
            missions={liveMissions}
            progress={questProgress}
            celebration={celebration}
            isDaytime={isDaytime}
            onDismissCelebration={() => setCelebration(null)}
            onResetProgress={handleResetQuest}
          />
          {selectedObj ? (
            <div
              key={selectedObj.id}
              className="animate-skycast-rise-in bg-[#090D16] border border-white/[0.14] rounded-2xl overflow-hidden shadow-lg"
            >
              <div className="relative h-44 bg-[#05070B] flex items-center justify-center overflow-hidden">
                {selectedObj.type === 'moon' ? (
                  <MoonPhaseGraphic phaseAngleDeg={skyMeta.moonPhaseAngleDeg} size={132} />
                ) : (
                  <img
                    src={getObjectImageUrl(selectedObj.name, selectedObj.type)}
                    alt={selectedObj.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
                <button
                  type="button"
                  onClick={handleResetView}
                  aria-label="Close card and reset sky view"
                  className="absolute top-3 right-3 w-10 h-10 rounded-full bg-[#05070B]/80 border border-white/[0.2] flex items-center justify-center text-white hover:bg-[#05070B]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#B8B3E6]">
                    {selectedObj.type === 'star'
                      ? 'Bright star'
                      : selectedObj.type === 'moon'
                        ? `${skyMeta.moonPhaseName} · ${skyMeta.moonIlluminationPct}% lit`
                        : selectedObj.type}
                  </p>
                  <h2 className="font-serif text-4xl text-white mt-1">{selectedObj.name}</h2>
                  <p className="text-base text-[#D6DCEA] leading-relaxed mt-2">
                    {selectedObj.description}
                  </p>
                </div>

                {selectedObj.altitudeDeg < 0 ? (
                  <div className="p-3.5 rounded-xl bg-[#D4AF6A]/10 border border-[#D4AF6A]/30 text-sm text-[#F0CC83]">
                    This one is below the horizon right now. Use the time slider to see when it comes up.
                  </div>
                ) : null}

                <dl className="space-y-3 text-[15px]">
                  <div className="flex items-start gap-2.5">
                    <Compass className="w-4 h-4 text-[#D4AF6A] shrink-0 mt-1" />
                    <div>
                      <dt className="text-xs text-[#98A1B8]">How to find it</dt>
                      <dd className="text-white font-medium">
                        {describeWhereToLook(selectedObj.altitudeDeg, selectedObj.azimuthDeg)}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-[#B8B3E6] shrink-0 mt-1" />
                    <div>
                      <dt className="text-xs text-[#98A1B8]">Best time</dt>
                      <dd className="text-white">{getBestTimeForObject(selectedObj)}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Eye className="w-4 h-4 text-[#98A1B8] shrink-0 mt-1" />
                    <div>
                      <dt className="text-xs text-[#98A1B8]">Do I need a telescope?</dt>
                      <dd className="text-[#DDE2EF]">
                        {describeEquipmentNeeded(selectedObj.name, selectedObj.magnitude)}
                      </dd>
                    </div>
                  </div>
                </dl>

                {/* Collapsible technical values */}
                <div className="pt-3 border-t border-white/[0.09]">
                  <button
                    type="button"
                    onClick={() => setShowMoreDetails((prev) => !prev)}
                    className="w-full min-h-[42px] flex items-center justify-between text-sm font-medium text-[#B8B3E6] hover:text-white"
                  >
                    <span>More details</span>
                    {showMoreDetails ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {showMoreDetails ? (
                    <dl className="mt-2 pt-2 border-t border-white/[0.06] divide-y divide-white/[0.06] text-xs">
                      <div className="py-2 flex justify-between gap-4">
                        <dt className="text-[#98A1B8]">Brightness</dt>
                        <dd className="text-[#E6EAF4]">
                          {describePlainBrightness(selectedObj.magnitude)}
                          {selectedObj.magnitude !== null ? ` (mag ${selectedObj.magnitude.toFixed(2)})` : ''}
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between gap-4">
                        <dt className="text-[#98A1B8]">Height above horizon</dt>
                        <dd className="font-mono text-[#E6EAF4] tabular-nums">
                          {selectedObj.altitudeDeg.toFixed(1)}°
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between gap-4">
                        <dt className="text-[#98A1B8]">Compass angle</dt>
                        <dd className="font-mono text-[#E6EAF4] tabular-nums">
                          {Math.round(selectedObj.azimuthDeg)}° ({selectedObj.compass})
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between gap-4">
                        <dt className="text-[#98A1B8]">Constellation</dt>
                        <dd className="text-[#E6EAF4]">{selectedObj.constellation}</dd>
                      </div>
                      <div className="py-2 flex justify-between gap-4">
                        <dt className="text-[#98A1B8]">Sky coordinates</dt>
                        <dd className="font-mono text-[#C7CDE0] tabular-nums">
                          {formatRa(selectedObj.raHours)} · {formatDec(selectedObj.decDeg)}
                        </dd>
                      </div>
                    </dl>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-[#090D16] border border-white/[0.12] rounded-2xl p-6 space-y-4">
              <h2 className="font-serif text-3xl text-white">Tap any bright dot</h2>
              <p className="text-base text-[#B2B9CC] leading-relaxed">
                Pick the Moon, a planet, or a bright star on the map — or search above — to zoom right in and see how to spot it outside.
              </p>
              <div className="pt-2 space-y-2">
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#98A1B8]">
                  Quick picks above you now
                </p>
                <div className="flex flex-wrap gap-2">
                  {aboveHorizon
                    .filter((o) => o.type === 'moon' || o.type === 'planet')
                    .slice(0, 5)
                    .map((obj) => (
                      <button
                        key={obj.id}
                        type="button"
                        onClick={() => handleSelectObject(obj.id)}
                        className="min-h-[42px] px-4 rounded-full border border-white/[0.18] hover:border-[#D4AF6A] text-sm font-medium text-white transition-colors"
                      >
                        {obj.name}
                      </button>
                    ))}
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
