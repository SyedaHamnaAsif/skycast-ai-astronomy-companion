export function sanitizeId(input: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || 'item';
}

export function azimuthToCompass(azDeg: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const normalized = ((azDeg % 360) + 360) % 360;
  return dirs[Math.round(normalized / 22.5) % 16];
}

export function formatLocalTime(iso: string | null | undefined, timezone: string): string {
  if (!iso) return 'Unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unavailable';
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timezone || 'UTC',
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
}

export function formatLocalDate(iso: string | null | undefined, timezone: string): string {
  if (!iso) return 'Unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unavailable';
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timezone || 'UTC',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(d);
  } catch {
    return d.toLocaleDateString();
  }
}

export function formatLocalDateTime(iso: string | null | undefined, timezone: string): string {
  if (!iso) return 'Unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unavailable';
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timezone || 'UTC',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function formatRelativeDays(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays === -1) return 'Yesterday';
  if (diffDays > 1) return `In ${diffDays} days`;
  return `${Math.abs(diffDays)} days ago`;
}

export function formatRa(raHours: number): string {
  const h = ((raHours % 24) + 24) % 24;
  const hrs = Math.floor(h);
  const mins = Math.round((h - hrs) * 60);
  return `${String(hrs).padStart(2, '0')}h ${String(mins % 60).padStart(2, '0')}m`;
}

export function formatDec(decDeg: number): string {
  const sign = decDeg >= 0 ? '+' : '−';
  const abs = Math.abs(decDeg);
  const deg = Math.floor(abs);
  const min = Math.round((abs - deg) * 60);
  return `${sign}${String(deg).padStart(2, '0')}° ${String(min % 60).padStart(2, '0')}′`;
}

export function describeWeatherCode(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog / mist';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 85 && code <= 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Mixed conditions';
}

export function describeCloudQuality(cloudPct: number): string {
  if (cloudPct <= 15) return 'Excellent transparency';
  if (cloudPct <= 35) return 'Mostly favorable';
  if (cloudPct <= 60) return 'Partial cloud interference';
  if (cloudPct <= 85) return 'Mostly cloudy';
  return 'Obscured sky';
}

export function getTimeGreeting(name: string, timezone: string): string {
  let hour = new Date().getHours();
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'UTC',
      hour: 'numeric',
      hour12: false,
    }).formatToParts(new Date());
    const h = parts.find((p) => p.type === 'hour')?.value;
    if (h) hour = Number(h);
  } catch {
    // keep local hour
  }
  const cleanName = name.trim();
  const suffix = cleanName && cleanName !== 'Observer' ? `, ${cleanName}` : '';
  if (hour >= 5 && hour < 12) return `Good morning${suffix}`;
  if (hour >= 12 && hour < 17) return `Good afternoon${suffix}`;
  if (hour >= 17 && hour < 21) return `Good evening${suffix}`;
  return `Clear skies${suffix}`;
}

export function altitudeToPlainHeight(altDeg: number): string {
  if (altDeg < 0) return 'below the horizon';
  if (altDeg < 12) return 'very low near the horizon';
  if (altDeg < 28) return 'low';
  if (altDeg < 55) return 'halfway up';
  if (altDeg < 78) return 'high';
  return 'almost straight overhead';
}

export function compassToPlainDirection(azDeg: number): string {
  const dirs = [
    'north',
    'northeast',
    'east',
    'southeast',
    'south',
    'southwest',
    'west',
    'northwest',
  ];
  const normalized = ((azDeg % 360) + 360) % 360;
  return dirs[Math.round(normalized / 45) % 8];
}

