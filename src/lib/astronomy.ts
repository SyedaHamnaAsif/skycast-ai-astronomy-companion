import * as Astronomy from 'astronomy-engine';
import { BRIGHT_STARS } from '../data/starCatalog';
import {
  EVENT_CATEGORY_META,
  type CelestialEvent,
  type SkyMapObject,
  type SkyTonightData,
} from '../types/skycast';
import { azimuthToCompass, formatDec, formatRa, sanitizeId } from './format';

const PLANET_BODIES: Array<{ name: string; body: Astronomy.Body; color: string }> = [
  { name: 'Mercury', body: Astronomy.Body.Mercury, color: '#cbd5e1' },
  { name: 'Venus', body: Astronomy.Body.Venus, color: '#fef08a' },
  { name: 'Mars', body: Astronomy.Body.Mars, color: '#fb923c' },
  { name: 'Jupiter', body: Astronomy.Body.Jupiter, color: '#fde68a' },
  { name: 'Saturn', body: Astronomy.Body.Saturn, color: '#e9d5a1' },
  { name: 'Uranus', body: Astronomy.Body.Uranus, color: '#7dd3fc' },
  { name: 'Neptune', body: Astronomy.Body.Neptune, color: '#818cf8' },
];

// Annual meteor showers from the IMO Working List (verified recurring peak windows & J2000 radiants)
const IMO_METEOR_SHOWERS = [
  {
    id: 'quadrantids',
    name: 'Quadrantids',
    month: 0,
    day: 4,
    windowLabel: 'Dec 28 – Jan 12',
    zhr: 80,
    parentBody: 'Asteroid 2003 EH1',
    raHours: 15.33,
    decDeg: 49.0,
    description: 'Sharp, brief early-January peak known for bright fireball meteors radiating from northern Boötes.',
  },
  {
    id: 'lyrids',
    name: 'Lyrids',
    month: 3,
    day: 22,
    windowLabel: 'Apr 14 – Apr 30',
    zhr: 18,
    parentBody: 'Comet C/1861 G1 Thatcher',
    raHours: 18.07,
    decDeg: 34.0,
    description: 'Ancient spring shower producing swift meteors and occasional luminous dust trains near Vega.',
  },
  {
    id: 'eta_aquariids',
    name: 'Eta Aquariids',
    month: 4,
    day: 6,
    windowLabel: 'Apr 19 – May 28',
    zhr: 50,
    parentBody: 'Comet 1P/Halley',
    raHours: 22.53,
    decDeg: -1.0,
    description: 'Fast pre-dawn meteors originating from Halley’s Comet debris stream; strongest from southern and equatorial latitudes.',
  },
  {
    id: 'perseids',
    name: 'Perseids',
    month: 7,
    day: 12,
    windowLabel: 'Jul 17 – Aug 24',
    zhr: 100,
    parentBody: 'Comet 109P/Swift-Tuttle',
    raHours: 3.2,
    decDeg: 58.0,
    description: 'One of the richest annual showers, famous for reliable summer rates and bright persistent trails.',
  },
  {
    id: 'draconids',
    name: 'Draconids',
    month: 9,
    day: 8,
    windowLabel: 'Oct 6 – Oct 10',
    zhr: 10,
    parentBody: 'Comet 21P/Giacobini-Zinner',
    raHours: 17.47,
    decDeg: 54.0,
    description: 'Slow-moving evening meteors best watched shortly after dusk rather than after midnight.',
  },
  {
    id: 'orionids',
    name: 'Orionids',
    month: 9,
    day: 21,
    windowLabel: 'Oct 2 – Nov 7',
    zhr: 20,
    parentBody: 'Comet 1P/Halley',
    raHours: 6.33,
    decDeg: 16.0,
    description: 'Second annual shower spawned by Halley’s Comet, producing fast streaks radiating near Orion’s club.',
  },
  {
    id: 'leonids',
    name: 'Leonids',
    month: 10,
    day: 17,
    windowLabel: 'Nov 6 – Nov 30',
    zhr: 15,
    parentBody: 'Comet 55P/Tempel-Tuttle',
    raHours: 10.13,
    decDeg: 22.0,
    description: 'Very swift meteors entering Earth’s atmosphere near 71 km/s from the sickle of Leo.',
  },
  {
    id: 'geminids',
    name: 'Geminids',
    month: 11,
    day: 14,
    windowLabel: 'Dec 4 – Dec 17',
    zhr: 120,
    parentBody: 'Asteroid 3200 Phaethon',
    raHours: 7.47,
    decDeg: 33.0,
    description: 'Strongest reliable annual meteor shower, producing slow-to-medium bright multicolored meteors.',
  },
  {
    id: 'ursids',
    name: 'Ursids',
    month: 11,
    day: 22,
    windowLabel: 'Dec 17 – Dec 26',
    zhr: 10,
    parentBody: 'Comet 8P/Tuttle',
    raHours: 14.47,
    decDeg: 76.0,
    description: 'Quiet late-December shower radiating near the Little Dipper bowl.',
  },
];

