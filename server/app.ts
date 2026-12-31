import express from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const FAST_AI_MODEL = 'gemini-3.5-flash-lite';
const FAST_THINKING_LEVEL = 'minimal' as const;

let cachedAiClient: GoogleGenAI | null = null;
let cachedAiKey = '';

// Shared Gemini client (server-side only — never exposed to browser; reused across requests)
export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    cachedAiClient = null;
    cachedAiKey = '';
    return null;
  }
  if (cachedAiClient && cachedAiKey === apiKey) {
    return cachedAiClient;
  }
  cachedAiClient = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedAiKey = apiKey;
  return cachedAiClient;
}

// Simple in-memory TTL cache for external API responses
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const apiCache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = apiCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    apiCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T, ttlMs: number): void {
  if (apiCache.size > 200) {
    const firstKey = apiCache.keys().next().value;
    if (firstKey) apiCache.delete(firstKey);
  }
  apiCache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

function parseFiniteNumber(value: unknown, min: number, max: number): number | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 9000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SKYCAST-Astronomy-Companion/1.0',
      },
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      const err = new Error(`Upstream HTTP ${response.status}: ${text.slice(0, 200)}`);
      (err as Error & { status?: number }).status = response.status;
      throw err;
    }
    return await response.json();
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      const timeoutErr = new Error('The external data service took too long to respond.');
      (timeoutErr as Error & { status?: number }).status = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs = 30000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('AI_TIMEOUT');
          (err as Error & { status?: number }).status = 504;
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Strict system prompt builder shared by all SKYCAST Gemini endpoints
export function buildAstronomySystemInstruction(
  level: string,
  contextSummary: string,
  extraRules: string[] = []
): string {
  const levelGuide =
    level === 'advanced'
      ? 'Use precise astronomical terminology (right ascension, declination, elongation, apparent magnitude, optical seeing) suited for experienced amateur astronomers, while still explaining clearly.'
      : level === 'intermediate'
        ? 'Balance clear plain language with helpful observing details such as approximate height above the horizon, compass direction, and binocular or small-telescope tips.'
        : 'Use warm, simple, everyday language for someone who knows nothing about astronomy. Keep sentences short and avoid jargon like ephemeris, magnitude, right ascension, declination, altitude degrees, or azimuth — say "low in the west", "very bright", or "no telescope needed".';

  return [
    'You are SKYCAST, a friendly, safety-conscious stargazing guide.',
    levelGuide,
    'Mandatory rules:',
    '1. ONLY use the supplied verified context data for current sky facts (weather, clouds, temperature, moon phase, sunrise/sunset, moonrise/moonset, visible planets, stars, or event dates/times). NEVER guess or invent missing sky facts.',
    '2. If any requested data is missing or marked unavailable in the context, state plainly that the data is unavailable right now instead of making it up.',
    '3. Politely decline unrelated questions (anything outside astronomy, stargazing, night sky viewing, planets, stars, eclipses, weather for viewing, binoculars/telescopes, or space science) in one brief, friendly sentence and invite an astronomy question.',
    '4. Safety rule: Whenever the Sun, daytime sky viewing, solar eclipses, or pointing binoculars/telescopes near the Sun are mentioned, ALWAYS warn clearly NEVER to look directly at the Sun without certified solar protection (ISO 12312-2 eclipse glasses or a proper solar filter on the front of optics — never regular sunglasses).',
    '5. Keep answers short, direct, and easy to read on a phone screen (2–4 brief sentences unless asked for more).',
    ...extraRules,
    '',
    'Verified current sky context (JSON):',
    contextSummary.slice(0, 3500),
  ].join('\n');
}