export function describeWhereToLook(altDeg: number, azDeg: number): string {
  const dir = compassToPlainDirection(azDeg);
  if (altDeg < 0) {
    return `Not visible yet (towards the ${dir})`;
  }
  const height = altitudeToPlainHeight(altDeg);
  if (height === 'almost straight overhead') {
    return 'Almost straight overhead';
  }
  const sentence = `${height} in the ${dir}`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

export function describeEquipmentNeeded(name: string, magnitude: number | null): string {
  const lower = name.toLowerCase();
  if (
    lower === 'moon' ||
    lower === 'sun' ||
    lower === 'venus' ||
    lower === 'jupiter' ||
    lower === 'mars' ||
    lower === 'saturn'
  ) {
    return 'No telescope needed — look with your eyes';
  }
  if (magnitude === null) {
    return 'Best checked with binoculars or a small telescope';
  }
  if (magnitude <= 2.6) {
    return 'No telescope needed — look with your eyes';
  }
  if (magnitude <= 5.8) {
    return 'Binoculars help';
  }
  return 'Telescope recommended';
}

export function describePlainBrightness(magnitude: number | null): string {
  if (magnitude === null) return 'Varies';
  if (magnitude <= -3.5) return 'Extremely bright';
  if (magnitude <= -1.0) return 'Very bright — hard to miss';
  if (magnitude <= 1.0) return 'Bright and easy to spot';
  if (magnitude <= 2.6) return 'Clearly visible in a normal sky';
  if (magnitude <= 5.0) return 'Faint — best away from streetlights';
  return 'Very faint — needs optical aid';
}

export function getObjectImageUrl(name: string, type?: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('jupiter')) return '/src/assets/images/planet_jupiter_1798653829563.jpg';
  if (lower.includes('saturn')) return '/src/assets/images/planet_saturn_1798653828981.jpg';
  if (lower.includes('mars')) return '/src/assets/images/planet_mars_1798653830193.jpg';
  if (lower.includes('venus')) return '/src/assets/images/planet_venus_1798653830731.jpg';
  if (type === 'star' || lower.includes('orion') || lower.includes('sirius')) {
    return '/src/assets/images/bright_stars_orion_1798653831153.jpg';
  }
  return '/src/assets/images/bright_stars_orion_1798653831153.jpg';
}

export interface TonightVerdict {
  rating: 'Great' | 'Okay' | 'Poor' | 'Check outside';
  headline: string;
  reason: string;
  tone: 'great' | 'okay' | 'poor' | 'unknown';
}

export function computeTonightVerdict(
  weather: {
    available: boolean;
    current?: {
      cloudCover: number;
      precipitationMm: number;
      weatherCode: number;
      visibilityKm: number | null;
    };
  } | null,
  weatherLoading: boolean,
  moonIlluminationPct: number,
  moonPhaseName: string
): TonightVerdict {
  if (weatherLoading) {
    return {
      rating: 'Check outside',
      headline: 'Checking tonight’s sky…',
      reason: 'Looking up live cloud cover and Moon brightness for your city.',
      tone: 'unknown',
    };
  }

  if (!weather?.available || !weather.current) {
    return {
      rating: 'Check outside',
      headline: 'Step outside to check the clouds',
      reason: `Live weather isn’t available right now. The Moon is ${moonIlluminationPct}% lit (${moonPhaseName.toLowerCase()}).`,
      tone: 'unknown',
    };
  }

  const cloud = Math.round(weather.current.cloudCover);
  const precip = weather.current.precipitationMm;
  const visKm = weather.current.visibilityKm;

  if (precip >= 0.4 || weather.current.weatherCode >= 61) {
    return {
      rating: 'Poor',
      headline: 'Poor night for stargazing',
      reason: `${describeWeatherCode(weather.current.weatherCode)} and ${cloud}% cloud cover are blocking the stars right now.`,
      tone: 'poor',
    };
  }

  if (cloud >= 70) {
    return {
      rating: 'Poor',
      headline: 'Poor night for stargazing',
      reason: `Heavy cloud cover (${cloud}%) is hiding most of the sky right now.`,
      tone: 'poor',
    };
  }

  if (cloud <= 25 && (visKm === null || visKm >= 8)) {
    if (moonIlluminationPct <= 45) {
      return {
        rating: 'Great',
        headline: 'Great night for stargazing',
        reason: `Mostly clear skies (${cloud}% clouds) and a dim ${moonIlluminationPct}% Moon make stars easy to see.`,
        tone: 'great',
      };
    }
    return {
      rating: 'Great',
      headline: 'Great night for stargazing',
      reason: `Clear skies (${cloud}% clouds). The bright ${moonIlluminationPct}% Moon will wash out faint stars, but planets look sharp.`,
      tone: 'great',
    };
  }

  return {
    rating: 'Okay',
    headline: 'Okay night for stargazing',
    reason: `Partly cloudy (${cloud}% clouds) with a ${moonIlluminationPct}% Moon — look for bright sights in clear gaps.`,
    tone: 'okay',
  };
}