export function getMoonPhaseName(phaseDeg: number): string {
  const p = ((phaseDeg % 360) + 360) % 360;
  if (p < 22.5 || p >= 337.5) return 'New Moon';
  if (p < 67.5) return 'Waxing Crescent';
  if (p < 112.5) return 'First Quarter';
  if (p < 157.5) return 'Waxing Gibbous';
  if (p < 202.5) return 'Full Moon';
  if (p < 247.5) return 'Waning Gibbous';
  if (p < 292.5) return 'Last Quarter';
  return 'Waning Crescent';
}

export function computeSkyTonight(lat: number, lon: number, now = new Date()): SkyTonightData {
  const observer = new Astronomy.Observer(lat, lon, 0);
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  const moonPhaseAngle = Astronomy.MoonPhase(now);
  const moonIllum = Astronomy.Illumination(Astronomy.Body.Moon, now);
  const moonIlluminationPct = Math.round(moonIllum.phase_fraction * 100);
  const moonAgeDays = Number(((moonPhaseAngle / 360) * 29.53059).toFixed(1));

  const sunrise = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, +1, startOfDay, 1.5);
  const sunset = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, -1, startOfDay, 1.5);
  const moonrise = Astronomy.SearchRiseSet(Astronomy.Body.Moon, observer, +1, startOfDay, 1.5);
  const moonset = Astronomy.SearchRiseSet(Astronomy.Body.Moon, observer, -1, startOfDay, 1.5);

  const nextNew = Astronomy.SearchMoonPhase(0, now, 35);
  const nextFull = Astronomy.SearchMoonPhase(180, now, 35);

  const visiblePlanets = PLANET_BODIES.slice(0, 6).map((p) => {
    const eq = Astronomy.Equator(p.body, now, observer, true, true);
    const hor = Astronomy.Horizon(now, observer, eq.ra, eq.dec, 'normal');
    const illum = Astronomy.Illumination(p.body, now);
    const constell = Astronomy.Constellation(eq.ra, eq.dec);
    const rise = Astronomy.SearchRiseSet(p.body, observer, +1, now, 1.5);
    const set = Astronomy.SearchRiseSet(p.body, observer, -1, now, 1.5);

    return {
      name: p.name,
      altitudeDeg: Number(hor.altitude.toFixed(1)),
      azimuthDeg: Number(hor.azimuth.toFixed(1)),
      compass: azimuthToCompass(hor.azimuth),
      magnitude: Number(illum.mag.toFixed(2)),
      distanceAu: Number(illum.geo_dist.toFixed(3)),
      constellation: constell.name,
      riseIso: rise?.date.toISOString() ?? null,
      setIso: set?.date.toISOString() ?? null,
      isUpNow: hor.altitude > 0,
    };
  });

  return {
    calculatedAtIso: now.toISOString(),
    moonPhaseName: getMoonPhaseName(moonPhaseAngle),
    moonPhaseAngleDeg: Number(moonPhaseAngle.toFixed(1)),
    moonIlluminationPct,
    moonAgeDays,
    sunriseIso: sunrise?.date.toISOString() ?? null,
    sunsetIso: sunset?.date.toISOString() ?? null,
    moonriseIso: moonrise?.date.toISOString() ?? null,
    moonsetIso: moonset?.date.toISOString() ?? null,
    nextNewMoonIso: nextNew?.date.toISOString() ?? null,
    nextFullMoonIso: nextFull?.date.toISOString() ?? null,
    visiblePlanets,
    source: 'Calculated ephemeris (astronomy-engine)',
  };
}

