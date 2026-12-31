import { useState } from 'react';
import { ArrowLeft, ArrowRight, Bell, Check } from 'lucide-react';
import {
  ALL_EVENT_CATEGORIES,
  EVENT_CATEGORY_META,
  type EventCategory,
  type ExplanationLevel,
  type UserPreferences,
} from '../types/skycast';
import { LocationSearch } from './LocationSearch';
import {
  getNotificationSupport,
  requestBrowserNotificationPermission,
} from '../lib/notifications';
import { StarfieldCanvas } from './StarfieldCanvas';

interface OnboardingFlowProps {
  initialPrefs: UserPreferences;
  userEmail: string | null;
  authLoading: boolean;
  onGoogleSignIn: () => Promise<void>;
  onComplete: (prefs: UserPreferences) => void;
}

export function OnboardingFlow({
  initialPrefs,
  onComplete,
}: OnboardingFlowProps) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<UserPreferences>(initialPrefs);
  const [permState, setPermState] = useState(getNotificationSupport());

  const toggleCategory = (cat: EventCategory) => {
    setDraft((prev) => {
      const exists = prev.preferredCategories.includes(cat);
      const next = exists
        ? prev.preferredCategories.filter((c) => c !== cat)
        : [...prev.preferredCategories, cat];
      return { ...prev, preferredCategories: next };
    });
  };

  const handleRequestNotifications = async () => {
    const result = await requestBrowserNotificationPermission();
    setPermState(result);
    setDraft((prev) => ({ ...prev, remindersEnabled: result === 'granted' }));
  };

  const stepTitles = [
    'Where are you looking up from?',
    'What sounds fun to see?',
    'How simple should we keep it?',
  ];

  const stepSubtitles = [
    'We only need your city to show what is above you tonight. No sign-in required.',
    'Pick anything you are curious about so we can highlight it for you.',
    'You can change this anytime in Settings.',
  ];

  const finishOnboarding = () => {
    onComplete({
      ...draft,
      displayName: draft.displayName.trim(),
      onboardingCompleted: true,
    });
  };

  return (
    <div className="min-h-screen bg-[#05070B] text-[#F2F4F8] relative overflow-x-clip flex items-center justify-center p-5 md:p-10">
      <div className="absolute inset-0 pointer-events-none">
        <img
          src="/src/assets/images/hero_observatory_night_1798651312662.jpg"
          alt="Deep night sky filled with stars"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-35"
        />
        <StarfieldCanvas className="absolute inset-0 w-full h-full" density={70} />
        <div className="absolute inset-0 bg-gradient-to-t from-[#05070B] via-[#05070B]/82 to-[#05070B]/70" />
      </div>

      <div className="relative z-10 w-full max-w-2xl bg-[#090D16]/94 backdrop-blur-md border border-white/[0.12] rounded-2xl p-6 md:p-11">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div className="space-y-2">
            <p className="font-sans text-xs font-semibold tracking-[0.26em] text-[#D4AF6A]">
              SKYCAST · STEP {step + 1} OF 3
            </p>
            <h1 className="font-serif text-3xl md:text-4xl text-white leading-tight">
              {stepTitles[step]}
            </h1>
            <p className="text-base text-[#B2B9CC]">{stepSubtitles[step]}</p>
          </div>
          <button
            type="button"
            onClick={finishOnboarding}
            className="text-sm text-[#B2B9CC] hover:text-white underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[40px] px-1"
          >
            Skip
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-8">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={`h-1 rounded-full transition-colors ${
                i <= step ? 'bg-[#D4AF6A]' : 'bg-white/[0.12]'
              }`}
            />
          ))}
        </div>

        {step === 0 ? (
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-[#E6EAF4] mb-2">
                Your city
              </label>
              <LocationSearch
                currentLocationName={draft.locationName}
                onSelect={(loc) =>
                  setDraft((prev) => ({
                    ...prev,
                    locationName: loc.label,
                    latitude: loc.latitude,
                    longitude: loc.longitude,
                    timezone: loc.timezone,
                  }))
                }
              />
            </div>

            <div>
              <label htmlFor="onb-name" className="block text-sm font-medium text-[#E6EAF4] mb-2">
                First name (optional)
              </label>
              <input
                id="onb-name"
                type="text"
                maxLength={80}
                value={draft.displayName}
                onChange={(e) => setDraft((prev) => ({ ...prev, displayName: e.target.value }))}
                placeholder="e.g. Sam"
                className="w-full bg-[#0B101C] border border-white/[0.16] focus:border-[#D4AF6A] rounded-lg px-4 min-h-[46px] text-base text-white placeholder:text-[#778096] outline-none transition-colors"
              />
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ALL_EVENT_CATEGORIES.map((cat) => {
              const active = draft.preferredCategories.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCategory(cat)}
                  className={`flex items-center justify-between px-4 min-h-[50px] rounded-lg border text-left text-base transition-colors ${
                    active
                      ? 'border-[#D4AF6A] bg-[#D4AF6A]/12 text-white font-medium'
                      : 'border-white/[0.12] text-[#C4CBE0] hover:border-white/[0.28]'
                  }`}
                >
                  <span>{EVENT_CATEGORY_META[cat].label}</span>
                  {active ? <Check className="w-4 h-4 text-[#D4AF6A] shrink-0" /> : null}
                </button>
              );
            })}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    id: 'beginner',
                    title: 'Beginner',
                    desc: 'Plain words. Tells you where to look and if you need a telescope.',
                  },
                  {
                    id: 'intermediate',
                    title: 'Curious',
                    desc: 'Plain language with extra timing and binocular tips.',
                  },
                  {
                    id: 'advanced',
                    title: 'Experienced',
                    desc: 'Full astronomy terms and sky coordinates.',
                  },
                ] as Array<{ id: ExplanationLevel; title: string; desc: string }>
              ).map((opt) => {
                const active = draft.explanationLevel === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, explanationLevel: opt.id }))}
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      active
                        ? 'border-[#D4AF6A] bg-[#D4AF6A]/12 text-white'
                        : 'border-white/[0.12] text-[#C4CBE0] hover:border-white/[0.28]'
                    }`}
                  >
                    <p className="font-serif text-2xl mb-1.5">{opt.title}</p>
                    <p className="text-sm text-[#B2B9CC] leading-relaxed">{opt.desc}</p>
                  </button>
                );
              })}
            </div>

            <div className="pt-6 border-t border-white/[0.1] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-base font-medium text-white">Event alerts (optional)</p>
                <p className="text-sm text-[#98A1B8] mt-0.5">
                  Get a browser heads-up before something good is in the sky.
                </p>
              </div>
              {permState === 'granted' ? (
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, remindersEnabled: !prev.remindersEnabled }))
                  }
                  className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg text-sm border transition-colors whitespace-nowrap shrink-0 ${
                    draft.remindersEnabled
                      ? 'border-[#D4AF6A] text-[#D4AF6A]'
                      : 'border-white/[0.16] text-[#C4CBE0]'
                  }`}
                >
                  <Bell className="w-4 h-4" />
                  {draft.remindersEnabled ? 'Alerts on' : 'Alerts off'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRequestNotifications}
                  disabled={permState === 'unsupported' || permState === 'denied'}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg border border-white/[0.2] hover:border-[#D4AF6A] text-sm text-white disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <Bell className="w-4 h-4 text-[#D4AF6A]" />
                  {permState === 'denied'
                    ? 'Blocked in browser'
                    : permState === 'unsupported'
                      ? 'Not supported'
                      : 'Turn on alerts'}
                </button>
              )}
            </div>
          </div>
        ) : null}

        <div className="mt-10 pt-6 border-t border-white/[0.1] flex items-center justify-between gap-4">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="inline-flex items-center gap-2 min-h-[46px] px-3 text-sm font-medium text-[#C4CBE0] hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
          ) : (
            <button
              type="button"
              onClick={finishOnboarding}
              className="min-h-[46px] px-3 text-sm text-[#98A1B8] hover:text-white transition-colors"
            >
              Skip for now
            </button>
          )}

          {step < 2 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-2.5 px-7 min-h-[48px] rounded-full bg-[#F2F4F8] hover:bg-white text-[#05070B] text-base font-medium transition-colors"
            >
              Next
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={finishOnboarding}
              className="inline-flex items-center gap-2.5 px-7 min-h-[48px] rounded-full bg-[#D4AF6A] hover:bg-[#E1BE7D] text-[#05070B] text-base font-medium transition-colors"
            >
              See tonight’s sky
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
