export type NavPage =
  | 'dashboard'
  | 'calendar'
  | 'event-detail'
  | 'sky-map'
  | 'solar-system'
  | 'birthday-sky'
  | 'assistant'
  | 'planner'
  | 'settings';

export type ExplanationLevel = 'beginner' | 'intermediate' | 'advanced';

export type EventCategory =
  | 'solar-eclipse'
  | 'lunar-eclipse'
  | 'meteor-shower'
  | 'conjunction'
  | 'opposition'
  | 'comet'
  | 'asteroid'
  | 'occultation'
  | 'iss-pass';

export interface CelestialEvent {
  id: string;
  name: string;
  category: EventCategory;
  dateIso: string;
  endDateIso?: string;
  timePrecision: 'exact' | 'peak-window' | 'date';
  description: string;
  cause: string;
  visibilityStatus: 'visible' | 'possible' | 'not-visible' | 'unknown';
  visibilitySummary: string;
  bestWindow?: string;
  direction?: string;
  altitudeDeg?: number | null;
  azimuthDeg?: number | null;
  magnitude?: number | null;
  moonIlluminationPct?: number | null;
  importance: 'major' | 'notable' | 'routine';
  equipment: string;
  guidance: string;
  source: string;
  externalUrl?: string;
  imageUrl?: string;
  calculatedFacts: Array<{ label: string; value: string }>;
  peakZhr?: number;
  parentBody?: string;
  radiantRaHours?: number;
  radiantDecDeg?: number;
}

export interface SkyTonightData {
  calculatedAtIso: string;
  moonPhaseName: string;
  moonPhaseAngleDeg: number;
  moonIlluminationPct: number;
  moonAgeDays: number;
  sunriseIso: string | null;
  sunsetIso: string | null;
  moonriseIso: string | null;
  moonsetIso: string | null;
  nextNewMoonIso: string | null;
  nextFullMoonIso: string | null;
  visiblePlanets: Array<{
    name: string;
    altitudeDeg: number;
    azimuthDeg: number;
    compass: string;
    magnitude: number;
    distanceAu: number;
    constellation: string;
    riseIso: string | null;
    setIso: string | null;
    isUpNow: boolean;
  }>;
  source: string;
}

export interface WeatherData {
  available: boolean;
  source: string;
  fetchedAt?: string;
  timezone?: string;
  error?: string;
  current?: {
    time: string;
    temperatureC: number;
    apparentTemperatureC: number;
    humidity: number;
    cloudCover: number;
    cloudCoverLow: number;
    cloudCoverMid: number;
    cloudCoverHigh: number;
    windSpeedKmh: number;
    weatherCode: number;
    isDay: boolean;
    precipitationMm: number;
    visibilityKm: number | null;
  };
  hourly?: Array<{
    time: string;
    cloudCover: number | null;
    visibilityKm: number | null;
    temperatureC: number | null;
    humidity: number | null;
    precipitationProbability: number | null;
  }>;
}

export interface IssTelemetry {
  livePosition: {
    latitude: number;
    longitude: number;
    altitudeKm: number;
    velocityKmh: number;
    visibility: string;
    timestamp: string;
  } | null;
  positionSource: string;
  positionError: string | null;
  passesConfigured: boolean;
  passesSource: string | null;
  passes: Array<{
    id: string;
    startUtc: string;
    endUtc: string;
    durationSec: number;
    maxElevationDeg: number;
    startAzCompass: string;
    maxAzCompass: string;
    endAzCompass: string;
    magnitude: number;
  }>;
  passesError: string | null;
}

export interface UserPreferences {
  displayName: string;
  locationName: string;
  latitude: number;
  longitude: number;
  timezone: string;
  interests: string[];
  preferredCategories: EventCategory[];
  explanationLevel: ExplanationLevel;
  remindersEnabled: boolean;
  reminderLeadMinutes: number;
  onboardingCompleted: boolean;
  viewedEventIds: string[];
}

