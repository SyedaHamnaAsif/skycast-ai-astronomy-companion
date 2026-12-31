import { useState } from 'react';
import { Award, CheckCircle2, ChevronDown, ChevronUp, HelpCircle, Loader2, Sparkles, Trophy } from 'lucide-react';
import type { QuestMission, QuestProgress } from '../lib/skyQuest';

export interface QuestCelebration {
  badgeName: string;
  missionTitle: string;
  objectName: string;
  fact: string | null;
  factLoading: boolean;
  factSlow: boolean;
  factError: string | null;
}

interface SkyQuestPanelProps {
  missions: QuestMission[];
  progress: QuestProgress;
  celebration: QuestCelebration | null;
  isDaytime: boolean;
  onDismissCelebration: () => void;
  onResetProgress: () => void;
}

export function SkyQuestPanel({
  missions,
  progress,
  celebration,
  isDaytime,
  onDismissCelebration,
  onResetProgress,
}: SkyQuestPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [shownHints, setShownHints] = useState<Set<string>>(new Set());

  const completedSet = new Set(progress.completedMissionIds);
  const liveCompletedCount = missions.filter((m) => completedSet.has(m.id)).length;
  const totalBadges = progress.earnedBadges.length;

  const toggleHint = (missionId: string) => {
    setShownHints((prev) => {
      const next = new Set(prev);
      if (next.has(missionId)) next.delete(missionId);
      else next.add(missionId);
      return next;
    });
  };

  return (
    <div className="space-y-3">
      {/* Live Celebration Banner when a badge is earned */}
      {celebration ? (
        <div
          role="status"
          aria-live="polite"
          className="animate-skycast-rise-in rounded-2xl bg-[#13110A] border border-[#D4AF6A]/60 p-5 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#D4AF6A]/20 flex items-center justify-center shrink-0">
                <Award className="w-5 h-5 text-[#F0CC83]" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D4AF6A]">
                  Badge Unlocked
                </p>
                <p className="font-serif text-2xl text-white leading-tight">
                  {celebration.badgeName}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissCelebration}
              className="text-xs text-[#C7B892] hover:text-white px-2 py-1"
            >
              Done
            </button>
          </div>

          <p className="text-sm text-[#EAE4D3]">
            You completed <span className="font-medium text-white">{celebration.missionTitle}</span> by
            spotting <span className="font-medium text-white">{celebration.objectName}</span>.
          </p>

          {celebration.factLoading ? (
            <div className="flex items-center gap-2 text-xs text-[#D4C5A1] pt-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>
                {celebration.factSlow
                  ? 'Still fetching a quick astronomy fact…'
                  : 'Loading a short AI fact…'}
              </span>
            </div>
          ) : celebration.fact ? (
            <div className="flex items-start gap-2 text-sm text-[#F4ECDC] pt-1.5 border-t border-[#D4AF6A]/20 leading-relaxed">
              <Sparkles className="w-4 h-4 text-[#D4AF6A] shrink-0 mt-0.5" />
              <p>{celebration.fact}</p>
            </div>
          ) : celebration.factError ? (
            <p className="text-xs text-[#C8B996] pt-1">{celebration.factError}</p>
          ) : null}
        </div>
      ) : null}

      {/* Compact Collapsible Sky Quest Drawer */}
      <section
        aria-label="Sky Quest missions"
        className="rounded-2xl bg-[#090D16] border border-white/[0.12] overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="w-full px-5 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Trophy className="w-4 h-4 text-[#D4AF6A] shrink-0" />
            <div className="min-w-0">
              <span className="text-sm font-semibold text-white">Sky Quest</span>
              <span className="text-xs text-[#9FA9BF] ml-2.5">
                {missions.length > 0
                  ? `${liveCompletedCount}/${missions.length} tonight`
                  : `${totalBadges} badge${totalBadges === 1 ? '' : 's'}`}
              </span>
            </div>
          </div>
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-[#A9B2C7] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#A9B2C7] shrink-0" />
          )}
        </button>

        {expanded ? (
          <div className="px-5 pb-5 pt-2 border-t border-white/[0.08] space-y-4">
            <p className="text-xs text-[#A9B2C7] leading-relaxed">
              Tap real objects visible above you right now to unlock badges. Progress saves on this device — no sign-in needed.
            </p>

            {isDaytime && missions.length === 0 ? (
              <p className="text-sm text-[#D8C59B] py-2">
                It is bright daytime right now, so night-sky missions are paused. Slide the time bar forward to evening to start a Sky Quest.
              </p>
            ) : missions.length === 0 ? (
              <p className="text-sm text-[#A9B2C7] py-2">
                No bright mission targets are above the horizon at this moment. Try sliding the time bar ahead a couple of hours.
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.07]">
                {missions.map((mission) => {
                  const done = completedSet.has(mission.id);
                  const hintOpen = shownHints.has(mission.id);
                  const countText =
                    mission.id === 'explorer-trio' && !done
                      ? `${Math.min(progress.spottedObjectIds.length, mission.requiredCount ?? 3)}/${
                          mission.requiredCount ?? 3
                        }`
                      : null;

                  return (
                    <li key={mission.id} className="py-3.5 first:pt-1 last:pb-1 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {done ? (
                            <CheckCircle2 className="w-4 h-4 text-[#D4AF6A] shrink-0 mt-0.5" />
                          ) : (
                            <span className="w-4 h-4 rounded-full border border-white/[0.28] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p
                              className={`text-sm font-medium ${
                                done ? 'text-[#E7CE93]' : 'text-white'
                              }`}
                            >
                              {mission.title}
                              {countText ? (
                                <span className="ml-2 text-xs text-[#D4AF6A] font-normal tabular-nums">
                                  {countText}
                                </span>
                              ) : null}
                            </p>
                            <p className="text-xs text-[#9FA9BF] mt-0.5 leading-relaxed">
                              {done ? `Badge earned: ${mission.badgeName}` : mission.goal}
                            </p>
                          </div>
                        </div>

                        {!done ? (
                          <button
                            type="button"
                            onClick={() => toggleHint(mission.id)}
                            aria-label={`Show hint for ${mission.title}`}
                            className="inline-flex items-center gap-1 shrink-0 min-h-[32px] px-2.5 rounded-full border border-white/[0.14] text-xs text-[#C7D0E4] hover:border-[#D4AF6A] hover:text-white transition-colors"
                          >
                            <HelpCircle className="w-3.5 h-3.5" />
                            <span>Hint</span>
                          </button>
                        ) : null}
                      </div>

                      {!done && hintOpen ? (
                        <p className="text-xs text-[#F0CC83] pl-6.5 leading-relaxed">
                          {mission.hint}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}

            {progress.earnedBadges.length > 0 ? (
              <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#D4AF6A]">
                    Your Badges ({progress.earnedBadges.length})
                  </p>
                  <button
                    type="button"
                    onClick={onResetProgress}
                    className="text-[11px] text-[#8E98AF] hover:text-white underline-offset-2 hover:underline"
                  >
                    Reset progress
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {progress.earnedBadges.map((b) => (
                    <span
                      key={b.missionId}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF6A]/12 border border-[#D4AF6A]/35 text-xs font-medium text-[#F2D593]"
                    >
                      <Award className="w-3.5 h-3.5" />
                      {b.badgeName}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