export function computeUpcomingCalculatedEvents(
  lat: number,
  lon: number,
  startDate = new Date()
): CelestialEvent[] {
  const observer = new Astronomy.Observer(lat, lon, 0);
  const events: CelestialEvent[] = [];

  // 1. Upcoming Solar Eclipses (next 2 global + local check)
  try {
    let cursor = startDate;
    for (let i = 0; i < 2; i++) {
      const globalSolar = Astronomy.SearchGlobalSolarEclipse(cursor);
      const peakDate = globalSolar.peak.date;
      const localSolar = Astronomy.SearchLocalSolarEclipse(
        new Date(peakDate.getTime() - 2 * 24 * 3600 * 1000),
        observer
      );
      const matchesLocal =
        Math.abs(localSolar.peak.time.date.getTime() - peakDate.getTime()) < 24 * 3600 * 1000;
      const localVisible = matchesLocal && localSolar.peak.altitude > 0 && localSolar.obscuration > 0.005;

      const kindLabel =
        globalSolar.kind === Astronomy.EclipseKind.Total
          ? 'Total'
          : globalSolar.kind === Astronomy.EclipseKind.Annular
            ? 'Annular'
            : 'Partial';

      const id = sanitizeId(`solar-eclipse-${peakDate.toISOString().slice(0, 10)}`);
      events.push({
        id,
        name: `${kindLabel} Solar Eclipse`,
        category: 'solar-eclipse',
        dateIso: matchesLocal && localVisible ? localSolar.peak.time.date.toISOString() : peakDate.toISOString(),
        timePrecision: 'exact',
        description: `A ${kindLabel.toLowerCase()} solar eclipse occurs when the Moon passes directly between Earth and the Sun. ${
          localVisible
            ? `From your location, maximum obscuration reaches ${Math.round(localSolar.obscuration * 100)}% at ${localSolar.peak.altitude.toFixed(1)}° altitude.`
            : 'This eclipse is not visible from your selected coordinates.'
        }`,
        cause:
          'New Moon alignment near a lunar orbital node casts the Moon’s umbra or penumbra across Earth’s surface.',
        visibilityStatus: localVisible ? 'visible' : 'not-visible',
        visibilitySummary: localVisible
          ? `Visible locally · ${Math.round(localSolar.obscuration * 100)}% obscuration`
          : 'Outside local path of visibility',
        bestWindow:
          matchesLocal && localVisible
            ? `${localSolar.partial_begin.time.date.toUTCString().slice(17, 22)} – ${localSolar.partial_end.time.date.toUTCString().slice(17, 22)} UTC`
            : 'Check eclipse path coordinates',
        altitudeDeg: matchesLocal ? Number(localSolar.peak.altitude.toFixed(1)) : null,
        importance: 'major',
        equipment: 'ISO 12312-2 certified solar eclipse glasses or properly filtered solar telescope only.',
        guidance: 'Never observe the Sun directly without certified solar filtration.',
        source: 'Calculated ephemeris (astronomy-engine)',
        imageUrl: EVENT_CATEGORY_META['solar-eclipse'].imageUrl,
        calculatedFacts: [
          { label: 'Eclipse Type', value: `${kindLabel} Solar Eclipse` },
          { label: 'Global Maximum (UTC)', value: peakDate.toISOString().replace('T', ' ').slice(0, 16) + ' UTC' },
          {
            label: 'Local Obscuration',
            value: localVisible ? `${(localSolar.obscuration * 100).toFixed(1)}%` : '0% (not visible locally)',
          },
          {
            label: 'Local Peak Altitude',
            value: matchesLocal ? `${localSolar.peak.altitude.toFixed(1)}°` : 'Below horizon',
          },
        ],
      });

      cursor = new Date(peakDate.getTime() + 14 * 24 * 3600 * 1000);
    }
  } catch {
    // skip if calculation fails
  }

  // 2. Upcoming Lunar Eclipses (next 2)
  try {
    let cursor = startDate;
    for (let i = 0; i < 2; i++) {
      const le = Astronomy.SearchLunarEclipse(cursor);
      const peakDate = le.peak.date;
      const moonEq = Astronomy.Equator(Astronomy.Body.Moon, peakDate, observer, true, true);
      const moonHor = Astronomy.Horizon(peakDate, observer, moonEq.ra, moonEq.dec, 'normal');
      const visible = moonHor.altitude > 0;
      const kindLabel =
        le.kind === Astronomy.EclipseKind.Total
          ? 'Total'
          : le.kind === Astronomy.EclipseKind.Partial
            ? 'Partial'
            : 'Penumbral';

      events.push({
        id: sanitizeId(`lunar-eclipse-${peakDate.toISOString().slice(0, 10)}`),
        name: `${kindLabel} Lunar Eclipse`,
        category: 'lunar-eclipse',
        dateIso: peakDate.toISOString(),
        timePrecision: 'exact',
        description: `Earth’s shadow passes across the Full Moon (${Math.round(le.obscuration * 100)}% obscuration). ${
          visible
            ? `The Moon is ${moonHor.altitude.toFixed(1)}° above your horizon (${azimuthToCompass(moonHor.azimuth)}) at greatest eclipse.`
            : 'The Moon is below your local horizon at maximum eclipse.'
        }`,
        cause:
          'Full Moon alignment near a lunar orbital node brings Earth directly between the Sun and the Moon.',
        visibilityStatus: visible ? 'visible' : 'not-visible',
        visibilitySummary: visible
          ? `Visible locally · ${moonHor.altitude.toFixed(0)}° alt (${azimuthToCompass(moonHor.azimuth)})`
          : 'Moon below local horizon at peak',
        direction: azimuthToCompass(moonHor.azimuth),
        altitudeDeg: Number(moonHor.altitude.toFixed(1)),
        azimuthDeg: Number(moonHor.azimuth.toFixed(1)),
        importance: kindLabel === 'Total' ? 'major' : 'notable',
        equipment: 'Safe with naked eyes. Binoculars or a small telescope enrich shadow-edge contrast.',
        guidance: 'Find an unobstructed view toward the indicated compass direction near peak eclipse.',
        source: 'Calculated ephemeris (astronomy-engine)',
        imageUrl: EVENT_CATEGORY_META['lunar-eclipse'].imageUrl,
        calculatedFacts: [
          { label: 'Eclipse Type', value: `${kindLabel} Lunar Eclipse` },
          { label: 'Obscuration', value: `${(le.obscuration * 100).toFixed(1)}%` },
          { label: 'Local Altitude at Peak', value: `${moonHor.altitude.toFixed(1)}°` },
          { label: 'Compass Direction', value: `${azimuthToCompass(moonHor.azimuth)} (${moonHor.azimuth.toFixed(0)}°)` },
        ],
      });

      cursor = new Date(peakDate.getTime() + 14 * 24 * 3600 * 1000);
    }
  } catch {
    // ignore
  }

  // 3. Planetary Oppositions (Mars, Jupiter, Saturn, Uranus, Neptune within next 380 days)
  const outerBodies = PLANET_BODIES.slice(2);
  for (const planet of outerBodies) {
    try {
      const opp = Astronomy.SearchRelativeLongitude(planet.body, 0, startDate);
      const diffDays = (opp.date.getTime() - startDate.getTime()) / (24 * 3600 * 1000);
      if (diffDays >= 0 && diffDays <= 400) {
        const eq = Astronomy.Equator(planet.body, opp.date, observer, true, true);
        const hor = Astronomy.Horizon(opp.date, observer, eq.ra, eq.dec, 'normal');
        const illum = Astronomy.Illumination(planet.body, opp.date);
        const constell = Astronomy.Constellation(eq.ra, eq.dec);

        events.push({
          id: sanitizeId(`opposition-${planet.name.toLowerCase()}-${opp.date.toISOString().slice(0, 10)}`),
          name: `${planet.name} at Opposition`,
          category: 'opposition',
          dateIso: opp.date.toISOString(),
          timePrecision: 'exact',
          description: `${planet.name} sits directly opposite the Sun in Earth’s sky in ${constell.name}, shining near peak brightness (mag ${illum.mag.toFixed(2)}) and visible all night.`,
          cause:
            'Earth passes directly between the Sun and an outer planet, minimizing Sun-Earth-planet distance for the synodic cycle.',
          visibilityStatus: 'visible',
          visibilitySummary: `All-night visibility · Mag ${illum.mag.toFixed(2)} in ${constell.name}`,
          bestWindow: 'Local midnight (highest culmination)',
          magnitude: Number(illum.mag.toFixed(2)),
          altitudeDeg: Number(hor.altitude.toFixed(1)),
          azimuthDeg: Number(hor.azimuth.toFixed(1)),
          direction: azimuthToCompass(hor.azimuth),
          importance: ['Mars', 'Jupiter', 'Saturn'].includes(planet.name) ? 'major' : 'notable',
          equipment:
            planet.name === 'Uranus' || planet.name === 'Neptune'
              ? 'Binoculars or telescope required for identification.'
              : 'Bright to the naked eye; a telescope reveals surface bands, polar caps, or rings.',
          guidance: `Look toward ${constell.name} around local midnight when ${planet.name} culminates highest above atmospheric haze.`,
          source: 'Calculated ephemeris (astronomy-engine)',
          imageUrl: EVENT_CATEGORY_META.opposition.imageUrl,
          calculatedFacts: [
            { label: 'Constellation', value: constell.name },
            { label: 'Apparent Magnitude', value: illum.mag.toFixed(2) },
            { label: 'Distance from Earth', value: `${illum.geo_dist.toFixed(3)} AU` },
            { label: 'Right Ascension / Dec', value: `${formatRa(eq.ra)} / ${formatDec(eq.dec)}` },
          ],
        });
      }
    } catch {
      // ignore
    }
  }

  // 4. Close Conjunctions & Lunar Occultations (scan next 120 days daily)
  const pairTargets: Array<{ aName: string; a: Astronomy.Body; bName: string; b: Astronomy.Body }> = [
    { aName: 'Moon', a: Astronomy.Body.Moon, bName: 'Jupiter', b: Astronomy.Body.Jupiter },
    { aName: 'Moon', a: Astronomy.Body.Moon, bName: 'Saturn', b: Astronomy.Body.Saturn },
    { aName: 'Moon', a: Astronomy.Body.Moon, bName: 'Mars', b: Astronomy.Body.Mars },
    { aName: 'Moon', a: Astronomy.Body.Moon, bName: 'Venus', b: Astronomy.Body.Venus },
    { aName: 'Venus', a: Astronomy.Body.Venus, bName: 'Jupiter', b: Astronomy.Body.Jupiter },
    { aName: 'Mars', a: Astronomy.Body.Mars, bName: 'Jupiter', b: Astronomy.Body.Jupiter },
    { aName: 'Venus', a: Astronomy.Body.Venus, bName: 'Saturn', b: Astronomy.Body.Saturn },
    { aName: 'Mars', a: Astronomy.Body.Mars, bName: 'Saturn', b: Astronomy.Body.Saturn },
  ];

  for (const pair of pairTargets) {
    let bestSep = 999;
    let bestDate: Date | null = null;
    let lastEventTime = 0;

    for (let day = 0; day <= 120; day++) {
      const sample = new Date(startDate.getTime() + day * 24 * 3600 * 1000);
      const eqA = Astronomy.Equator(pair.a, sample, observer, true, true);
      const eqB = Astronomy.Equator(pair.b, sample, observer, true, true);
      const sep = Astronomy.AngleBetween(eqA.vec, eqB.vec);

      if (sep < bestSep) {
        bestSep = sep;
        bestDate = sample;
      } else if (bestDate && bestSep < 3.0 && sample.getTime() - lastEventTime > 10 * 24 * 3600 * 1000) {
        // Refine peak hour around bestDate
        let refinedSep = bestSep;
        let refinedDate = bestDate;
        for (let h = -24; h <= 24; h += 2) {
          const t = new Date(bestDate.getTime() + h * 3600 * 1000);
          const eA = Astronomy.Equator(pair.a, t, observer, true, true);
          const eB = Astronomy.Equator(pair.b, t, observer, true, true);
          const s = Astronomy.AngleBetween(eA.vec, eB.vec);
          if (s < refinedSep) {
            refinedSep = s;
            refinedDate = t;
          }
        }

        const horB = Astronomy.Horizon(
          refinedDate,
          observer,
          Astronomy.Equator(pair.b, refinedDate, observer, true, true).ra,
          Astronomy.Equator(pair.b, refinedDate, observer, true, true).dec,
          'normal'
        );
        const constell = Astronomy.Constellation(
          Astronomy.Equator(pair.b, refinedDate, observer, true, true).ra,
          Astronomy.Equator(pair.b, refinedDate, observer, true, true).dec
        );
        const isOccultation = pair.aName === 'Moon' && refinedSep < 0.85;
        const sunHor = Astronomy.Horizon(
          refinedDate,
          observer,
          Astronomy.Equator(Astronomy.Body.Sun, refinedDate, observer, true, true).ra,
          Astronomy.Equator(Astronomy.Body.Sun, refinedDate, observer, true, true).dec,
          'normal'
        );
        const localDarkEnough = sunHor.altitude < -2;
        const visOk = horB.altitude > 5 && localDarkEnough;

        events.push({
          id: sanitizeId(
            `${isOccultation ? 'occultation' : 'conjunction'}-${pair.aName.toLowerCase()}-${pair.bName.toLowerCase()}-${refinedDate.toISOString().slice(0, 10)}`
          ),
          name: isOccultation
            ? `Lunar Occultation of ${pair.bName}`
            : `${pair.aName}–${pair.bName} Conjunction`,
          category: isOccultation ? 'occultation' : 'conjunction',
          dateIso: refinedDate.toISOString(),
          timePrecision: 'exact',
          description: isOccultation
            ? `The Moon passes very close to (${refinedSep.toFixed(2)}° center separation) and may briefly occult ${pair.bName} depending on exact observer parallax in ${constell.name}.`
            : `${pair.aName} and ${pair.bName} appear just ${refinedSep.toFixed(2)}° apart in the constellation ${constell.name}.`,
          cause:
            'Line-of-sight orbital alignment causes two celestial bodies to share nearly the same right ascension or ecliptic longitude from Earth.',
          visibilityStatus: visOk ? 'visible' : 'possible',
          visibilitySummary: visOk
            ? `${refinedSep.toFixed(2)}° separation · ${horB.altitude.toFixed(0)}° alt (${azimuthToCompass(horB.azimuth)})`
            : `${refinedSep.toFixed(2)}° separation · Check local twilight & horizon`,
          direction: azimuthToCompass(horB.azimuth),
          altitudeDeg: Number(horB.altitude.toFixed(1)),
          azimuthDeg: Number(horB.azimuth.toFixed(1)),
          importance: isOccultation || pair.aName !== 'Moon' ? 'major' : 'notable',
          equipment: 'Easily visible to the naked eye. Binoculars frame both objects cleanly in the same field of view.',
          guidance: isOccultation
            ? 'Verify exact immersion and emersion times for your precise latitude/longitude using a dedicated occultation ephemeris.'
            : 'Scan toward the compass direction listed after sunset or before sunrise when the pair is above local obstructions.',
          source: 'Calculated ephemeris (astronomy-engine)',
          imageUrl: EVENT_CATEGORY_META[isOccultation ? 'occultation' : 'conjunction'].imageUrl,
          calculatedFacts: [
            { label: 'Minimum Separation', value: `${refinedSep.toFixed(2)}°` },
            { label: 'Constellation', value: constell.name },
            { label: 'Local Altitude at Closest', value: `${horB.altitude.toFixed(1)}°` },
            { label: 'Compass Direction', value: `${azimuthToCompass(horB.azimuth)} (${horB.azimuth.toFixed(0)}°)` },
          ],
        });

        lastEventTime = refinedDate.getTime();
        bestSep = 999;
        bestDate = null;
      } else if (sep > 6) {
        bestSep = 999;
        bestDate = null;
      }
    }
  }

  // 5. Annual Meteor Showers (IMO Working List + real radiant altitude & moonlight at peak!)
  for (const shower of IMO_METEOR_SHOWERS) {
    let peakYear = startDate.getFullYear();
    let peakDate = new Date(Date.UTC(peakYear, shower.month, shower.day, 6, 0, 0));
    if (peakDate.getTime() < startDate.getTime() - 2 * 24 * 3600 * 1000) {
      peakYear += 1;
      peakDate = new Date(Date.UTC(peakYear, shower.month, shower.day, 6, 0, 0));
    }

    const moonIllum = Astronomy.Illumination(Astronomy.Body.Moon, peakDate);
    const moonPct = Math.round(moonIllum.phase_fraction * 100);
    // Estimate radiant altitude near ~2:00 AM local solar time on peak date
    const solarOffsetHours = -lon / 15;
    const local2amUtc = new Date(Date.UTC(peakYear, shower.month, shower.day, 2, 0, 0) + solarOffsetHours * 3600 * 1000);
    const radHor = Astronomy.Horizon(local2amUtc, observer, shower.raHours, shower.decDeg, 'normal');
    const moonNote =
      moonPct <= 25
        ? `Favorable dark sky (${moonPct}% Moon)`
        : moonPct <= 60
          ? `Moderate moonlight (${moonPct}% Moon)`
          : `Bright moonlight interference (${moonPct}% Moon)`;

    const visStatus = radHor.altitude > 10 ? (moonPct <= 65 ? 'visible' : 'possible') : 'possible';

    events.push({
      id: sanitizeId(`meteor-${shower.id}-${peakYear}`),
      name: `${shower.name} Meteor Shower`,
      category: 'meteor-shower',
      dateIso: peakDate.toISOString(),
      timePrecision: 'peak-window',
      description: `${shower.description} Peak active window: ${shower.windowLabel}. ${moonNote}.`,
      cause: `Earth passes through the debris stream left by ${shower.parentBody}; dust grains ablate high in the upper atmosphere.`,
      visibilityStatus: visStatus,
      visibilitySummary: `ZHR ~${shower.zhr}/hr · Radiant ${radHor.altitude.toFixed(0)}° at 2 AM solar · ${moonPct}% Moon`,
      bestWindow: shower.id === 'draconids' ? 'After sunset until midnight' : 'After midnight to pre-dawn',
      direction: azimuthToCompass(radHor.azimuth),
      altitudeDeg: Number(radHor.altitude.toFixed(1)),
      azimuthDeg: Number(radHor.azimuth.toFixed(1)),
      moonIlluminationPct: moonPct,
      peakZhr: shower.zhr,
      parentBody: shower.parentBody,
      radiantRaHours: shower.raHours,
      radiantDecDeg: shower.decDeg,
      importance: shower.zhr >= 50 ? 'major' : 'notable',
      equipment: 'No telescope or binoculars needed — wide-field naked-eye viewing under dark skies.',
      guidance: 'Allow 20–30 minutes for dark adaptation, lie back facing away from bright horizon glow, and note weather closer to peak date.',
      source: 'IMO Working List / Calculated radiant & moonlight',
      imageUrl: EVENT_CATEGORY_META['meteor-shower'].imageUrl,
      calculatedFacts: [
        { label: 'Active Window', value: shower.windowLabel },
        { label: 'Peak ZHR (ideal sky)', value: `~${shower.zhr} meteors/hr` },
        { label: 'Parent Body', value: shower.parentBody },
        { label: 'Moon Illumination at Peak', value: `${moonPct}%` },
        { label: 'Radiant Altitude (~2 AM)', value: `${radHor.altitude.toFixed(1)}° (${azimuthToCompass(radHor.azimuth)})` },
      ],
    });
  }

  // Deduplicate & sort chronologically (keep events within ~400 days)
  const seen = new Set<string>();
  return events
    .filter((ev) => {
      if (seen.has(ev.id)) return false;
      seen.add(ev.id);
      return true;
    })
    .sort((a, b) => new Date(a.dateIso).getTime() - new Date(b.dateIso).getTime());
}