export interface SavedEventRecord {
  userId: string;
  eventId: string;
  eventName: string;
  category: EventCategory;
  eventDateIso: string;
  status: 'saved' | 'planned' | 'observed';
  notes: string;
  equipment: string;
  observedRating: number;
  observedAtIso: string;
  reminderMinutesBefore: number;
  reminderFired: boolean;
}

export interface JournalEntryRecord {
  id: string;
  userId: string;
  eventId: string;
  title: string;
  body: string;
  observedDateIso: string;
  skyCondition: string;
  locationName: string;
}

export interface AiEventExplanation {
  summary: string;
  whyItHappens: string;
  scientificInterest: string;
  observationAdvice: string;
  preparationChecklist: string[];
}

export interface AiRecommendation {
  eventId: string;
  headline: string;
  rationale: string;
  viewingNote: string;
}

export type EquipmentChoice = 'eyes' | 'binoculars' | 'telescope';

export interface NightPlanStop {
  name: string;
  bestTime: string;
  whereToLook: string;
  tip: string;
}

export interface NightPlan {
  verdict: string;
  bestWindow: string;
  summary: string;
  stops: NightPlanStop[];
  whatToBring: string[];
  safetyNote: string;
}

export interface SkyMapObject {
  id: string;
  name: string;
  type: 'sun' | 'moon' | 'planet' | 'star';
  constellation: string;
  raHours: number;
  decDeg: number;
  azimuthDeg: number;
  altitudeDeg: number;
  compass: string;
  magnitude: number | null;
  color: string;
  description: string;
}

export interface GeocodeResult {
  id: number;
  name: string;
  region: string;
  country: string;
  label: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export const EVENT_CATEGORY_META: Record<
  EventCategory,
  { label: string; shortLabel: string; imageUrl: string }
> = {
  'solar-eclipse': {
    label: 'Solar Eclipses',
    shortLabel: 'Solar Eclipse',
    imageUrl: '/src/assets/images/event_eclipse_1798651312056.jpg',
  },
  'lunar-eclipse': {
    label: 'Lunar Eclipses',
    shortLabel: 'Lunar Eclipse',
    imageUrl: '/src/assets/images/event_eclipse_1798651312056.jpg',
  },
  'meteor-shower': {
    label: 'Meteor Showers',
    shortLabel: 'Meteor Shower',
    imageUrl: '/src/assets/images/event_meteor_shower_1798651313044.jpg',
  },
  conjunction: {
    label: 'Planetary Conjunctions',
    shortLabel: 'Conjunction',
    imageUrl: '/src/assets/images/event_conjunction_1798651312967.jpg',
  },
  opposition: {
    label: 'Planetary Oppositions',
    shortLabel: 'Opposition',
    imageUrl: '/src/assets/images/event_conjunction_1798651312967.jpg',
  },
  comet: {
    label: 'Comets',
    shortLabel: 'Comet',
    imageUrl: '/src/assets/images/event_comet_1798651313791.jpg',
  },
  asteroid: {
    label: 'Asteroid Close Approaches',
    shortLabel: 'Asteroid',
    imageUrl: '/src/assets/images/event_comet_1798651313791.jpg',
  },
  occultation: {
    label: 'Lunar Occultations',
    shortLabel: 'Occultation',
    imageUrl: '/src/assets/images/event_conjunction_1798651312967.jpg',
  },
  'iss-pass': {
    label: 'ISS & Satellite Passes',
    shortLabel: 'ISS Pass',
    imageUrl: '/src/assets/images/event_iss_pass_1798651313656.jpg',
  },
};

export const INTEREST_OPTIONS = [
  'Naked-eye stargazing',
  'Astrophotography',
  'Deep-sky objects',
  'Planetary observation',
  'Meteor showers',
  'Eclipses & alignments',
  'Comets & asteroids',
  'Satellite tracking',
  'Astronomy science',
];

export const ALL_EVENT_CATEGORIES: EventCategory[] = [
  'solar-eclipse',
  'lunar-eclipse',
  'meteor-shower',
  'conjunction',
  'opposition',
  'comet',
  'asteroid',
  'occultation',
  'iss-pass',
];
