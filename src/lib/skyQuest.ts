import { describeWhereToLook } from './format';
import type { SkyMapObject } from '../types/skycast';

export const SKY_QUEST_STORAGE_KEY = 'skycast_quest_v1';

export type QuestMissionId =
  | 'find-moon'
  | 'spot-planet'
  | 'find-polaris'
  | 'spot-bright-star'
  | 'explorer-trio';

export interface QuestMission {
  id: QuestMissionId;
  title: string;
  goal: string;
  badgeName: string;
  hint: string;
  /** Exact matching object IDs when applicable; empty for multi-find mission */
  targetIds: string[];
  requiredCount?: number;
  /** Display target used when asking Gemini for a post-mission fact */
  sampleObject: SkyMapObject;
}

export interface QuestProgress {
  completedMissionIds: QuestMissionId[];
  earnedBadges: Array<{
    missionId: QuestMissionId;
    badgeName: string;
    objectName: string;
    completedAtIso: string;
  }>;
  spottedObjectIds: string[];
}

export const EMPTY_QUEST_PROGRESS: QuestProgress = {
  completedMissionIds: [],
  earnedBadges: [],
  spottedObjectIds: [],
};

export function loadQuestProgress(): QuestProgress {
  try {
    const raw = localStorage.getItem(SKY_QUEST_STORAGE_KEY);
    if (!raw) return EMPTY_QUEST_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<QuestProgress>;
    return {
      completedMissionIds: Array.isArray(parsed.completedMissionIds)
        ? parsed.completedMissionIds
        : [],
      earnedBadges: Array.isArray(parsed.earnedBadges) ? parsed.earnedBadges : [],
      spottedObjectIds: Array.isArray(parsed.spottedObjectIds) ? parsed.spottedObjectIds : [],
    };
  } catch {
    return EMPTY_QUEST_PROGRESS;
  }
}

export function saveQuestProgress(progress: QuestProgress): void {
  try {
    localStorage.setItem(SKY_QUEST_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

/**
 * Generates Sky Quest missions STRICTLY from objects currently above the horizon (>= 0 deg).
 * Never creates a mission for a planet, Moon, or star that is currently below the horizon.
 */
export function buildLiveQuestMissions(aboveHorizon: SkyMapObject[]): QuestMission[] {
  const nonSun = aboveHorizon.filter((o) => o.type !== 'sun' && o.altitudeDeg >= 0);
  if (nonSun.length === 0) return [];

  const missions: QuestMission[] = [];

  const moon = nonSun.find((o) => o.id === 'moon');
  if (moon) {
    missions.push({
      id: 'find-moon',
      title: 'Find the Moon',
      goal: 'Tap the Moon on the Sky Map while it is above your horizon.',
      badgeName: 'Lunar Spotter',
      hint: `Look ${describeWhereToLook(moon.altitudeDeg, moon.azimuthDeg).toLowerCase()}.`,
      targetIds: ['moon'],
      sampleObject: moon,
    });
  }

  const visiblePlanets = nonSun
    .filter((o) => o.type === 'planet' && o.altitudeDeg >= 4)
    .sort((a, b) => (a.magnitude ?? 99) - (b.magnitude ?? 99));
  if (visiblePlanets.length > 0) {
    const brightestPlanet = visiblePlanets[0];
    missions.push({
      id: 'spot-planet',
      title: 'Spot a bright planet',
      goal:
        visiblePlanets.length === 1
          ? `Find ${brightestPlanet.name} above the horizon right now.`
          : `Find any bright planet visible now (${visiblePlanets
              .slice(0, 3)
              .map((p) => p.name)
              .join(', ')}).`,
      badgeName: 'Planet Hunter',
      hint: `Try looking ${describeWhereToLook(
        brightestPlanet.altitudeDeg,
        brightestPlanet.azimuthDeg
      ).toLowerCase()}.`,
      targetIds: visiblePlanets.map((p) => p.id),
      sampleObject: brightestPlanet,
    });
  }

  const polaris = nonSun.find((o) => o.id === 'polaris' && o.altitudeDeg >= 5);
  if (polaris) {
    missions.push({
      id: 'find-polaris',
      title: 'Find the North Star',
      goal: 'Tap Polaris, the steady guide star near the north sky.',
      badgeName: 'Wayfinder',
      hint: `Look ${describeWhereToLook(polaris.altitudeDeg, polaris.azimuthDeg).toLowerCase()}.`,
      targetIds: ['polaris'],
      sampleObject: polaris,
    });
  }

  const brightStars = nonSun
    .filter((o) => o.type === 'star' && o.id !== 'polaris' && (o.magnitude ?? 99) <= 1.5 && o.altitudeDeg >= 10)
    .sort((a, b) => (a.magnitude ?? 99) - (b.magnitude ?? 99));
  if (brightStars.length > 0) {
    const topStar = brightStars[0];
    missions.push({
      id: 'spot-bright-star',
      title: 'Spot a bright star',
      goal: `Tap one of the brightest stars overhead right now (like ${topStar.name}).`,
      badgeName: 'Star Seeker',
      hint: `A bright one is ${describeWhereToLook(
        topStar.altitudeDeg,
        topStar.azimuthDeg
      ).toLowerCase()}.`,
      targetIds: brightStars.slice(0, 5).map((s) => s.id),
      sampleObject: topStar,
    });
  }

  if (nonSun.length >= 3) {
    missions.push({
      id: 'explorer-trio',
      title: 'Spot 3 sky objects',
      goal: 'Tap 3 different Moon, planet, or bright star dots above your horizon.',
      badgeName: 'Night Explorer',
      hint: 'Pick any three glowing dots inside the sky dome to earn this badge.',
      targetIds: [],
      requiredCount: 3,
      sampleObject: nonSun[0],
    });
  }

  return missions;
}
