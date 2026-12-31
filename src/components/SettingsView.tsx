import { useEffect, useState } from 'react';
import { Bell, Check, LogIn, LogOut, RotateCcw } from 'lucide-react';
import {
  ALL_EVENT_CATEGORIES,
  EVENT_CATEGORY_META,
  INTEREST_OPTIONS,
  type EventCategory,
  type ExplanationLevel,
  type UserPreferences,
} from '../types/skycast';
import { LocationSearch } from './LocationSearch';
import {
  getNotificationSupport,
  requestBrowserNotificationPermission,
} from '../lib/notifications';

interface SettingsViewProps {
  prefs: UserPreferences;
  userEmail: string | null;
  authLoading: boolean;
  integrations: {
    gemini: boolean;
    nasaCustomKey: boolean;
    n2yoIssPasses: boolean;
    weatherOpenMeteo: boolean;
    jplComets: boolean;
    issLivePosition: boolean;
  } | null;
  onSavePrefs: (prefs: UserPreferences) => Promise<void> | void;
  onChangeLocation?: (loc: {
    label: string;
    latitude: number;
    longitude: number;
    timezone: string;
  }) => void;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onResetOnboarding: () => void;
}

export function SettingsView({
  prefs,
  userEmail,
  authLoading,
  integrations,
  onSavePrefs,
  onChangeLocation,
  onGoogleSignIn,
  onSignOut,
  onResetOnboarding,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<UserPreferences>(prefs);
  const [savedNotice, setSavedNotice] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [permState, setPermState] = useState(getNotificationSupport());

  useEffect(() => {
    setDraft((prev) => ({
      ...prev,
      locationName: prefs.locationName,
      latitude: prefs.latitude,
      longitude: prefs.longitude,
      timezone: prefs.timezone,
    }));
  }, [prefs.locationName, prefs.latitude, prefs.longitude, prefs.timezone]);

  const handleSave = async () => {
    await onSavePrefs({
      ...draft,
      displayName: draft.displayName.trim() || 'Observer',
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const toggleInterest = (interest: string) => {
    setDraft((prev) => {
      const exists = prev.interests.includes(interest);
      const next = exists
        ? prev.interests.filter((i) => i !== interest)
        : prev.interests.length < 10
          ? [...prev.interests, interest]
          : prev.interests;
      return { ...prev, interests: next };
    });
  };

  const toggleCategory = (cat: EventCategory) => {
    setDraft((prev) => {
      const exists = prev.preferredCategories.includes(cat);
      return {
        ...prev,
        preferredCategories: exists
          ? prev.preferredCategories.filter((c) => c !== cat)
          : [...prev.preferredCategories, cat],
      };
    });
  };

  const handleEnableNotifs = async () => {
    const result = await requestBrowserNotificationPermission();
    setPermState(result);
    setDraft((prev) => ({ ...prev, remindersEnabled: result === 'granted' }));
  };

  return (
    <div className="max-w-[920px] mx-auto px-6 md:px-10 pt-12 md:pt-16 pb-24 space-y-14">
      <header className="flex flex-wrap items-end justify-between gap-6 pb-8 border-b border-white/[0.08]">
        <div className="space-y-3">
          <p className="text-[11px] tracking-[0.22em] text-[#B8B3E6]">Preferences</p>
          <h1 className="font-serif text-5xl md:text-6xl text-white leading-none">Settings</h1>
        </div>
        <button
          type="button"
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-2 px-7 min-h-[46px] rounded-full bg-[#F2F4F8] hover:bg-white text-[#05070B] text-sm font-semibold transition-colors"
        >
          {savedNotice ? <Check className="w-4 h-4" /> : null}
          {savedNotice ? 'Saved' : 'Save changes'}
        </button>
      </header>

      {/* Account */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-10 border-b border-white/[0.08]">
        <div className="space-y-1">
          <h2 className="font-serif text-2xl text-white">Backup & sync</h2>
          <p className="text-base text-[#B2B9CC]">
            {userEmail
              ? `Signed in as ${userEmail}. Your saved events and notes stay synced across devices.`
              : 'You can use everything without signing in. Sign in with Google only if you want to save across devices.'}
          </p>
          {authError ? <p className="text-sm text-[#F0CC83]">{authError}</p> : null}
        </div>
        {userEmail ? (
          <button
            type="button"
            onClick={() => void onSignOut()}
            disabled={authLoading}
            className="inline-flex items-center justify-center gap-2 px-5 min-h-[46px] rounded-full border border-white/[0.2] hover:border-white/40 text-sm font-medium text-white whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        ) : (
          <button
            type="button"
            onClick={async () => {
              setAuthError(null);
              try {
                await onGoogleSignIn();
              } catch (err) {
                setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
              }
            }}
            disabled={authLoading}
            className="inline-flex items-center justify-center gap-2 px-5 min-h-[46px] rounded-full border border-white/[0.24] hover:border-[#D4AF6A] text-sm font-medium text-white whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4 text-[#D4AF6A]" />
            Sign in with Google
          </button>
        )}
      </section>

      {/* Location */}
      <section className="space-y-6 pb-10 border-b border-white/[0.08]">
        <h2 className="font-serif text-2xl text-white">Your city & name</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm text-[#B2B9CC] mb-1.5">First name (optional)</label>
            <input
              type="text"
              maxLength={80}
              value={draft.displayName}
              onChange={(e) => setDraft((prev) => ({ ...prev, displayName: e.target.value }))}
              className="w-full bg-[#0A0F1A] border border-white/[0.16] focus:border-[#D4AF6A] rounded-lg px-3.5 min-h-[46px] text-base text-white outline-none"
            />
          </div>
          <div>
            <label className="block text-sm text-[#B2B9CC] mb-1.5">Time zone</label>
            <input
              type="text"
              maxLength={64}
              value={draft.timezone}
              onChange={(e) => setDraft((prev) => ({ ...prev, timezone: e.target.value }))}
              className="w-full bg-[#0A0F1A] border border-white/[0.16] focus:border-[#B8B3E6] rounded-lg px-3.5 min-h-[46px] text-sm font-mono text-white outline-none"
            />
          </div>
        </div>
        <LocationSearch
          currentLocationName={draft.locationName}
          onSelect={(loc) => {
            setDraft((prev) => ({
              ...prev,
              locationName: loc.label,
              latitude: loc.latitude,
              longitude: loc.longitude,
              timezone: loc.timezone,
            }));
            onChangeLocation?.(loc);
          }}
        />
      </section>

      {/* Interests & Depth */}
      <section className="space-y-8 pb-10 border-b border-white/[0.08]">
        <div className="space-y-3">
          <h2 className="font-serif text-2xl text-white">Interests</h2>
          <div className="flex flex-wrap gap-2">
            {INTEREST_OPTIONS.map((interest) => {
              const active = draft.interests.includes(interest);
              return (
                <button
                  key={interest}
                  type="button"
                  onClick={() => toggleInterest(interest)}
                  className={`px-3.5 py-1.5 text-xs border transition-colors ${
                    active
                      ? 'border-[#D4AF6A] text-white bg-[#D4AF6A]/10'
                      : 'border-white/[0.1] text-[#8E96AC] hover:text-white'
                  }`}
                >
                  {interest}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-[11px] tracking-[0.16em] text-[#7D869E]">Preferred categories</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-8 divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
            {ALL_EVENT_CATEGORIES.map((cat) => {
              const active = draft.preferredCategories.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCategory(cat)}
                  className={`py-2.5 text-xs text-left flex items-center justify-between transition-colors ${
                    active ? 'text-white' : 'text-[#6D758B] hover:text-[#C7CDE0]'
                  }`}
                >
                  <span>{EVENT_CATEGORY_META[cat].shortLabel}</span>
                  {active ? <Check className="w-3.5 h-3.5 text-[#D4AF6A]" /> : null}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-[#98A1B8]">Reading level</h3>
          <div className="flex flex-wrap gap-6 text-base">
            {(
              [
                { id: 'beginner', label: 'Simple (Beginner)' },
                { id: 'intermediate', label: 'Balanced' },
                { id: 'advanced', label: 'Detailed' },
              ] as Array<{ id: ExplanationLevel; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, explanationLevel: opt.id }))}
                className={`min-h-[42px] pb-1 transition-colors ${
                  draft.explanationLevel === opt.id
                    ? 'text-white border-b-2 border-[#D4AF6A] font-medium'
                    : 'text-[#98A1B8] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Notifications */}
      <section className="space-y-5 pb-10 border-b border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl text-white">Event alerts</h2>
            <p className="text-sm text-[#B2B9CC] mt-0.5">
              Browser alert status: <span className="text-white">{permState}</span>
            </p>
          </div>
          {permState === 'granted' ? (
            <button
              type="button"
              onClick={() =>
                setDraft((prev) => ({ ...prev, remindersEnabled: !prev.remindersEnabled }))
              }
              className={`inline-flex items-center gap-2 px-5 min-h-[44px] rounded-full text-sm border ${
                draft.remindersEnabled
                  ? 'border-[#D4AF6A] text-[#F0CC83]'
                  : 'border-white/[0.18] text-[#C4CBE0]'
              }`}
            >
              <Bell className="w-4 h-4" />
              {draft.remindersEnabled ? 'Alerts on' : 'Alerts off'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleEnableNotifs()}
              disabled={permState === 'denied' || permState === 'unsupported'}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-full border border-white/[0.2] hover:border-[#D4AF6A] text-sm text-white disabled:opacity-45"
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

        <div className="max-w-xs">
          <label className="block text-sm text-[#B2B9CC] mb-1.5">Remind me before an event</label>
          <select
            value={draft.reminderLeadMinutes}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, reminderLeadMinutes: Number(e.target.value) }))
            }
            className="w-full bg-[#0A0F1A] border border-white/[0.18] rounded-lg px-3 min-h-[46px] text-base text-white outline-none"
          >
            <option value={30}>30 minutes before</option>
            <option value={60}>1 hour before</option>
            <option value={180}>3 hours before</option>
            <option value={1440}>1 day before</option>
          </select>
        </div>
      </section>

      {/* Connected Sources */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-serif text-2xl text-white">Live sky data sources</h2>
          <button
            type="button"
            onClick={onResetOnboarding}
            className="inline-flex items-center gap-2 min-h-[44px] px-3 text-sm text-[#D4AF6A] hover:text-white"
          >
            <RotateCcw className="w-4 h-4" />
            Show welcome guide again
          </button>
        </div>
        <div className="divide-y divide-white/[0.07] border-t border-b border-white/[0.07] text-sm">
          <SourceRow label="Sky position calculator (astronomy-engine)" status="Active" />
          <SourceRow
            label="Local weather & city search (Open-Meteo)"
            status={integrations?.weatherOpenMeteo !== false ? 'Active' : 'Unavailable'}
          />
          <SourceRow
            label="NASA/JPL comet list"
            status={integrations?.jplComets !== false ? 'Active' : 'Unavailable'}
          />
          <SourceRow
            label="Space station live location"
            status={integrations?.issLivePosition !== false ? 'Active' : 'Unavailable'}
          />
          <SourceRow
            label="Ask AI guide"
            status={integrations?.gemini ? 'Configured' : 'Needs setup'}
          />
          <SourceRow
            label="NASA asteroid list"
            status={integrations?.nasaCustomKey ? 'Custom key active' : 'DEMO_KEY'}
          />
          <SourceRow
            label="Space station flyover times"
            status={integrations?.n2yoIssPasses ? 'Configured' : 'Optional'}
          />
        </div>
      </section>
    </div>
  );
}

function SourceRow({ label, status }: { label: string; status: string }) {
  const active =
    status === 'Active' || status === 'Configured' || status === 'Custom key active';
  return (
    <div className="py-3.5 flex items-center justify-between gap-4">
      <span className="text-[#C7CDE0]">{label}</span>
      <span className={`font-mono text-xs ${active ? 'text-[#B8B3E6]' : 'text-[#D4AF6A]'}`}>
        {status}
      </span>
    </div>
  );
}
