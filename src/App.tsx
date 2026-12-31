import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopNav } from './components/TopNav';
import { OnboardingFlow } from './components/OnboardingFlow';
import { DashboardView } from './components/DashboardView';
import { CalendarView } from './components/CalendarView';
import { EventDetailView } from './components/EventDetailView';
import { SkyMapView } from './components/SkyMapView';
import { AssistantView } from './components/AssistantView';
import { PlannerView } from './components/PlannerView';
import { BirthdaySkyView } from './components/BirthdaySkyView';
import { Space3DView } from './components/Space3DView';
import { SettingsView } from './components/SettingsView';
import { SaveSignInPrompt } from './components/SaveSignInPrompt';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  deleteEventRecord,
  deleteJournalEntry,
  fetchJournalEntries,
  fetchSavedEvents,
  fetchUserProfile,
  saveEventRecord,
  saveJournalEntry,
  upsertUserProfile,
} from './lib/firestoreStore';
import { computeSkyTonight, computeUpcomingCalculatedEvents } from './lib/astronomy';
import { sendBrowserNotification } from './lib/notifications';
import { sanitizeId } from './lib/format';
import {
  hasChosenLocation,
  isLegacyDefaultSanFrancisco,
  loadSavedManualLocation,
  saveManualLocation,
} from './lib/location';
import { LocationSearch } from './components/LocationSearch';
import { MapPin, X } from 'lucide-react';
import {
  EVENT_CATEGORY_META,
  type AiRecommendation,
  type CelestialEvent,
  type IssTelemetry,
  type JournalEntryRecord,
  type NavPage,
  type SavedEventRecord,
  type UserPreferences,
  type WeatherData,
} from './types/skycast';

const LOCAL_PREFS_KEY = 'skycast_prefs_v1';
const LOCAL_SAVED_KEY = 'skycast_saved_v1';
const LOCAL_JOURNAL_KEY = 'skycast_journal_v1';

const DEFAULT_PREFS: UserPreferences = {
  displayName: '',
  locationName: '',
  latitude: 0,
  longitude: 0,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  interests: ['Planetary observation', 'Meteor showers', 'Eclipses & alignments'],
  preferredCategories: ['solar-eclipse', 'lunar-eclipse', 'meteor-shower', 'conjunction', 'opposition'],
  explanationLevel: 'beginner',
  remindersEnabled: false,
  reminderLeadMinutes: 60,
  onboardingCompleted: false,
  viewedEventIds: [],
};

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function loadInitialPrefs(): UserPreferences {
  const stored = loadLocal<Partial<UserPreferences>>(LOCAL_PREFS_KEY, {});
  const merged: UserPreferences = { ...DEFAULT_PREFS, ...stored };
  const manualLoc = loadSavedManualLocation();

  if (manualLoc) {
    return {
      ...merged,
      locationName: manualLoc.label,
      latitude: manualLoc.latitude,
      longitude: manualLoc.longitude,
      timezone: manualLoc.timezone,
    };
  }

  // Migrate an existing real manual city from skycast_prefs_v1,
  // but ignore the old hardcoded San Francisco default so we ask instead.
  if (
    merged.locationName.trim() &&
    !isLegacyDefaultSanFrancisco(merged.locationName, merged.latitude, merged.longitude)
  ) {
    const saved = saveManualLocation({
      label: merged.locationName,
      latitude: merged.latitude,
      longitude: merged.longitude,
      timezone: merged.timezone,
    });
    return {
      ...merged,
      locationName: saved.label,
      latitude: saved.latitude,
      longitude: saved.longitude,
      timezone: saved.timezone,
    };
  }

  return {
    ...merged,
    locationName: '',
    latitude: 0,
    longitude: 0,
  };
}

function SkycastApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  const [prefs, setPrefs] = useState<UserPreferences>(loadInitialPrefs);
  const [showGlobalLocationModal, setShowGlobalLocationModal] = useState(false);
  const prefsRef = useRef<UserPreferences>(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);
  const [savedEvents, setSavedEvents] = useState<SavedEventRecord[]>(() =>
    loadLocal<SavedEventRecord[]>(LOCAL_SAVED_KEY, [])
  );
  const [journalEntries, setJournalEntries] = useState<JournalEntryRecord[]>(() =>
    loadLocal<JournalEntryRecord[]>(LOCAL_JOURNAL_KEY, [])
  );

  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [selectedEvent, setSelectedEvent] = useState<CelestialEvent | null>(null);
  const [previousPage, setPreviousPage] = useState<NavPage>('dashboard');
  const [assistantInitialPrompt, setAssistantInitialPrompt] = useState<string | null>(null);
  const [skyMapFocusId, setSkyMapFocusId] = useState<string | null>(null);
  const [keepLocalOnly, setKeepLocalOnly] = useState(false);
  const [pendingSaveAction, setPendingSaveAction] = useState<{
    label: string;
    run: (uid: string | null) => Promise<void> | void;
  } | null>(null);

  const [integrations, setIntegrations] = useState<{
    gemini: boolean;
    nasaCustomKey: boolean;
    n2yoIssPasses: boolean;
    weatherOpenMeteo: boolean;
    jplComets: boolean;
    issLivePosition: boolean;
  } | null>(null);

  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [neoEvents, setNeoEvents] = useState<CelestialEvent[]>([]);
  const [neoError, setNeoError] = useState<string | null>(null);
  const [cometEvents, setCometEvents] = useState<CelestialEvent[]>([]);
  const [cometsError, setCometsError] = useState<string | null>(null);
  const [issTelemetry, setIssTelemetry] = useState<IssTelemetry | null>(null);

  const [recommendations, setRecommendations] = useState<AiRecommendation[]>([]);
  const [recsLoading, setRecsLoading] = useState(false);
  const [recsError, setRecsError] = useState<string | null>(null);
  const autoRecsFetchedRef = useRef(false);

  // Test Firestore connectivity once on startup
  useEffect(() => {
    void testConnection();
  }, []);

  // Firebase Auth state gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const [remoteProfile, remoteSaved, remoteJournal] = await Promise.all([
            fetchUserProfile(nextUser.uid),
            fetchSavedEvents(nextUser.uid),
            fetchJournalEntries(nextUser.uid),
          ]);
          const localManual = loadSavedManualLocation();
          const currentLocal = prefsRef.current;

          if (remoteProfile) {
            const remoteHasRealLocation =
              Boolean(remoteProfile.locationName.trim()) &&
              !isLegacyDefaultSanFrancisco(
                remoteProfile.locationName,
                remoteProfile.latitude,
                remoteProfile.longitude
              );

            // NEVER let an older cloud profile overwrite a saved manual local choice!
            let resolved: UserPreferences;
            if (localManual) {
              resolved = {
                ...remoteProfile,
                locationName: localManual.label,
                latitude: localManual.latitude,
                longitude: localManual.longitude,
                timezone: localManual.timezone,
              };
              const cloudDiffers =
                remoteProfile.locationName !== localManual.label ||
                Math.abs(remoteProfile.latitude - localManual.latitude) > 0.001 ||
                Math.abs(remoteProfile.longitude - localManual.longitude) > 0.001;
              if (cloudDiffers) {
                await upsertUserProfile(nextUser.uid, resolved).catch(() => {});
              }
            } else if (remoteHasRealLocation) {
              resolved = remoteProfile;
            } else {
              resolved = {
                ...remoteProfile,
                locationName: '',
                latitude: 0,
                longitude: 0,
              };
            }

            setPrefs(resolved);
            localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(resolved));
          } else {
            const initial: UserPreferences = {
              ...currentLocal,
              displayName: currentLocal.displayName || nextUser.displayName || 'Observer',
            };
            if (hasChosenLocation(initial)) {
              await upsertUserProfile(nextUser.uid, initial).catch(() => {});
            }
            setPrefs(initial);
          }
          setSavedEvents(remoteSaved);
          setJournalEntries(remoteJournal);
        } catch {
          // FirestoreError already logged with structured context via handleFirestoreError
        }
      }
      setAuthReady(true);
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save local backups for guest mode & offline safety
  useEffect(() => {
    localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(prefs));
  }, [prefs]);

  useEffect(() => {
    if (!user) {
      localStorage.setItem(LOCAL_SAVED_KEY, JSON.stringify(savedEvents));
    }
  }, [savedEvents, user]);

  useEffect(() => {
    if (!user) {
      localStorage.setItem(LOCAL_JOURNAL_KEY, JSON.stringify(journalEntries));
    }
  }, [journalEntries, user]);

  // Fetch server health / integration status once
  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        if (d.integrations) setIntegrations(d.integrations);
      })
      .catch(() => {
        // leave null
      });
  }, []);

  const locationChosen = hasChosenLocation(prefs);

  // Fetch live weather & ISS telemetry when a real location is chosen
  useEffect(() => {
    if (!locationChosen) {
      setWeather(null);
      setWeatherLoading(false);
      return;
    }
    let cancelled = false;

    const loadWeather = async () => {
      setWeatherLoading(true);
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 11000);
      try {
        const res = await fetch(
          `/api/weather?lat=${encodeURIComponent(String(prefs.latitude))}&lon=${encodeURIComponent(
            String(prefs.longitude)
          )}&tz=${encodeURIComponent(prefs.timezone)}`,
          { signal: controller.signal }
        );
        const data = (await res.json()) as WeatherData;
        if (!cancelled) setWeather(data);
      } catch {
        if (!cancelled) {
          setWeather({
            available: false,
            source: 'Open-Meteo Weather API',
            error: 'Live weather isn’t available right now.',
          });
        }
      } finally {
        window.clearTimeout(timer);
        if (!cancelled) setWeatherLoading(false);
      }
    };

    const loadIss = async () => {
      try {
        const res = await fetch(
          `/api/iss?lat=${encodeURIComponent(String(prefs.latitude))}&lon=${encodeURIComponent(
            String(prefs.longitude)
          )}`
        );
        const data = (await res.json()) as IssTelemetry;
        if (!cancelled) setIssTelemetry(data);
      } catch {
        if (!cancelled) setIssTelemetry(null);
      }
    };

    void loadWeather();
    if (prefs.onboardingCompleted) {
      void loadIss();
    }
    return () => {
      cancelled = true;
    };
  }, [locationChosen, prefs.latitude, prefs.longitude, prefs.timezone, prefs.onboardingCompleted]);

  // Fetch NASA NeoWs asteroids & JPL Comets once after onboarding
  useEffect(() => {
    if (!prefs.onboardingCompleted) return;
    let cancelled = false;

    const loadNeo = async () => {
      try {
        const res = await fetch('/api/neo');
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data.available) {
          setNeoError(data.error || 'NASA NeoWs unavailable.');
          setNeoEvents([]);
          return;
        }
        setNeoError(null);
        const mapped: CelestialEvent[] = (data.approaches ?? []).map(
          (a: {
            id: string;
            name: string;
            dateIso: string;
            diameterMinM: number | null;
            diameterMaxM: number | null;
            missDistanceLunar: number | null;
            missDistanceKm: number | null;
            velocityKmh: number | null;
            magnitudeH: number;
            hazardous: boolean;
            jplUrl: string;
          }) => ({
            id: sanitizeId(a.id),
            name: `Asteroid ${a.name} Close Approach`,
            category: 'asteroid' as const,
            dateIso: a.dateIso,
            timePrecision: 'exact' as const,
            description: `Near-Earth asteroid ${a.name} passes Earth at approximately ${
              a.missDistanceLunar !== null ? `${a.missDistanceLunar} lunar distances` : 'unknown distance'
            }${
              a.diameterMinM && a.diameterMaxM
                ? ` with an estimated diameter of ${a.diameterMinM}–${a.diameterMaxM} m`
                : ''
            }.`,
            cause: 'Keplerian heliocentric orbit brings this near-Earth object past Earth’s orbital neighborhood.',
            visibilityStatus: 'unknown' as const,
            visibilitySummary:
              a.missDistanceLunar !== null
                ? `Miss distance ${a.missDistanceLunar} LD · Telescopic/scientific target`
                : 'Scientific tracking event',
            importance: a.hazardous || (a.missDistanceLunar ?? 999) < 5 ? ('notable' as const) : ('routine' as const),
            equipment: 'Usually far too faint for naked eye or small amateur telescopes; tracked by survey observatories.',
            guidance: 'Follow NASA/JPL CNEOS ephemeris pages if attempting astrometric imaging.',
            source: 'NASA NeoWs API (JPL)',
            externalUrl: a.jplUrl,
            imageUrl: EVENT_CATEGORY_META.asteroid.imageUrl,
            calculatedFacts: [
              {
                label: 'Miss Distance',
                value:
                  a.missDistanceLunar !== null
                    ? `${a.missDistanceLunar} LD (${(a.missDistanceKm ?? 0).toLocaleString()} km)`
                    : 'Unavailable',
              },
              {
                label: 'Estimated Diameter',
                value:
                  a.diameterMinM && a.diameterMaxM ? `${a.diameterMinM} – ${a.diameterMaxM} m` : 'Unavailable',
              },
              {
                label: 'Relative Velocity',
                value: a.velocityKmh ? `${a.velocityKmh.toLocaleString()} km/h` : 'Unavailable',
              },
              { label: 'Potentially Hazardous', value: a.hazardous ? 'Yes (PHA classification)' : 'No' },
            ],
          })
        );
        setNeoEvents(mapped);
      } catch {
        if (!cancelled) setNeoError('Could not connect to NASA NeoWs.');
      }
    };

    const loadComets = async () => {
      try {
        const res = await fetch('/api/comets');
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data.available) {
          setCometsError(data.error || 'JPL SBDB comet data unavailable.');
          setCometEvents([]);
          return;
        }
        setCometsError(null);
        const mapped: CelestialEvent[] = (data.comets ?? []).map(
          (c: {
            id: string;
            designation: string;
            name: string;
            dateIso: string;
            distanceAu: number | null;
            velocityKms: number | null;
            absoluteMagnitude: number | null;
          }) => ({
            id: sanitizeId(c.id),
            name: `Comet ${c.name}`,
            category: 'comet' as const,
            dateIso: c.dateIso,
            timePrecision: 'date' as const,
            description: `Upcoming Earth close approach for comet ${c.name}${
              c.distanceAu !== null ? ` at ${c.distanceAu} AU` : ''
            }. Actual visual brightness depends on outgassing activity near perihelion.`,
            cause: 'Eccentric solar orbit carries volatile-rich comet nucleus closer to the inner Solar System.',
            visibilityStatus: 'unknown' as const,
            visibilitySummary:
              c.distanceAu !== null ? `Closest at ${c.distanceAu} AU · Brightness varies` : 'Check ephemeris',
            importance: 'notable' as const,
            equipment: 'Typically requires binoculars or a telescope under dark skies.',
            guidance: 'Confirm current visual magnitude reports from comet observers shortly before observation.',
            source: 'NASA/JPL SBDB Close-Approach API',
            imageUrl: EVENT_CATEGORY_META.comet.imageUrl,
            calculatedFacts: [
              { label: 'Designation', value: c.designation },
              { label: 'Earth Distance', value: c.distanceAu !== null ? `${c.distanceAu} AU` : 'Unavailable' },
              { label: 'Relative Speed', value: c.velocityKms !== null ? `${c.velocityKms} km/s` : 'Unavailable' },
              {
                label: 'Total Mag (H)',
                value: c.absoluteMagnitude !== null ? c.absoluteMagnitude.toFixed(1) : 'Unavailable',
              },
            ],
          })
        );
        setCometEvents(mapped);
      } catch {
        if (!cancelled) setCometsError('Could not connect to NASA/JPL SBDB API.');
      }
    };

    void loadNeo();
    void loadComets();
    return () => {
      cancelled = true;
    };
  }, [prefs.onboardingCompleted]);

  // Real calculated Sky Tonight & Ephemeris Events
  const skyTonight = useMemo(
    () => computeSkyTonight(prefs.latitude, prefs.longitude),
    [prefs.latitude, prefs.longitude]
  );

  const calculatedEvents = useMemo(
    () => computeUpcomingCalculatedEvents(prefs.latitude, prefs.longitude),
    [prefs.latitude, prefs.longitude]
  );

  const issPassEvents = useMemo<CelestialEvent[]>(() => {
    if (!issTelemetry?.passes?.length) return [];
    return issTelemetry.passes.map((p) => ({
      id: sanitizeId(p.id),
      name: `ISS Visual Pass (max ${p.maxElevationDeg}°)`,
      category: 'iss-pass',
      dateIso: p.startUtc,
      endDateIso: p.endUtc,
      timePrecision: 'exact',
      description: `Visible overhead pass of the International Space Station lasting ${p.durationSec}s, climbing from ${p.startAzCompass} to ${p.maxElevationDeg}° (${p.maxAzCompass}) and fading toward ${p.endAzCompass}.`,
      cause: 'Sunlight reflects off the solar arrays and hull of the station while observers on Earth stand in twilight or darkness.',
      visibilityStatus: 'visible',
      visibilitySummary: `Visible · Max ${p.maxElevationDeg}° · Mag ${p.magnitude.toFixed(1)}`,
      direction: `${p.startAzCompass} → ${p.endAzCompass}`,
      altitudeDeg: p.maxElevationDeg,
      magnitude: p.magnitude,
      importance: p.maxElevationDeg >= 45 ? 'major' : 'notable',
      equipment: 'Bright and easy to follow with the naked eye.',
      guidance: 'Step outside a few minutes before start time and scan toward the starting compass horizon.',
      source: issTelemetry.passesSource ?? 'N2YO Visual Passes API',
      imageUrl: EVENT_CATEGORY_META['iss-pass'].imageUrl,
      calculatedFacts: [
        { label: 'Duration', value: `${p.durationSec} seconds` },
        { label: 'Max Elevation', value: `${p.maxElevationDeg}°` },
        { label: 'Path', value: `${p.startAzCompass} → ${p.maxAzCompass} → ${p.endAzCompass}` },
        { label: 'Magnitude', value: p.magnitude.toFixed(1) },
      ],
    }));
  }, [issTelemetry]);

  const allEvents = useMemo(() => {
    const merged = [...calculatedEvents, ...neoEvents, ...cometEvents, ...issPassEvents];
    return merged.sort((a, b) => new Date(a.dateIso).getTime() - new Date(b.dateIso).getTime());
  }, [calculatedEvents, neoEvents, cometEvents, issPassEvents]);

  const savedEventIds = useMemo(
    () => new Set(savedEvents.map((s) => s.eventId)),
    [savedEvents]
  );

  // Personalized Gemini recommendations
  const fetchRecommendations = useCallback(async () => {
    if (allEvents.length === 0) return;
    setRecsLoading(true);
    setRecsError(null);
    const controller = new AbortController();
    const timeoutTimer = window.setTimeout(() => controller.abort(), 20000);
    try {
      const candidateEvents = allEvents
        .filter((e) => new Date(e.dateIso).getTime() >= Date.now() - 24 * 3600 * 1000)
        .slice(0, 12)
        .map((e) => ({
          id: e.id,
          name: e.name,
          category: e.category,
          dateIso: e.dateIso,
          visibilityStatus: e.visibilityStatus,
        }));

      const res = await fetch('/api/ai/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          events: candidateEvents,
          preferences: {
            interests: prefs.interests.slice(0, 4),
            explanationLevel: prefs.explanationLevel,
            locationName: prefs.locationName,
          },
          weather:
            weather?.available && weather.current
              ? { available: true, cloudCover: weather.current.cloudCover }
              : { available: false },
          savedEventIds: Array.from(savedEventIds).slice(0, 10),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate recommendations.');
      }
      setRecommendations(Array.isArray(data.recommendations) ? data.recommendations : []);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setRecsError('Personalized picks took too long to load. Please try refreshing.');
      } else {
        setRecsError(
          err instanceof Error ? err.message : 'Unable to generate personalized recommendations.'
        );
      }
    } finally {
      window.clearTimeout(timeoutTimer);
      setRecsLoading(false);
    }
  }, [allEvents, prefs, weather, savedEventIds]);

  // Trigger initial recommendation fetch once after onboarding, location & health check
  useEffect(() => {
    if (
      prefs.onboardingCompleted &&
      locationChosen &&
      !autoRecsFetchedRef.current &&
      allEvents.length > 0 &&
      integrations?.gemini
    ) {
      autoRecsFetchedRef.current = true;
      void fetchRecommendations();
    }
  }, [prefs.onboardingCompleted, locationChosen, allEvents.length, integrations?.gemini, fetchRecommendations]);

  // Active browser reminder checker (runs every 60s when enabled & permission granted)
  useEffect(() => {
    if (!prefs.remindersEnabled) return;
    const timer = window.setInterval(() => {
      const nowMs = Date.now();
      for (const rec of savedEvents) {
        if (rec.reminderFired || rec.reminderMinutesBefore < 0) continue;
        const evMs = new Date(rec.eventDateIso).getTime();
        const triggerMs = evMs - rec.reminderMinutesBefore * 60 * 1000;
        if (nowMs >= triggerMs && nowMs < evMs + 30 * 60 * 1000) {
          const sent = sendBrowserNotification(
            `Upcoming: ${rec.eventName}`,
            `Scheduled in ${Math.max(0, Math.round((evMs - nowMs) / 60000))} minutes.`
          );
          if (sent) {
            void handleUpdateSavedEvent({ ...rec, reminderFired: true });
          }
        }
      }
    }, 60000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.remindersEnabled, savedEvents]);

  // Handlers
  const persistPrefs = async (next: UserPreferences) => {
    if (hasChosenLocation(next)) {
      saveManualLocation({
        label: next.locationName,
        latitude: next.latitude,
        longitude: next.longitude,
        timezone: next.timezone,
      });
    }
    setPrefs(next);
    try {
      localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    if (user && hasChosenLocation(next)) {
      try {
        await upsertUserProfile(user.uid, next);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  };

  const handleSaveLocation = (loc: {
    label: string;
    latitude: number;
    longitude: number;
    timezone: string;
  }) => {
    const saved = saveManualLocation(loc);
    const next: UserPreferences = {
      ...prefsRef.current,
      locationName: saved.label,
      latitude: saved.latitude,
      longitude: saved.longitude,
      timezone: saved.timezone,
    };
    setPrefs(next);
    try {
      localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    // Reset stale AI recommendations so they refresh for the newly chosen city
    autoRecsFetchedRef.current = false;
    setRecommendations([]);
    setRecsError(null);
    setShowGlobalLocationModal(false);
    if (user) {
      void upsertUserProfile(user.uid, next).catch(() => {});
    }
  };

  const runWithSaveGate = (
    label: string,
    action: (uid: string | null) => Promise<void> | void
  ) => {
    if (user || keepLocalOnly) {
      void action(user?.uid ?? null);
      return;
    }
    setPendingSaveAction({ label, run: action });
  };

  const executeToggleSave = async (event: CelestialEvent, uid: string | null) => {
    const safeId = sanitizeId(event.id);
    if (savedEventIds.has(safeId)) {
      setSavedEvents((prev) => prev.filter((s) => s.eventId !== safeId));
      if (uid) {
        await deleteEventRecord(uid, safeId).catch(() => {});
      }
    } else {
      const record: SavedEventRecord = {
        userId: uid ?? 'local',
        eventId: safeId,
        eventName: event.name,
        category: event.category,
        eventDateIso: event.dateIso,
        status: 'saved',
        notes: '',
        equipment: event.equipment.slice(0, 140),
        observedRating: 0,
        observedAtIso: '',
        reminderMinutesBefore: prefs.remindersEnabled ? prefs.reminderLeadMinutes : -1,
        reminderFired: false,
      };
      setSavedEvents((prev) => [record, ...prev]);
      if (uid) {
        await saveEventRecord(uid, record).catch(() => {});
      }
    }
  };

  const handleToggleSave = (event: CelestialEvent) => {
    const safeId = sanitizeId(event.id);
    if (savedEventIds.has(safeId)) {
      void executeToggleSave(event, user?.uid ?? null);
      return;
    }
    runWithSaveGate(`save "${event.name}"`, (uid) => executeToggleSave(event, uid));
  };

  const executeUpdateSavedEvent = async (record: SavedEventRecord, uid: string | null) => {
    const cleanRec: SavedEventRecord = { ...record, userId: uid ?? 'local' };
    setSavedEvents((prev) => {
      const exists = prev.some((s) => s.eventId === cleanRec.eventId);
      return exists
        ? prev.map((s) => (s.eventId === cleanRec.eventId ? cleanRec : s))
        : [cleanRec, ...prev];
    });
    if (uid) {
      await saveEventRecord(uid, cleanRec).catch(() => {});
    }
  };

  const handleUpdateSavedEvent = async (record: SavedEventRecord) => {
    await executeUpdateSavedEvent(record, user?.uid ?? null);
  };

  const handleRemoveSavedEvent = async (eventId: string) => {
    setSavedEvents((prev) => prev.filter((s) => s.eventId !== eventId));
    if (user) {
      await deleteEventRecord(user.uid, eventId).catch(() => {});
    }
  };

  const handleUpdateReminder = (event: CelestialEvent, leadMinutes: number) => {
    const buildRecord = (uid: string | null): SavedEventRecord => {
      const existing = savedEvents.find((s) => s.eventId === event.id);
      return existing
        ? { ...existing, reminderMinutesBefore: leadMinutes, reminderFired: false }
        : {
            userId: uid ?? 'local',
            eventId: sanitizeId(event.id),
            eventName: event.name,
            category: event.category,
            eventDateIso: event.dateIso,
            status: 'planned',
            notes: '',
            equipment: '',
            observedRating: 0,
            observedAtIso: '',
            reminderMinutesBefore: leadMinutes,
            reminderFired: false,
          };
    };
    if (leadMinutes < 0) {
      void executeUpdateSavedEvent(buildRecord(user?.uid ?? null), user?.uid ?? null);
      return;
    }
    runWithSaveGate(`set a reminder for "${event.name}"`, (uid) =>
      executeUpdateSavedEvent(buildRecord(uid), uid)
    );
  };

  const handleMarkObserved = (event: CelestialEvent) => {
    const buildRecord = (uid: string | null): SavedEventRecord => {
      const existing = savedEvents.find((s) => s.eventId === event.id);
      return existing
        ? {
            ...existing,
            status: existing.status === 'observed' ? 'saved' : 'observed',
            observedAtIso: existing.status === 'observed' ? '' : new Date().toISOString(),
          }
        : {
            userId: uid ?? 'local',
            eventId: sanitizeId(event.id),
            eventName: event.name,
            category: event.category,
            eventDateIso: event.dateIso,
            status: 'observed',
            notes: '',
            equipment: '',
            observedRating: 0,
            observedAtIso: new Date().toISOString(),
            reminderMinutesBefore: -1,
            reminderFired: false,
          };
    };
    runWithSaveGate(`mark "${event.name}" as seen`, (uid) =>
      executeUpdateSavedEvent(buildRecord(uid), uid)
    );
  };

  const handleSaveJournal = (entry: JournalEntryRecord) => {
    runWithSaveGate('save your journal note', async (uid) => {
      const cleanEntry = { ...entry, userId: uid ?? 'local' };
      setJournalEntries((prev) => [cleanEntry, ...prev.filter((e) => e.id !== cleanEntry.id)]);
      if (uid) {
        await saveJournalEntry(uid, cleanEntry).catch(() => {});
      }
    });
  };

  const handleDeleteJournal = async (entryId: string) => {
    setJournalEntries((prev) => prev.filter((e) => e.id !== entryId));
    if (user) {
      await deleteJournalEntry(user.uid, entryId).catch(() => {});
    }
  };

  const handleOpenEvent = (event: CelestialEvent) => {
    setPreviousPage(activePage === 'event-detail' ? previousPage : activePage);
    setSelectedEvent(event);
    setActivePage('event-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (!prefs.viewedEventIds.includes(event.id)) {
      const nextViewed = [event.id, ...prefs.viewedEventIds].slice(0, 50);
      void persistPrefs({ ...prefs, viewedEventIds: nextViewed });
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    try {
      await signOut(auth);
      setSavedEvents(loadLocal<SavedEventRecord[]>(LOCAL_SAVED_KEY, []));
      setJournalEntries(loadLocal<JournalEntryRecord[]>(LOCAL_JOURNAL_KEY, []));
    } finally {
      setAuthLoading(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#05070B] text-[#B2B9CC] flex items-center justify-center text-base">
        Loading tonight’s sky…
      </div>
    );
  }

  if (!prefs.onboardingCompleted) {
    return (
      <OnboardingFlow
        initialPrefs={prefs}
        userEmail={user?.email ?? null}
        authLoading={authLoading}
        onGoogleSignIn={handleGoogleSignIn}
        onComplete={(completed) => {
          void persistPrefs(completed);
          setActivePage('dashboard');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#05070B] text-[#F2F4F8] flex flex-col">
      <TopNav
        activePage={activePage}
        enabledPages={['dashboard', 'sky-map', 'solar-system', 'birthday-sky', 'calendar', 'assistant', 'planner']}
        currentLocationName={prefs.locationName}
        onOpenLocationPicker={() => setShowGlobalLocationModal(true)}
        onNavigate={(page) => {
          setActivePage(page);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <main className="flex-1 w-full">
        <div key={activePage} className="animate-skycast-page-in w-full">
        {activePage === 'dashboard' ? (
          <DashboardView
            key={`${prefs.locationName}:${prefs.latitude}:${prefs.longitude}`}
            prefs={prefs}
            skyTonight={skyTonight}
            weather={weather}
            weatherLoading={weatherLoading}
            geminiAvailable={integrations?.gemini !== false}
            events={allEvents}
            savedEventIds={savedEventIds}
            recommendations={recommendations}
            recsLoading={recsLoading}
            recsError={recsError}
            onRefreshRecommendations={() => void fetchRecommendations()}
            onToggleSave={(ev) => void handleToggleSave(ev)}
            onOpenEvent={handleOpenEvent}
            onOpenSkyMap={(focusObjectId) => {
              setSkyMapFocusId(focusObjectId ?? null);
              setActivePage('sky-map');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onChangeLocation={handleSaveLocation}
            onNavigate={(page) => {
              setActivePage(page);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : null}

        {activePage === 'calendar' ? (
          <CalendarView
            prefs={prefs}
            events={allEvents}
            savedEventIds={savedEventIds}
            geminiAvailable={integrations?.gemini !== false}
            recommendations={recommendations}
            recsLoading={recsLoading}
            recsError={recsError}
            onRefreshRecommendations={() => void fetchRecommendations()}
            apiStatus={{ neoError, cometsError, iss: issTelemetry }}
            onToggleSave={handleToggleSave}
            onOpenEvent={handleOpenEvent}
          />
        ) : null}

        {activePage === 'event-detail' && selectedEvent ? (
          <EventDetailView
            event={selectedEvent}
            prefs={prefs}
            weather={weather}
            savedRecord={savedEvents.find((s) => s.eventId === selectedEvent.id)}
            geminiAvailable={integrations?.gemini !== false}
            onBack={() => setActivePage(previousPage)}
            onToggleSave={handleToggleSave}
            onUpdateReminder={handleUpdateReminder}
            onMarkObserved={handleMarkObserved}
            onAskAssistant={(prompt) => {
              setAssistantInitialPrompt(prompt);
              setActivePage('assistant');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : null}

        {activePage === 'sky-map' ? (
          <SkyMapView
            prefs={prefs}
            initialFocusId={skyMapFocusId}
            onConsumeInitialFocus={() => setSkyMapFocusId(null)}
            geminiAvailable={integrations?.gemini !== false}
            onOpen3DSky={(focusId) => {
              setSkyMapFocusId(focusId ?? null);
              setActivePage('solar-system');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : null}

        {activePage === 'assistant' ? (
          <AssistantView
            prefs={prefs}
            skyTonight={skyTonight}
            weather={weather}
            events={allEvents}
            savedEventIds={savedEventIds}
            initialPrompt={assistantInitialPrompt}
            onConsumeInitialPrompt={() => setAssistantInitialPrompt(null)}
          />
        ) : null}

        {activePage === 'planner' ? (
          <PlannerView
            prefs={prefs}
            events={allEvents}
            savedEvents={savedEvents}
            journalEntries={journalEntries}
            onOpenEvent={handleOpenEvent}
            onUpdateSavedEvent={(r) => void handleUpdateSavedEvent(r)}
            onRemoveSavedEvent={(id) => void handleRemoveSavedEvent(id)}
            onSaveJournalEntry={(e) => void handleSaveJournal(e)}
            onDeleteJournalEntry={(id) => void handleDeleteJournal(id)}
          />
        ) : null}

        {activePage === 'solar-system' ? (
          <Space3DView
            prefs={prefs}
            initialMode="sky"
            initialFocusId={skyMapFocusId}
            onConsumeInitialFocus={() => setSkyMapFocusId(null)}
            onAskAssistant={(prompt) => {
              setAssistantInitialPrompt(prompt);
              setActivePage('assistant');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : null}

        {activePage === 'birthday-sky' ? (
          <BirthdaySkyView
            prefs={prefs}
            geminiAvailable={integrations?.gemini !== false}
          />
        ) : null}

        {activePage === 'settings' ? (
          <SettingsView
            prefs={prefs}
            userEmail={user?.email ?? null}
            authLoading={authLoading}
            integrations={integrations}
            onSavePrefs={persistPrefs}
            onChangeLocation={handleSaveLocation}
            onGoogleSignIn={handleGoogleSignIn}
            onSignOut={handleSignOut}
            onResetOnboarding={() =>
              void persistPrefs({ ...prefs, onboardingCompleted: false })
            }
          />
        ) : null}
        </div>
      </main>

      <footer className="border-t border-white/[0.06] py-8 pb-28 md:pb-8 px-6 md:px-10">
        <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#8E96AC]">
          <span className="tracking-[0.22em] text-[#C4CBE0] font-medium">SKYCAST</span>
          <span>Live data from Open-Meteo, NASA/JPL & astronomy-engine</span>
        </div>
      </footer>

      {/* Prompt for a city whenever no location is chosen, or when Change location is clicked */}
      {!locationChosen || showGlobalLocationModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={locationChosen ? 'Change location' : 'Choose your city'}
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5"
        >
          <div className="w-full max-w-xl bg-[#090D16] border border-white/[0.16] rounded-2xl p-6 md:p-8 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#D4AF6A] inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  {locationChosen ? 'Change location' : 'Location needed'}
                </p>
                <h2 className="font-serif text-3xl text-white">
                  {locationChosen ? 'Update your city' : 'Choose your city'}
                </h2>
                <p className="text-sm text-[#B2B9CC] leading-relaxed">
                  {locationChosen
                    ? 'Your saved city updates Tonight, Sky Map, 3D Sky, Calendar, weather, Plan my night, and Ask AI — even without signing in.'
                    : 'Search for your city (or use your device location) so SKYCAST shows the real sky above you instead of a default city.'}
                </p>
              </div>
              {locationChosen ? (
                <button
                  type="button"
                  aria-label="Close location picker"
                  onClick={() => setShowGlobalLocationModal(false)}
                  className="w-9 h-9 rounded-full border border-white/[0.18] flex items-center justify-center text-[#C7D0E4] hover:text-white hover:border-[#D4AF6A] shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : null}
            </div>

            <LocationSearch
              autoFocus
              currentLocationName={prefs.locationName}
              onSelect={handleSaveLocation}
            />
          </div>
        </div>
      ) : null}

      {pendingSaveAction ? (
        <SaveSignInPrompt
          actionLabel={pendingSaveAction.label}
          onGoogleSignIn={async () => {
            const cred = await signInWithPopup(auth, googleProvider);
            // Ensure /users/{uid} exists before writing savedEvents/journalEntries (required by firestore.rules)
            if (hasChosenLocation(prefsRef.current)) {
              await upsertUserProfile(cred.user.uid, {
                ...prefsRef.current,
                displayName: prefsRef.current.displayName || cred.user.displayName || 'Observer',
              }).catch(() => {});
            }
            const action = pendingSaveAction;
            setPendingSaveAction(null);
            await action.run(cred.user.uid);
          }}
          onContinueLocal={() => {
            setKeepLocalOnly(true);
            const action = pendingSaveAction;
            setPendingSaveAction(null);
            void action.run(null);
          }}
          onCancel={() => setPendingSaveAction(null)}
        />
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SkycastApp />
    </ErrorBoundary>
  );
}