export function computeSkyMapObjects(lat: number, lon: number, date: Date): SkyMapObject[] {
  const observer = new Astronomy.Observer(lat, lon, 0);
  const objects: SkyMapObject[] = [];

  // Sun
  const sunEq = Astronomy.Equator(Astronomy.Body.Sun, date, observer, true, true);
  const sunHor = Astronomy.Horizon(date, observer, sunEq.ra, sunEq.dec, 'normal');
  objects.push({
    id: 'sun',
    name: 'Sun',
    type: 'sun',
    constellation: Astronomy.Constellation(sunEq.ra, sunEq.dec).name,
    raHours: sunEq.ra,
    decDeg: sunEq.dec,
    azimuthDeg: sunHor.azimuth,
    altitudeDeg: sunHor.altitude,
    compass: azimuthToCompass(sunHor.azimuth),
    magnitude: -26.74,
    color: '#fde68a',
    description: 'Central G-type main-sequence star of the Solar System. Never observe directly without solar filtration.',
  });

  // Moon
  const moonEq = Astronomy.Equator(Astronomy.Body.Moon, date, observer, true, true);
  const moonHor = Astronomy.Horizon(date, observer, moonEq.ra, moonEq.dec, 'normal');
  const moonIllum = Astronomy.Illumination(Astronomy.Body.Moon, date);
  objects.push({
    id: 'moon',
    name: 'Moon',
    type: 'moon',
    constellation: Astronomy.Constellation(moonEq.ra, moonEq.dec).name,
    raHours: moonEq.ra,
    decDeg: moonEq.dec,
    azimuthDeg: moonHor.azimuth,
    altitudeDeg: moonHor.altitude,
    compass: azimuthToCompass(moonHor.azimuth),
    magnitude: Number(moonIllum.mag.toFixed(2)),
    color: '#e2e8f0',
    description: `Earth’s natural satellite, currently ${Math.round(moonIllum.phase_fraction * 100)}% illuminated (${getMoonPhaseName(Astronomy.MoonPhase(date))}).`,
  });

  // Planets
  for (const p of PLANET_BODIES) {
    const eq = Astronomy.Equator(p.body, date, observer, true, true);
    const hor = Astronomy.Horizon(date, observer, eq.ra, eq.dec, 'normal');
    const illum = Astronomy.Illumination(p.body, date);
    const constell = Astronomy.Constellation(eq.ra, eq.dec);
    objects.push({
      id: p.name.toLowerCase(),
      name: p.name,
      type: 'planet',
      constellation: constell.name,
      raHours: eq.ra,
      decDeg: eq.dec,
      azimuthDeg: hor.azimuth,
      altitudeDeg: hor.altitude,
      compass: azimuthToCompass(hor.azimuth),
      magnitude: Number(illum.mag.toFixed(2)),
      color: p.color,
      description: `${p.name} currently lies in ${constell.name} at ${illum.geo_dist.toFixed(3)} AU from Earth.`,
    });
  }

  // Bright Catalog Stars
  for (const s of BRIGHT_STARS) {
    const hor = Astronomy.Horizon(date, observer, s.raHours, s.decDeg, 'normal');
    objects.push({
      id: s.id,
      name: s.name,
      type: 'star',
      constellation: s.constellation,
      raHours: s.raHours,
      decDeg: s.decDeg,
      azimuthDeg: hor.azimuth,
      altitudeDeg: hor.altitude,
      compass: azimuthToCompass(hor.azimuth),
      magnitude: s.magnitude,
      color: s.color,
      description: s.description,
    });
  }

  return objects;
}