function formatGeminiError(err: unknown, fallbackMessage: string): { status: number; body: { error: string } } {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'AI_TIMEOUT') {
    return {
      status: 504,
      body: { error: 'Ask AI took too long to respond. Please try again in a moment.' },
    };
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    return {
      status: 502,
      body: { error: 'The AI service key was rejected on the server. Please check GEMINI_API_KEY.' },
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      body: { error: 'Too many requests right now. Please wait a few seconds and try again.' },
    };
  }
  return {
    status: 502,
    body: { error: fallbackMessage },
  };
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers for API responses
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Health check & integration readiness (never exposes secrets)
  app.get('/api/health', (_req: Request, res: Response) => {
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const nasaKey = process.env.NASA_API_KEY?.trim();
    const n2yoKey = process.env.N2YO_API_KEY?.trim();
    res.json({
      ok: true,
      integrations: {
        gemini: Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY'),
        nasaCustomKey: Boolean(nasaKey),
        n2yoIssPasses: Boolean(n2yoKey),
        weatherOpenMeteo: true,
        jplComets: true,
        issLivePosition: true,
      },
    });
  });

  // Geocoding via Open-Meteo (free, no key required)
  app.get('/api/geocode', async (req: Request, res: Response) => {
    const q = clampString(req.query.q, 80);
    if (q.length < 2) {
      res.status(400).json({ results: [], error: 'Please type at least 2 letters of a city name.' });
      return;
    }

    const cacheKey = `geo:${q.toLowerCase()}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
      const raw = (await fetchJsonWithTimeout(url, 8000)) as {
        results?: Array<{
          id: number;
          name: string;
          admin1?: string;
          country?: string;
          latitude: number;
          longitude: number;
          timezone?: string;
        }>;
      };

      const results = (raw.results ?? []).map((item) => ({
        id: item.id,
        name: item.name,
        region: item.admin1 ?? '',
        country: item.country ?? '',
        label: [item.name, item.admin1, item.country].filter(Boolean).join(', '),
        latitude: item.latitude,
        longitude: item.longitude,
        timezone: item.timezone ?? 'UTC',
      }));

      const payload = { results, source: 'Open-Meteo Geocoding API' };
      setCached(cacheKey, payload, 1000 * 60 * 60 * 6);
      res.json(payload);
    } catch (err) {
      const status = (err as Error & { status?: number }).status === 504 ? 504 : 502;
      res.status(status).json({
        results: [],
        error:
          status === 504
            ? 'City search timed out. Please try again.'
            : 'City search is temporarily unavailable. Please try again shortly.',
      });
    }
  });

  // Live weather & astronomical cloud cover via Open-Meteo (free, no key required)
  app.get('/api/weather', async (req: Request, res: Response) => {
    const lat = parseFiniteNumber(req.query.lat, -90, 90);
    const lon = parseFiniteNumber(req.query.lon, -180, 180);
    const tz = clampString(req.query.tz, 64) || 'auto';

    if (lat === null || lon === null) {
      res.status(400).json({ available: false, error: 'Valid latitude and longitude are required.' });
      return;
    }

    const cacheKey = `wx:${lat.toFixed(2)}:${lon.toFixed(2)}:${tz}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const params = new URLSearchParams({
        latitude: lat.toFixed(4),
        longitude: lon.toFixed(4),
        timezone: tz,
        current:
          'temperature_2m,relative_humidity_2m,apparent_temperature,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,weather_code,is_day,precipitation',
        hourly: 'cloud_cover,visibility,temperature_2m,relative_humidity_2m,precipitation_probability',
        forecast_days: '2',
      });

      const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
      const raw = (await fetchJsonWithTimeout(url, 8500)) as {
        timezone?: string;
        current?: {
          time: string;
          temperature_2m: number;
          relative_humidity_2m: number;
          apparent_temperature: number;
          cloud_cover: number;
          cloud_cover_low: number;
          cloud_cover_mid: number;
          cloud_cover_high: number;
          wind_speed_10m: number;
          weather_code: number;
          is_day: number;
          precipitation: number;
        };
        hourly?: {
          time: string[];
          cloud_cover: number[];
          visibility: number[];
          temperature_2m: number[];
          relative_humidity_2m: number[];
          precipitation_probability: number[];
        };
      };

      const current = raw.current;
      if (!current) {
        throw new Error('Weather response missing current conditions.');
      }

      const hourlyTimes = raw.hourly?.time ?? [];
      const currentTimePrefix = current.time.slice(0, 13);
      const startIdx = Math.max(
        0,
        hourlyTimes.findIndex((t) => t.startsWith(currentTimePrefix))
      );

      const hourly = hourlyTimes.slice(startIdx, startIdx + 24).map((time, offset) => {
        const idx = startIdx + offset;
        return {
          time,
          cloudCover: raw.hourly?.cloud_cover?.[idx] ?? null,
          visibilityKm:
            typeof raw.hourly?.visibility?.[idx] === 'number'
              ? Number((raw.hourly.visibility[idx] / 1000).toFixed(1))
              : null,
          temperatureC: raw.hourly?.temperature_2m?.[idx] ?? null,
          humidity: raw.hourly?.relative_humidity_2m?.[idx] ?? null,
          precipitationProbability: raw.hourly?.precipitation_probability?.[idx] ?? null,
        };
      });

      const payload = {
        available: true,
        source: 'Open-Meteo Weather API',
        fetchedAt: new Date().toISOString(),
        timezone: raw.timezone ?? tz,
        current: {
          time: current.time,
          temperatureC: current.temperature_2m,
          apparentTemperatureC: current.apparent_temperature,
          humidity: current.relative_humidity_2m,
          cloudCover: current.cloud_cover,
          cloudCoverLow: current.cloud_cover_low,
          cloudCoverMid: current.cloud_cover_mid,
          cloudCoverHigh: current.cloud_cover_high,
          windSpeedKmh: current.wind_speed_10m,
          weatherCode: current.weather_code,
          isDay: current.is_day === 1,
          precipitationMm: current.precipitation,
          visibilityKm: hourly[0]?.visibilityKm ?? null,
        },
        hourly,
      };

      setCached(cacheKey, payload, 1000 * 60 * 10);
      res.json(payload);
    } catch {
      res.status(502).json({
        available: false,
        source: 'Open-Meteo Weather API',
        error: 'Live weather and cloud-cover data could not be retrieved right now.',
      });
    }
  });

  // NASA NeoWs Asteroid Close Approaches
  app.get('/api/neo', async (req: Request, res: Response) => {
    const now = new Date();
    const defaultStart = now.toISOString().slice(0, 10);
    const endObj = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000);
    const defaultEnd = endObj.toISOString().slice(0, 10);

    const start = clampString(req.query.start, 10) || defaultStart;
    const end = clampString(req.query.end, 10) || defaultEnd;

    if (!isValidIsoDate(start) || !isValidIsoDate(end)) {
      res.status(400).json({ available: false, error: 'Dates must be formatted as YYYY-MM-DD.' });
      return;
    }

    const cacheKey = `neo:${start}:${end}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const apiKey = process.env.NASA_API_KEY?.trim() || 'DEMO_KEY';
    try {
      const url = `https://api.nasa.gov/neo/rest/v1/feed?start_date=${encodeURIComponent(start)}&end_date=${encodeURIComponent(end)}&api_key=${encodeURIComponent(apiKey)}`;
      const raw = (await fetchJsonWithTimeout(url, 9500)) as {
        near_earth_objects?: Record<
          string,
          Array<{
            id: string;
            name: string;
            nasa_jpl_url: string;
            absolute_magnitude_h: number;
            is_potentially_hazardous_asteroid: boolean;
            estimated_diameter?: {
              meters?: {
                estimated_diameter_min: number;
                estimated_diameter_max: number;
              };
            };
            close_approach_data?: Array<{
              epoch_date_close_approach: number;
              relative_velocity?: { kilometers_per_hour?: string };
              miss_distance?: { lunar?: string; kilometers?: string };
            }>;
          }>
        >;
      };

      const items: Array<{
        id: string;
        name: string;
        dateIso: string;
        epochMs: number;
        diameterMinM: number | null;
        diameterMaxM: number | null;
        missDistanceLunar: number | null;
        missDistanceKm: number | null;
        velocityKmh: number | null;
        magnitudeH: number;
        hazardous: boolean;
        jplUrl: string;
      }> = [];

      const byDate = raw.near_earth_objects ?? {};
      for (const dateKey of Object.keys(byDate).sort()) {
        for (const neo of byDate[dateKey]) {
          const approach = neo.close_approach_data?.[0];
          if (!approach) continue;
          items.push({
            id: `neo-${neo.id}`,
            name: neo.name.replace(/^\(|\)$/g, ''),
            dateIso: new Date(approach.epoch_date_close_approach).toISOString(),
            epochMs: approach.epoch_date_close_approach,
            diameterMinM: neo.estimated_diameter?.meters?.estimated_diameter_min
              ? Math.round(neo.estimated_diameter.meters.estimated_diameter_min)
              : null,
            diameterMaxM: neo.estimated_diameter?.meters?.estimated_diameter_max
              ? Math.round(neo.estimated_diameter.meters.estimated_diameter_max)
              : null,
            missDistanceLunar: approach.miss_distance?.lunar
              ? Number(Number(approach.miss_distance.lunar).toFixed(2))
              : null,
            missDistanceKm: approach.miss_distance?.kilometers
              ? Math.round(Number(approach.miss_distance.kilometers))
              : null,
            velocityKmh: approach.relative_velocity?.kilometers_per_hour
              ? Math.round(Number(approach.relative_velocity.kilometers_per_hour))
              : null,
            magnitudeH: neo.absolute_magnitude_h,
            hazardous: Boolean(neo.is_potentially_hazardous_asteroid),
            jplUrl: neo.nasa_jpl_url,
          });
        }
      }

      items.sort((a, b) => (a.missDistanceLunar ?? 9999) - (b.missDistanceLunar ?? 9999));

      const payload = {
        available: true,
        source: 'NASA NeoWs API (JPL)',
        usingDemoKey: apiKey === 'DEMO_KEY',
        fetchedAt: new Date().toISOString(),
        approaches: items.slice(0, 12),
      };

      setCached(cacheKey, payload, 1000 * 60 * 60 * 2);
      res.json(payload);
    } catch (err) {
      const status = (err as Error & { status?: number }).status;
      res.status(status === 429 ? 429 : 502).json({
        available: false,
        source: 'NASA NeoWs API (JPL)',
        rateLimited: status === 429,
        error:
          status === 429
            ? 'NASA public limit reached. Try again later or add NASA_API_KEY on the server.'
            : 'Asteroid close-approach data could not be loaded right now.',
        approaches: [],
      });
    }
  });

  // NASA/JPL Small-Body Database Close-Approach API for Comets (public, no key required)
  app.get('/api/comets', async (_req: Request, res: Response) => {
    const cacheKey = 'jpl:comets';
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const nowIso = new Date().toISOString().slice(0, 10);
      const maxDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const url = `https://ssd-api.jpl.nasa.gov/cad.api?body=Earth&kind=c&date-min=${nowIso}&date-max=${maxDate}&dist-max=3.0&sort=date&fullname=true`;
      const raw = (await fetchJsonWithTimeout(url, 9500)) as {
        fields?: string[];
        data?: string[][];
      };

      const fields = raw.fields ?? [];
      const idx = (name: string) => fields.indexOf(name);
      const comets = (raw.data ?? []).slice(0, 12).map((row, i) => {
        const des = row[idx('des')] ?? `comet-${i}`;
        const fullname = (row[idx('fullname')] ?? des).trim();
        const cd = row[idx('cd')] ?? '';
        const distAu = row[idx('dist')] ? Number(Number(row[idx('dist')]).toFixed(3)) : null;
        const vRel = row[idx('v_rel')] ? Number(Number(row[idx('v_rel')]).toFixed(2)) : null;
        const hMag = row[idx('h')] ? Number(row[idx('h')]) : null;

        const parsedDate = Date.parse(cd.replace(/-/g, ' ') + ' UTC');
        const dateIso = Number.isFinite(parsedDate)
          ? new Date(parsedDate).toISOString()
          : new Date().toISOString();

        return {
          id: `comet-${des.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
          designation: des,
          name: fullname,
          dateIso,
          dateLabel: cd,
          distanceAu: distAu,
          velocityKms: vRel,
          absoluteMagnitude: hMag,
        };
      });

      const payload = {
        available: true,
        source: 'NASA/JPL SBDB Close-Approach API',
        fetchedAt: new Date().toISOString(),
        comets,
      };

      setCached(cacheKey, payload, 1000 * 60 * 60 * 6);
      res.json(payload);
    } catch {
      res.status(502).json({
        available: false,
        source: 'NASA/JPL SBDB Close-Approach API',
        error: 'Comet data could not be loaded right now.',
        comets: [],
      });
    }
  });

  // ISS Live Position + Optional N2YO visual passes
  app.get('/api/iss', async (req: Request, res: Response) => {
    const lat = parseFiniteNumber(req.query.lat, -90, 90);
    const lon = parseFiniteNumber(req.query.lon, -180, 180);
    const n2yoKey = process.env.N2YO_API_KEY?.trim();

    type IssPosition = {
      latitude: number;
      longitude: number;
      altitudeKm: number;
      velocityKmh: number;
      visibility: string;
      timestamp: string;
    };
    let livePosition: IssPosition | null = null;
    let positionError: string | null = null;

    try {
      const posCacheKey = 'iss:pos';
      let posData = getCached<IssPosition>(posCacheKey);
      if (!posData) {
        const raw = (await fetchJsonWithTimeout('https://api.wheretheiss.at/v1/satellites/25544', 7000)) as {
          latitude: number;
          longitude: number;
          altitude: number;
          velocity: number;
          visibility: string;
          timestamp: number;
        };
        posData = {
          latitude: Number(raw.latitude.toFixed(3)),
          longitude: Number(raw.longitude.toFixed(3)),
          altitudeKm: Number(raw.altitude.toFixed(1)),
          velocityKmh: Math.round(raw.velocity),
          visibility: raw.visibility,
          timestamp: new Date(raw.timestamp * 1000).toISOString(),
        };
        setCached(posCacheKey, posData, 1000 * 30);
      }
      livePosition = posData;
    } catch {
      positionError = 'Live space station location is unavailable right now.';
    }

    let passes: Array<{
      id: string;
      startUtc: string;
      endUtc: string;
      durationSec: number;
      maxElevationDeg: number;
      startAzCompass: string;
      maxAzCompass: string;
      endAzCompass: string;
      magnitude: number;
    }> = [];
    let passesError: string | null = null;

    if (n2yoKey && lat !== null && lon !== null) {
      const passCacheKey = `iss:passes:${lat.toFixed(1)}:${lon.toFixed(1)}`;
      const cachedPasses = getCached<typeof passes>(passCacheKey);
      if (cachedPasses) {
        passes = cachedPasses;
      } else {
        try {
          const url = `https://api.n2yo.com/rest/v1/satellite/visualpasses/25544/${lat.toFixed(4)}/${lon.toFixed(4)}/0/7/120/?apiKey=${encodeURIComponent(n2yoKey)}`;
          const raw = (await fetchJsonWithTimeout(url, 8500)) as {
            passes?: Array<{
              startUTC: number;
              endUTC: number;
              duration: number;
              maxEl: number;
              startAzCompass: string;
              maxAzCompass: string;
              endAzCompass: string;
              mag: number;
            }>;
          };
          passes = (raw.passes ?? []).slice(0, 8).map((p, i) => ({
            id: `iss-pass-${p.startUTC}-${i}`,
            startUtc: new Date(p.startUTC * 1000).toISOString(),
            endUtc: new Date(p.endUTC * 1000).toISOString(),
            durationSec: p.duration,
            maxElevationDeg: p.maxEl,
            startAzCompass: p.startAzCompass,
            maxAzCompass: p.maxAzCompass,
            endAzCompass: p.endAzCompass,
            magnitude: p.mag,
          }));
          setCached(passCacheKey, passes, 1000 * 60 * 30);
        } catch {
          passesError = 'Space station flyover times could not be loaded right now.';
        }
      }
    }

    res.json({
      livePosition,
      positionSource: 'WhereTheISS.at API',
      positionError,
      passesConfigured: Boolean(n2yoKey),
      passesSource: n2yoKey ? 'N2YO Visual Passes API' : null,
      passes,
      passesError,
    });
  });

  // NASA APOD (Astronomy Picture of the Day — text metadata)
  app.get('/api/apod', async (_req: Request, res: Response) => {
    const cacheKey = 'nasa:apod';
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const apiKey = process.env.NASA_API_KEY?.trim() || 'DEMO_KEY';
    try {
      const url = `https://api.nasa.gov/planetary/apod?api_key=${encodeURIComponent(apiKey)}`;
      const raw = (await fetchJsonWithTimeout(url, 8000)) as {
        title: string;
        explanation: string;
        date: string;
        copyright?: string;
        media_type: string;
      };
      const payload = {
        available: true,
        source: 'NASA APOD API',
        title: raw.title,
        explanation: raw.explanation,
        date: raw.date,
        copyright: raw.copyright ?? 'NASA / Public Domain',
        mediaType: raw.media_type,
      };
      setCached(cacheKey, payload, 1000 * 60 * 60 * 6);
      res.json(payload);
    } catch {
      res.json({
        available: false,
        source: 'NASA APOD API',
        error: 'NASA Astronomy Picture of the Day is temporarily unavailable.',
      });
    }
  });

  // Deterministic quick plan built strictly from supplied real data when AI fails or takes > 15s
  function buildQuickNightPlan(params: {
    locationName: string;
    weather: { available?: boolean; cloudCoverPct?: number | null; temperatureC?: number | null; note?: string };
    moon: { phaseName: string; illuminationPct: number; sunsetLocal?: string | null; moonsetLocal?: string | null; moonriseLocal?: string | null };
    visibleObjects: Array<{ name: string; type?: string; whereToLook: string; bestTime?: string }>;
    equipment: 'eyes' | 'binoculars' | 'telescope';
  }) {
    const { locationName, weather, moon, visibleObjects, equipment } = params;
    const clouds = typeof weather.cloudCoverPct === 'number' ? Math.round(weather.cloudCoverPct) : null;
    const temp = typeof weather.temperatureC === 'number' ? Math.round(weather.temperatureC) : null;

    let verdict = 'Quick plan from tonight’s sky data';
    if (weather.available && clouds !== null) {
      if (clouds <= 25) verdict = `Clear skies likely in ${locationName}`;
      else if (clouds <= 60) verdict = `Partly cloudy tonight in ${locationName}`;
      else verdict = `Cloudy skies expected in ${locationName}`;
    } else {
      verdict = `Live weather unavailable for ${locationName}`;
    }

    const bestWindow = moon.sunsetLocal
      ? `After ${moon.sunsetLocal}`
      : 'Once the sky is fully dark tonight';

    const weatherLine =
      weather.available && clouds !== null
        ? `Cloud cover is currently ${clouds}%${temp !== null ? ` at ${temp}°C` : ''}.`
        : 'Cloud cover could not be confirmed right now, so step out and check the sky first.';

    const equipTip =
      equipment === 'telescope'
        ? 'Start at your lowest-power eyepiece to center it before zooming in.'
        : equipment === 'binoculars'
          ? 'Brace your elbows or rest against a wall to keep binoculars steady.'
          : 'No gear needed — just let your eyes adjust to the dark for a few minutes.';

    const stops = visibleObjects.slice(0, 3).map((obj) => ({
      name: obj.name,
      bestTime: obj.bestTime || bestWindow,
      whereToLook: obj.whereToLook || 'Check the Sky Map for its exact direction',
      tip:
        obj.name.toLowerCase().includes('moon')
          ? `Currently ${moon.phaseName} (${moon.illuminationPct}% lit). ${equipTip}`
          : equipTip,
    }));

    const whatToBring = [
      equipment === 'telescope' ? 'Telescope & low-power eyepiece' : equipment === 'binoculars' ? 'Binoculars & strap' : 'Warm jacket or blanket',
      'Dim red flashlight or low-brightness phone',
      temp !== null && temp <= 12 ? 'Extra warm layers' : 'Light layer & water',
    ];

    return {
      verdict,
      bestWindow,
      summary: `${weatherLine} The Moon is a ${moon.phaseName} (${moon.illuminationPct}% lit).`,
      stops,
      whatToBring,
      safetyNote:
        'Give your eyes 10–15 minutes to adjust to darkness, dress for the temperature, and never look directly at the Sun without certified ISO 12312-2 solar protection.',
    };
  }

  // 1. Gemini AI "Plan my night" viewing plan (fast gemini-3.5-flash-lite + 15s fallback)
  app.post('/api/ai/plan-night', async (req: Request, res: Response) => {
    const startMs = Date.now();
    const level = ['beginner', 'intermediate', 'advanced'].includes(req.body?.explanationLevel)
      ? req.body.explanationLevel
      : 'beginner';
    const equipment: 'eyes' | 'binoculars' | 'telescope' = ['eyes', 'binoculars', 'telescope'].includes(
      req.body?.equipment
    )
      ? req.body.equipment
      : 'eyes';

    // Accept lean payload (location name, weather, moon, visibleObjects) and stay compatible with older callers
    const rawLocation = req.body?.location;
    const locationName =
      typeof rawLocation === 'string'
        ? clampString(rawLocation, 120)
        : rawLocation && typeof rawLocation === 'object'
          ? clampString(rawLocation.name, 120)
          : '';

    const rawWeather = req.body?.weather && typeof req.body.weather === 'object' ? req.body.weather : {};
    const weather = {
      available: Boolean(rawWeather.available),
      cloudCoverPct:
        typeof rawWeather.cloudCoverPct === 'number'
          ? rawWeather.cloudCoverPct
          : typeof rawWeather.cloudCover === 'number'
            ? rawWeather.cloudCover
            : null,
      temperatureC: typeof rawWeather.temperatureC === 'number' ? rawWeather.temperatureC : null,
      note: typeof rawWeather.note === 'string' ? clampString(rawWeather.note, 140) : undefined,
    };

    const rawMoon =
      req.body?.moon && typeof req.body.moon === 'object'
        ? req.body.moon
        : req.body?.skyTonight && typeof req.body.skyTonight === 'object'
          ? req.body.skyTonight
          : null;

    if (!locationName || !rawMoon || typeof rawMoon.moonPhaseName !== 'string' && typeof rawMoon.phaseName !== 'string') {
      res.status(400).json({ error: 'Location and current moon data are required to plan your night.' });
      return;
    }

    const moon = {
      phaseName: clampString(rawMoon.phaseName ?? rawMoon.moonPhaseName, 50),
      illuminationPct: Math.round(
        Number.isFinite(Number(rawMoon.illuminationPct ?? rawMoon.moonIlluminationPct))
          ? Number(rawMoon.illuminationPct ?? rawMoon.moonIlluminationPct)
          : 0
      ),
      sunsetLocal: typeof rawMoon.sunsetLocal === 'string' ? clampString(rawMoon.sunsetLocal, 24) : null,
      moonriseLocal: typeof rawMoon.moonriseLocal === 'string' ? clampString(rawMoon.moonriseLocal, 24) : null,
      moonsetLocal: typeof rawMoon.moonsetLocal === 'string' ? clampString(rawMoon.moonsetLocal, 24) : null,
    };

    let visibleObjects: Array<{ name: string; type?: string; whereToLook: string; bestTime?: string }> = [];
    if (Array.isArray(req.body?.visibleObjects)) {
      visibleObjects = req.body.visibleObjects
        .slice(0, 6)
        .filter((o: unknown): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
        .map((o: Record<string, unknown>) => ({
          name: clampString(o.name, 48),
          type: typeof o.type === 'string' ? clampString(o.type, 20) : undefined,
          whereToLook: clampString(o.whereToLook, 64),
          bestTime: typeof o.bestTime === 'string' ? clampString(o.bestTime, 40) : undefined,
        }))
        .filter((o: { name: string; whereToLook: string }) => Boolean(o.name));
    } else if (req.body?.skyTonight && typeof req.body.skyTonight === 'object') {
      const legacyPlanets = Array.isArray(req.body.skyTonight.planets) ? req.body.skyTonight.planets : [];
      const legacyStars = Array.isArray(req.body.visibleStars) ? req.body.visibleStars : [];
      visibleObjects = [
        ...legacyPlanets
          .filter((p: { isUpNow?: boolean }) => p?.isUpNow)
          .slice(0, 3)
          .map((p: { name?: string; whereToLook?: string; setLocal?: string | null }) => ({
            name: clampString(p.name, 40),
            type: 'planet',
            whereToLook: clampString(p.whereToLook, 60),
            bestTime: p.setLocal ? `Until ${clampString(p.setLocal, 20)}` : 'Tonight',
          })),
        ...legacyStars.slice(0, 2).map((s: { name?: string; whereToLook?: string }) => ({
          name: clampString(s.name, 40),
          type: 'star',
          whereToLook: clampString(s.whereToLook, 60),
          bestTime: 'After dark',
        })),
      ];
    }

    const buildFallback = (reason: 'timeout' | 'unavailable', errorMsg: string) => {
      const elapsedMs = Date.now() - startMs;
      console.info(`[plan-night] fallback (${reason}) after ${elapsedMs}ms: ${errorMsg}`);
      return {
        plan: buildQuickNightPlan({
          locationName,
          weather,
          moon,
          visibleObjects,
          equipment,
        }),
        source: 'fallback' as const,
        reason,
        error: errorMsg,
        elapsedMs,
      };
    };

    const ai = getGeminiClient();
    if (!ai) {
      res.json(buildFallback('unavailable', 'GEMINI_API_KEY is not configured on the server.'));
      return;
    }

    const equipmentDescription =
      equipment === 'telescope'
        ? 'a backyard telescope'
        : equipment === 'binoculars'
          ? 'binoculars'
          : 'naked eyes only';

    const compactContext = {
      location: locationName,
      weather,
      moon,
      visibleObjects,
      experienceLevel: level,
      equipment: equipmentDescription,
    };

      const compactContextJson = JSON.stringify(compactContext);
      const systemInstruction = buildAstronomySystemInstruction(
        level,
        compactContextJson,
        [
          'Write a SHORT stargazing plan: MAXIMUM 3 stops, with ONE short sentence per stop tip.',
          'Use ONLY objects from visibleObjects or the Moon in the context above.',
          `Tailor tips strictly to ${equipmentDescription}.`,
          'If weather.available is false, clearly state cloud cover could not be confirmed.',
          'Include a one-sentence safetyNote mentioning never looking at the Sun without ISO 12312-2 protection.',
        ]
      );

      const prompt =
        'Create a short viewing plan for tonight (max 3 stops, 1 short sentence per stop tip) using ONLY the verified data above.';

      try {
        const interaction = await withTimeout(
          ai.interactions.create({
            model: FAST_AI_MODEL,
            system_instruction: systemInstruction,
            input: prompt,
            generation_config: { thinking_level: FAST_THINKING_LEVEL },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  verdict: { type: 'string', description: 'Short 4-7 word headline.' },
                  bestWindow: { type: 'string', description: 'Brief time window tonight.' },
                  summary: { type: 'string', description: '1-2 short plain sentences.' },
                  stops: {
                    type: 'array',
                    maxItems: 3,
                    items: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        bestTime: { type: 'string' },
                        whereToLook: { type: 'string' },
                        tip: { type: 'string', description: 'One short sentence.' },
                      },
                      required: ['name', 'bestTime', 'whereToLook', 'tip'],
                    },
                    description: 'Maximum 3 sights from visibleObjects or the Moon.',
                  },
                  whatToBring: {
                    type: 'array',
                    maxItems: 3,
                    items: { type: 'string' },
                  },
                  safetyNote: { type: 'string', description: 'One short safety sentence.' },
                },
                required: ['verdict', 'bestWindow', 'summary', 'stops', 'whatToBring', 'safetyNote'],
              },
            },
            store: false,
          }),
          15000
        );

        const rawText = interaction.output_text?.trim() || '{}';
        const parsed = JSON.parse(rawText) as {
          verdict?: string;
          bestWindow?: string;
          summary?: string;
          stops?: Array<{ name: string; bestTime: string; whereToLook: string; tip: string }>;
          whatToBring?: string[];
          safetyNote?: string;
        };

        const cleanPlan = {
          verdict: parsed.verdict?.trim() || `Tonight’s plan for ${locationName}`,
          bestWindow:
            parsed.bestWindow?.trim() ||
            (moon.sunsetLocal ? `After ${moon.sunsetLocal}` : 'After dark'),
          summary: parsed.summary?.trim() || '',
          stops: Array.isArray(parsed.stops) ? parsed.stops.slice(0, 3) : [],
          whatToBring: Array.isArray(parsed.whatToBring) ? parsed.whatToBring.slice(0, 3) : [],
          safetyNote:
            parsed.safetyNote?.trim() ||
            'Dress warmly, let your eyes adjust to the dark, and never look directly at the Sun without certified ISO 12312-2 solar protection.',
        };

        const elapsedMs = Date.now() - startMs;
        console.info(
          `[plan-night] ai (${FAST_AI_MODEL}) ok in ${elapsedMs}ms (ctx=${compactContextJson.length}B)`
        );
        res.json({ plan: cleanPlan, source: 'ai', model: FAST_AI_MODEL, elapsedMs });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isTimeout = msg === 'AI_TIMEOUT';
        console.info(
          `[plan-night] switching to quick plan after ${Date.now() - startMs}ms (${isTimeout ? 'timeout' : msg.slice(0, 120)})`
        );
        res.json(
          buildFallback(
            isTimeout ? 'timeout' : 'unavailable',
            isTimeout
              ? 'AI took longer than 15 seconds to respond.'
              : 'AI planner could not be reached right now.'
          )
        );
      }
  });

  // 2. Gemini AI Astronomy Assistant Chat (SSE streaming, Vercel-compatible, last 4 messages)
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const startMs = Date.now();
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Ask AI is not configured on the server yet. Please set GEMINI_API_KEY.',
      });
      return;
    }

    const message = clampString(req.body?.message, 1200);
    const level = ['beginner', 'intermediate', 'advanced'].includes(req.body?.explanationLevel)
      ? req.body.explanationLevel
      : 'beginner';
    const rawCtx = req.body?.context && typeof req.body.context === 'object' ? req.body.context : {};
    // Strictly limit chat history to the last 4 messages
    const historyRaw = Array.isArray(req.body?.history) ? req.body.history.slice(-4) : [];

    if (!message) {
      res.status(400).json({ error: 'Please type a question about the sky first.' });
      return;
    }

    // Build minimal, lean context containing only facts needed to answer sky questions
    const rawObserver = rawCtx.observer && typeof rawCtx.observer === 'object' ? rawCtx.observer : {};
    const rawSky = rawCtx.skyTonight && typeof rawCtx.skyTonight === 'object' ? rawCtx.skyTonight : {};
    const rawWeather = rawCtx.weather && typeof rawCtx.weather === 'object' ? rawCtx.weather : {};
    const rawPlanets = Array.isArray(rawSky.planets) ? rawSky.planets : [];
    const rawEvents = Array.isArray(rawCtx.upcomingEvents) ? rawCtx.upcomingEvents : [];

    const leanContext = {
      city: clampString(rawCtx.city ?? rawObserver.location, 80) || 'Unknown',
      weather: rawWeather.available
        ? {
            available: true,
            cloudsPct:
              typeof rawWeather.cloudCover === 'number'
                ? Math.round(rawWeather.cloudCover)
                : typeof rawWeather.cloudsPct === 'number'
                  ? Math.round(rawWeather.cloudsPct)
                  : null,
            tempC:
              typeof rawWeather.temperatureC === 'number'
                ? Math.round(rawWeather.temperatureC)
                : typeof rawWeather.tempC === 'number'
                  ? Math.round(rawWeather.tempC)
                  : null,
          }
        : { available: false },
      moon: {
        phase: clampString(rawSky.moonPhaseName ?? rawCtx.moon?.phase, 40),
        litPct:
          typeof rawSky.moonIlluminationPct === 'number'
            ? Math.round(rawSky.moonIlluminationPct)
            : null,
        sunset: typeof rawSky.sunsetIso === 'string' ? rawSky.sunsetIso : undefined,
        moonrise: typeof rawSky.moonriseIso === 'string' ? rawSky.moonriseIso : undefined,
        moonset: typeof rawSky.moonsetIso === 'string' ? rawSky.moonsetIso : undefined,
      },
      planets: rawPlanets
        .filter((p: unknown): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .slice(0, 5)
        .map((p: Record<string, unknown>) => ({
          name: clampString(p.name, 24),
          up: Boolean(p.isUpNow ?? p.up),
          where: clampString(p.whereToLook ?? p.where, 48),
        })),
      nextEvents: rawEvents
        .filter((e: unknown): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .slice(0, 5)
        .map((e: Record<string, unknown>) => ({
          name: clampString(e.name, 48),
          date: clampString(e.dateIso ?? e.date, 25),
          vis: clampString(e.visibilityStatus ?? e.vis, 20),
        })),
    };

    const compactContextJson = JSON.stringify(leanContext);
    const systemInstruction = buildAstronomySystemInstruction(
      level,
      compactContextJson,
      [
        'Reply in 2–4 short, helpful sentences unless the user specifically asks for detail.',
        'For "What is that bright dot?", name the brightest visible planet or the Moon from the verified context and say which way to face.',
        'For "When should I go outside?", give the best window tonight based strictly on supplied sunset, cloud cover, and moon data.',
      ]
    );

    const inputBlocks: Array<{
      type: 'user_input' | 'model_output';
      content: Array<{ type: 'text'; text: string }>;
    }> = [];
    for (const item of historyRaw) {
      if (!item || typeof item.text !== 'string') continue;
      const safeText = item.text.trim().slice(0, 600);
      if (!safeText) continue;
      if (item.role === 'user') {
        inputBlocks.push({ type: 'user_input', content: [{ type: 'text', text: safeText }] });
      } else if (item.role === 'assistant') {
        inputBlocks.push({ type: 'model_output', content: [{ type: 'text', text: safeText }] });
      }
    }
    inputBlocks.push({ type: 'user_input', content: [{ type: 'text', text: message }] });

    // Vercel-safe SSE streaming headers (disables proxy/CDN buffering and compression)
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeSse = (payload: Record<string, unknown>) => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    let clientClosed = false;
    let timedOut = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      writeSse({ error: 'Ask AI took too long to respond. Please try again.' });
      if (!res.writableEnded) res.end();
    }, 24000);

    try {
      let ttftMs = -1;
      let totalChars = 0;

      const stream = await ai.interactions.create({
        model: FAST_AI_MODEL,
        system_instruction: systemInstruction,
        input: inputBlocks,
        generation_config: { thinking_level: FAST_THINKING_LEVEL },
        stream: true,
        store: false,
      });

      for await (const event of stream) {
        if (clientClosed || timedOut) break;
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          if (ttftMs === -1) ttftMs = Date.now() - startMs;
          totalChars += event.delta.text.length;
          writeSse({ delta: event.delta.text });
        }
      }

      if (clientClosed || timedOut) return;

      const elapsedMs = Date.now() - startMs;
      if (totalChars === 0) {
        console.info(`[chat] empty reply after ${elapsedMs}ms`);
        writeSse({ error: 'Ask AI sent back an empty reply. Please try again.' });
      } else {
        console.info(
          `[chat] stream (${FAST_AI_MODEL}) ok ttft=${ttftMs}ms total=${elapsedMs}ms ctx=${compactContextJson.length}B hist=${historyRaw.length}`
        );
        writeSse({ done: true, model: FAST_AI_MODEL, ttftMs, elapsedMs });
      }
    } catch (err) {
      if (!clientClosed && !timedOut) {
        const mapped = formatGeminiError(err, 'Unable to get an answer right now. Please try again.');
        console.info(
          `[chat] error after ${Date.now() - startMs}ms: ${err instanceof Error ? err.message.slice(0, 140) : String(err)}`
        );
        writeSse({ error: mapped.body.error });
      }
    } finally {
      clearTimeout(timeoutTimer);
      if (!res.writableEnded) res.end();
    }
  });

  // 3. Gemini AI Event Explanation (lean context, fast flash-lite)
  app.post('/api/ai/explain', async (req: Request, res: Response) => {
    const startMs = Date.now();
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'The AI guide is not configured on the server yet. Please set GEMINI_API_KEY.',
      });
      return;
    }

    const rawEvent = req.body?.event && typeof req.body.event === 'object' ? req.body.event : null;
    const rawLoc = req.body?.location && typeof req.body.location === 'object' ? req.body.location : {};
    const rawWx = req.body?.weather && typeof req.body.weather === 'object' ? req.body.weather : {};
    const level = ['beginner', 'intermediate', 'advanced'].includes(req.body?.explanationLevel)
      ? req.body.explanationLevel
      : 'beginner';

    if (!rawEvent) {
      res.status(400).json({ error: 'Event details are required to write an explanation.' });
      return;
    }

    const compactCtx = JSON.stringify({
      event: {
        name: clampString(rawEvent.name, 90),
        category: clampString(rawEvent.category, 30),
        dateIso: clampString(rawEvent.dateIso, 30),
        visibilityStatus: clampString(rawEvent.visibilityStatus, 24),
        visibilitySummary: clampString(rawEvent.visibilitySummary, 140),
        bestWindow: clampString(rawEvent.bestWindow, 80),
        direction: clampString(rawEvent.direction, 80),
        equipment: clampString(rawEvent.equipment, 80),
        description: clampString(rawEvent.description, 260),
      },
      city: clampString(rawLoc.name ?? rawLoc.city, 80),
      weather: rawWx.available
        ? {
            available: true,
            cloudsPct: typeof rawWx.cloudCover === 'number' ? Math.round(rawWx.cloudCover) : null,
            tempC: typeof rawWx.temperatureC === 'number' ? Math.round(rawWx.temperatureC) : null,
          }
        : { available: false },
    });

    const systemInstruction = buildAstronomySystemInstruction(level, compactCtx);

    const prompt =
      'Write a short, plain-language explanation of this event using ONLY the context above. Keep each field concise (1-2 short sentences, max 3 checklist items). Do not invent missing facts.';

    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: FAST_AI_MODEL,
          system_instruction: systemInstruction,
          input: prompt,
          generation_config: { thinking_level: FAST_THINKING_LEVEL },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string', description: '1-2 sentence plain overview.' },
                whyItHappens: { type: 'string', description: '1-2 short sentences on what causes it.' },
                scientificInterest: { type: 'string', description: '1 short sentence.' },
                observationAdvice: { type: 'string', description: '1-2 short sentences using verified visibility/weather.' },
                preparationChecklist: {
                  type: 'array',
                  maxItems: 3,
                  items: { type: 'string' },
                  description: 'Up to 3 short practical steps.',
                },
              },
              required: ['summary', 'whyItHappens', 'scientificInterest', 'observationAdvice', 'preparationChecklist'],
            },
          },
          store: false,
        }),
        18000
      );

      const rawText = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawText);
      const elapsedMs = Date.now() - startMs;
      console.info(`[explain] (${FAST_AI_MODEL}) ok in ${elapsedMs}ms (ctx=${compactCtx.length}B)`);
      res.json({ explanation: parsed, model: FAST_AI_MODEL, elapsedMs });
    } catch (err) {
      const mapped = formatGeminiError(err, 'Unable to load an explanation right now. Please try again.');
      console.info(`[explain] error after ${Date.now() - startMs}ms: ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`);
      res.status(mapped.status).json(mapped.body);
    }
  });

  // 4. Gemini AI Personalized Recommendations (lean context, fast flash-lite)
  app.post('/api/ai/recommend', async (req: Request, res: Response) => {
    const startMs = Date.now();
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Personalized picks are unavailable because GEMINI_API_KEY is not set on the server.',
      });
      return;
    }

    const rawEvents = Array.isArray(req.body?.events) ? req.body.events.slice(0, 12) : [];
    const preferences = req.body?.preferences && typeof req.body.preferences === 'object' ? req.body.preferences : {};
    const rawWx = req.body?.weather && typeof req.body.weather === 'object' ? req.body.weather : {};
    const savedIds = Array.isArray(req.body?.savedEventIds) ? req.body.savedEventIds.slice(0, 10) : [];

    if (rawEvents.length === 0) {
      res.json({ recommendations: [] });
      return;
    }

    const level = ['beginner', 'intermediate', 'advanced'].includes(preferences.explanationLevel)
      ? preferences.explanationLevel
      : 'beginner';

    const compactEvents = rawEvents
      .filter((e: unknown): e is Record<string, unknown> => Boolean(e && typeof e === 'object' && typeof (e as Record<string, unknown>).id === 'string'))
      .map((e: Record<string, unknown>) => ({
        id: clampString(e.id, 64),
        name: clampString(e.name, 60),
        cat: clampString(e.category, 24),
        date: clampString(e.dateIso, 20),
        vis: clampString(e.visibilityStatus, 20),
      }));

    const compactCtx = JSON.stringify({
      events: compactEvents,
      city: clampString(preferences.locationName, 60),
      level,
      interests: Array.isArray(preferences.interests) ? preferences.interests.slice(0, 4) : [],
      cloudsPct: rawWx.available && typeof rawWx.cloudCover === 'number' ? Math.round(rawWx.cloudCover) : null,
      savedIds,
    });

    const systemInstruction = buildAstronomySystemInstruction(level, compactCtx);

    const prompt =
      'Pick the 3 best upcoming events from events[]. Use ONLY exact id values as eventId. Keep each headline (3-6 words), rationale (1 sentence), and viewingNote (1 short sentence). Never invent weather.';

    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: FAST_AI_MODEL,
          system_instruction: systemInstruction,
          input: prompt,
          generation_config: { thinking_level: FAST_THINKING_LEVEL },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                recommendations: {
                  type: 'array',
                  maxItems: 3,
                  items: {
                    type: 'object',
                    properties: {
                      eventId: { type: 'string' },
                      headline: { type: 'string' },
                      rationale: { type: 'string' },
                      viewingNote: { type: 'string' },
                    },
                    required: ['eventId', 'headline', 'rationale', 'viewingNote'],
                  },
                },
              },
              required: ['recommendations'],
            },
          },
          store: false,
        }),
        18000
      );

      const rawText = interaction.output_text?.trim() || '{"recommendations":[]}';
      const parsed = JSON.parse(rawText) as {
        recommendations?: Array<{
          eventId: string;
          headline: string;
          rationale: string;
          viewingNote: string;
        }>;
      };
      const validIds = new Set(compactEvents.map((e: { id: string }) => e.id));
      const verified = (parsed.recommendations ?? []).filter((r) => validIds.has(r.eventId)).slice(0, 3);
      const elapsedMs = Date.now() - startMs;
      console.info(`[recommend] (${FAST_AI_MODEL}) ok in ${elapsedMs}ms (ctx=${compactCtx.length}B)`);
      res.json({ recommendations: verified, model: FAST_AI_MODEL, elapsedMs });
    } catch (err) {
      const mapped = formatGeminiError(err, 'Unable to load suggested events right now.');
      console.info(`[recommend] error after ${Date.now() - startMs}ms: ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`);
      res.status(mapped.status).json(mapped.body);
    }
  });

  // 5. Gemini AI Birthday Sky 3-line factual description (strictly NO astrology or predictions)
  app.post('/api/ai/birthday-sky', async (req: Request, res: Response) => {
    const startMs = Date.now();
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'The AI story writer is not configured on the server yet. Please set GEMINI_API_KEY.',
      });
      return;
    }

    const city = clampString(req.body?.city, 80);
    const localDateLabel = clampString(req.body?.localDateLabel, 80);
    const moonPhaseName = clampString(req.body?.moonPhaseName, 40);
    const moonIlluminationPct = parseFiniteNumber(req.body?.moonIlluminationPct, 0, 100);
    const visiblePlanets = Array.isArray(req.body?.visiblePlanets)
      ? req.body.visiblePlanets.slice(0, 6)
      : [];
    const brightestStars = Array.isArray(req.body?.brightestStars)
      ? req.body.brightestStars.slice(0, 6)
      : [];
    const isDaytime = Boolean(req.body?.isDaytime);

    if (!city || !localDateLabel || !moonPhaseName || moonIlluminationPct === null) {
      res.status(400).json({
        error: 'Date, time, city, and calculated Moon data are required.',
      });
      return;
    }

    const compactCtx = JSON.stringify({
      city,
      localDateLabel,
      moonPhaseName,
      moonIlluminationPct,
      isDaytime,
      visiblePlanets,
      brightestStars,
    });

    const systemInstruction = buildAstronomySystemInstruction(
      'beginner',
      compactCtx,
      [
        'Write EXACTLY 3 short, warm sentences describing ONLY the calculated sky facts above.',
        'STRICTLY NO astrology, zodiac signs, horoscopes, personality traits, destiny, luck, or future predictions.',
        'Mention the Moon phase and illumination %, plus only planets/stars present above.',
        'If no planets were above the horizon, say plainly that none of the bright planets were up at that moment.',
        'If isDaytime is true, mention briefly that it was daylight so stars were hidden by sunlight, while remembering never to look directly at the Sun without ISO 12312-2 solar protection.',
        'Plain text only — no bullets, headings, or asterisks.',
      ]
    );

    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: FAST_AI_MODEL,
          system_instruction: systemInstruction,
          input: 'Write 3 short factual sentences describing the sky at this moment.',
          generation_config: { thinking_level: FAST_THINKING_LEVEL },
          store: false,
        }),
        18000
      );

      const description = interaction.output_text?.trim();
      if (!description) {
        res.status(502).json({ error: 'Could not write a description right now. Please try again.' });
        return;
      }

      const elapsedMs = Date.now() - startMs;
      console.info(`[birthday-sky] (${FAST_AI_MODEL}) ok in ${elapsedMs}ms (ctx=${compactCtx.length}B)`);
      res.json({ description, model: FAST_AI_MODEL, elapsedMs });
    } catch (err) {
      const mapped = formatGeminiError(err, 'Could not write your Birthday Sky note right now.');
      console.info(`[birthday-sky] error after ${Date.now() - startMs}ms: ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`);
      res.status(mapped.status).json(mapped.body);
    }
  });

  // 6. Gemini AI Sky Quest short fact after completing a mission
  app.post('/api/ai/quest-fact', async (req: Request, res: Response) => {
    const startMs = Date.now();
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI facts are unavailable because GEMINI_API_KEY is not set on the server.',
      });
      return;
    }

    const objectName = clampString(req.body?.objectName, 60);
    const objectType = clampString(req.body?.objectType, 30);
    const constellation = clampString(req.body?.constellation, 40);
    const whereToLook = clampString(req.body?.whereToLook, 60);

    if (!objectName) {
      res.status(400).json({ error: 'Object name is required for a mission fact.' });
      return;
    }

    const compactCtx = JSON.stringify({
      objectName,
      objectType,
      constellation,
      whereToLook,
    });

    const systemInstruction = buildAstronomySystemInstruction(
      'beginner',
      compactCtx,
      [
        'Write 1 to 2 fun, short, accurate sentences congratulating the user and sharing one cool science fact about the object.',
        'Do not invent current weather, distances, or times not in the context.',
        'Plain text only — no markdown, no bullets.',
      ]
    );

    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: FAST_AI_MODEL,
          system_instruction: systemInstruction,
          input: `Share one short science fact about ${objectName}.`,
          generation_config: { thinking_level: FAST_THINKING_LEVEL },
          store: false,
        }),
        18000
      );

      const fact = interaction.output_text?.trim();
      if (!fact) {
        res.status(502).json({ error: 'Could not load a science fact right now.' });
        return;
      }

      const elapsedMs = Date.now() - startMs;
      console.info(`[quest-fact] (${FAST_AI_MODEL}) ok in ${elapsedMs}ms (ctx=${compactCtx.length}B)`);
      res.json({ fact, model: FAST_AI_MODEL, elapsedMs });
    } catch (err) {
      const mapped = formatGeminiError(err, 'Could not load a science fact right now.');
      console.info(`[quest-fact] error after ${Date.now() - startMs}ms: ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`);
      res.status(mapped.status).json(mapped.body);
    }
  });

  // Catch-all for unknown /api routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  return app;
}
