import type { UserPreferences } from '../types/skycast';

export const LOCAL_MANUAL_LOCATION_KEY = 'skycast_manual_location_v1';

export interface SavedManualLocation {
  label: string;
  latitude: number;
  longitude: number;
  timezone: string;
  updatedAt: number;
}

/**
 * Detects the old hardcoded San Francisco default so we never mistake an
 * unchosen fallback for a real user selection.
 */
export function isLegacyDefaultSanFrancisco(
  locationName: string,
  latitude: number,
  longitude: number
): boolean {
  const normalized = locationName.trim().toLowerCase();
  const matchesName =
    normalized === 'san francisco, california, united states' ||
    normalized === 'san francisco, united states' ||
    normalized === 'san francisco';
  const matchesCoords =
    Math.abs(latitude - 37.7749) < 0.002 && Math.abs(longitude - -122.4194) < 0.002;
  return matchesName && matchesCoords;
}

export function isValidCoords(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function loadSavedManualLocation(): SavedManualLocation | null {
  try {
    const raw = localStorage.getItem(LOCAL_MANUAL_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedManualLocation>;
    if (
      typeof parsed.label !== 'string' ||
      !parsed.label.trim() ||
      typeof parsed.latitude !== 'number' ||
      typeof parsed.longitude !== 'number' ||
      !isValidCoords(parsed.latitude, parsed.longitude)
    ) {
      return null;
    }
    return {
      label: parsed.label.trim(),
      latitude: parsed.latitude,
      longitude: parsed.longitude,
      timezone:
        typeof parsed.timezone === 'string' && parsed.timezone.trim()
          ? parsed.timezone.trim()
          : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveManualLocation(loc: {
  label: string;
  latitude: number;
  longitude: number;
  timezone: string;
}): SavedManualLocation {
  const record: SavedManualLocation = {
    label: loc.label.trim(),
    latitude: loc.latitude,
    longitude: loc.longitude,
    timezone: loc.timezone?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(LOCAL_MANUAL_LOCATION_KEY, JSON.stringify(record));
  } catch {
    // ignore storage quota errors
  }
  return record;
}

export function hasChosenLocation(prefs: Pick<UserPreferences, 'locationName' | 'latitude' | 'longitude'>): boolean {
  return Boolean(
    prefs.locationName.trim() && isValidCoords(prefs.latitude, prefs.longitude)
  );
}