export function computeAltitudeCurve(
  event: CelestialEvent,
  lat: number,
  lon: number
): Array<{ label: string; hourOffset: number; altitudeDeg: number; iso: string }> {
  const observer = new Astronomy.Observer(lat, lon, 0);
  const baseDate = new Date(event.dateIso);
  const points: Array<{ label: string; hourOffset: number; altitudeDeg: number; iso: string }> = [];

  const bodyMap: Record<string, Astronomy.Body> = {
    jupiter: Astronomy.Body.Jupiter,
    saturn: Astronomy.Body.Saturn,
    mars: Astronomy.Body.Mars,
    venus: Astronomy.Body.Venus,
    mercury: Astronomy.Body.Mercury,
    uranus: Astronomy.Body.Uranus,
    neptune: Astronomy.Body.Neptune,
  };

  let targetBody: Astronomy.Body | null = null;
  if (event.category === 'lunar-eclipse') targetBody = Astronomy.Body.Moon;
  else if (event.category === 'solar-eclipse') targetBody = Astronomy.Body.Sun;
  else {
    const lower = event.name.toLowerCase();
    for (const key of Object.keys(bodyMap)) {
      if (lower.includes(key)) {
        targetBody = bodyMap[key];
        break;
      }
    }
  }

  if (!targetBody && typeof event.radiantRaHours !== 'number') {
    return [];
  }

  for (let offset = -12; offset <= 12; offset += 2) {
    const t = new Date(baseDate.getTime() + offset * 3600 * 1000);
    let alt = 0;
    if (targetBody) {
      const eq = Astronomy.Equator(targetBody, t, observer, true, true);
      alt = Astronomy.Horizon(t, observer, eq.ra, eq.dec, 'normal').altitude;
    } else if (typeof event.radiantRaHours === 'number' && typeof event.radiantDecDeg === 'number') {
      alt = Astronomy.Horizon(t, observer, event.radiantRaHours, event.radiantDecDeg, 'normal').altitude;
    }
    points.push({
      label: offset === 0 ? 'Peak' : `${offset > 0 ? '+' : ''}${offset}h`,
      hourOffset: offset,
      altitudeDeg: Number(alt.toFixed(1)),
      iso: t.toISOString(),
    });
  }

  return points;
}
