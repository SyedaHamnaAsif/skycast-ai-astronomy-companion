import { useState } from 'react';
import { Bell, Plus, Trash2 } from 'lucide-react';
import {
  EVENT_CATEGORY_META,
  type CelestialEvent,
  type JournalEntryRecord,
  type SavedEventRecord,
  type UserPreferences,
} from '../types/skycast';
import { formatLocalDate, formatLocalDateTime } from '../lib/format';
import { formatReminderLead } from '../lib/notifications';

interface PlannerViewProps {
  prefs: UserPreferences;
  events: CelestialEvent[];
  savedEvents: SavedEventRecord[];
  journalEntries: JournalEntryRecord[];
  onOpenEvent: (event: CelestialEvent) => void;
  onUpdateSavedEvent: (record: SavedEventRecord) => void;
  onRemoveSavedEvent: (eventId: string) => void;
  onSaveJournalEntry: (entry: JournalEntryRecord) => void;
  onDeleteJournalEntry: (entryId: string) => void;
}

export function PlannerView({
  prefs,
  events,
  savedEvents,
  journalEntries,
  onOpenEvent,
  onUpdateSavedEvent,
  onRemoveSavedEvent,
  onSaveJournalEntry,
  onDeleteJournalEntry,
}: PlannerViewProps) {
  const [tab, setTab] = useState<'plans' | 'journal'>('plans');
  const [statusFilter, setStatusFilter] = useState<'all' | 'saved' | 'planned' | 'observed'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);

  const [showNewJournal, setShowNewJournal] = useState(false);
  const [jTitle, setJTitle] = useState('');
  const [jBody, setJBody] = useState('');
  const [jSky, setJSky] = useState('');
  const [jEventId, setJEventId] = useState('');

  const filteredSaved = savedEvents.filter((s) =>
    statusFilter === 'all' ? true : s.status === statusFilter
  );

  const handleJournalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jTitle.trim() || !jBody.trim()) return;
    onSaveJournalEntry({
      id: `journal-${Date.now()}`,
      userId: 'local',
      eventId: jEventId,
      title: jTitle.trim(),
      body: jBody.trim(),
      observedDateIso: new Date().toISOString(),
      skyCondition: jSky.trim() || 'Not recorded',
      locationName: prefs.locationName,
    });
    setJTitle('');
    setJBody('');
    setJSky('');
    setJEventId('');
    setShowNewJournal(false);
  };

  return (
    <div className="max-w-[1100px] mx-auto px-6 md:px-10 pt-12 md:pt-16 pb-24 space-y-12">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-white/[0.08]">
        <div className="space-y-2">
          <p className="text-sm font-medium text-[#B8B3E6]">Your sky notes & saved plans</p>
          <h1 className="font-serif text-5xl md:text-6xl text-white leading-none">
            My Journal
          </h1>
        </div>

        <div className="flex items-center gap-7 text-[15px]">
          <button
            type="button"
            onClick={() => setTab('plans')}
            className={`min-h-[44px] pb-1 transition-colors whitespace-nowrap ${
              tab === 'plans'
                ? 'text-white border-b-2 border-[#D4AF6A] font-medium'
                : 'text-[#98A1B8] hover:text-white'
            }`}
          >
            Saved ({savedEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('journal')}
            className={`min-h-[44px] pb-1 transition-colors whitespace-nowrap ${
              tab === 'journal'
                ? 'text-white border-b-2 border-[#D4AF6A] font-medium'
                : 'text-[#98A1B8] hover:text-white'
            }`}
          >
            Notes ({journalEntries.length})
          </button>
        </div>
      </header>

      {tab === 'plans' ? (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center gap-5 text-sm">
            {(['all', 'saved', 'planned', 'observed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[40px] pb-1 capitalize transition-colors ${
                  statusFilter === st
                    ? 'text-white border-b-2 border-[#B8B3E6] font-medium'
                    : 'text-[#98A1B8] hover:text-white'
                }`}
              >
                {st === 'observed' ? 'Seen' : st}
              </button>
            ))}
          </div>

          {filteredSaved.length === 0 ? (
            <div className="py-20 text-center border-t border-white/[0.08] space-y-2">
              <p className="font-serif text-3xl text-white">Nothing saved yet</p>
              <p className="text-base text-[#B2B9CC] max-w-md mx-auto">
                Save any upcoming event from the Calendar to keep reminders and personal notes here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
              {filteredSaved.map((record) => {
                const matchedEvent = events.find((e) => e.id === record.eventId);
                const isEditing = editingId === record.eventId;

                return (
                  <article key={record.eventId} className="py-8 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <p className="text-[11px] tracking-[0.14em] text-[#B8B3E6] flex flex-wrap items-center gap-2">
                          <span>{EVENT_CATEGORY_META[record.category]?.shortLabel ?? record.category}</span>
                          <span aria-hidden="true" className="text-white/25">·</span>
                          <span className="capitalize text-[#D4AF6A]">{record.status}</span>
                          <span aria-hidden="true" className="text-white/25">·</span>
                          <span className="inline-flex items-center gap-1 text-[#8E96AC]">
                            <Bell className="w-3 h-3" />
                            {formatReminderLead(record.reminderMinutesBefore)}
                          </span>
                        </p>
                        <h2 className="font-serif text-3xl text-white">
                          {matchedEvent ? (
                            <button
                              type="button"
                              onClick={() => onOpenEvent(matchedEvent)}
                              className="hover:text-[#D4AF6A] text-left transition-colors"
                            >
                              {record.eventName}
                            </button>
                          ) : (
                            record.eventName
                          )}
                        </h2>
                        <p className="font-mono text-xs text-[#8E96AC] tabular-nums">
                          {formatLocalDateTime(record.eventDateIso, prefs.timezone)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 shrink-0 text-xs">
                        <select
                          aria-label="Observation status"
                          value={record.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value as SavedEventRecord['status'];
                            onUpdateSavedEvent({
                              ...record,
                              status: nextStatus,
                              observedAtIso:
                                nextStatus === 'observed' && !record.observedAtIso
                                  ? new Date().toISOString()
                                  : record.observedAtIso,
                            });
                          }}
                          className="bg-[#05070B] border-b border-white/[0.2] py-1 text-xs text-[#E2E6F0] outline-none focus:border-[#D4AF6A]"
                        >
                          <option value="saved">Saved</option>
                          <option value="planned">Planned</option>
                          <option value="observed">Observed</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setEditingId(isEditing ? null : record.eventId)}
                          className="text-[#B8B3E6] hover:text-white"
                        >
                          {isEditing ? 'Close' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${record.eventName}`}
                          onClick={() => onRemoveSavedEvent(record.eventId)}
                          className="text-[#6D758B] hover:text-[#D4AF6A]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {matchedEvent ? (
                      <p className="text-xs text-[#7D869E] leading-relaxed max-w-[68ch]">
                        {matchedEvent.equipment} {matchedEvent.guidance}
                      </p>
                    ) : null}

                    {isEditing ? (
                      <div className="pt-5 space-y-5 max-w-2xl">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <div>
                            <label className="block text-[11px] text-[#7D869E] mb-1">
                              Equipment
                            </label>
                            <input
                              type="text"
                              maxLength={300}
                              value={record.equipment}
                              onChange={(e) =>
                                onUpdateSavedEvent({ ...record, equipment: e.target.value })
                              }
                              placeholder="Binoculars, tripod, red light..."
                              className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#B8B3E6] py-2 text-sm text-white placeholder:text-[#5B6378] outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#7D869E] mb-1">
                              Reminder lead time
                            </label>
                            <select
                              value={record.reminderMinutesBefore}
                              onChange={(e) =>
                                onUpdateSavedEvent({
                                  ...record,
                                  reminderMinutesBefore: Number(e.target.value),
                                  reminderFired: false,
                                })
                              }
                              className="w-full bg-[#05070B] border-b border-white/[0.16] py-2 text-sm text-[#E2E6F0] outline-none focus:border-[#D4AF6A]"
                            >
                              <option value={-1}>No reminder</option>
                              <option value={30}>30 minutes before</option>
                              <option value={60}>1 hour before</option>
                              <option value={180}>3 hours before</option>
                              <option value={1440}>1 day before</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] text-[#7D869E] mb-1">
                            Personal notes
                          </label>
                          <textarea
                            rows={3}
                            maxLength={2000}
                            value={record.notes}
                            onChange={(e) =>
                              onUpdateSavedEvent({ ...record, notes: e.target.value })
                            }
                            placeholder="Viewing location, horizon clearance, notes..."
                            className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#B8B3E6] py-2 text-sm text-white placeholder:text-[#5B6378] outline-none resize-none"
                          />
                        </div>

                        {record.status === 'observed' ? (
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-[#7D869E]">Rating</span>
                            {[1, 2, 3, 4, 5].map((rating) => (
                              <button
                                key={rating}
                                type="button"
                                onClick={() =>
                                  onUpdateSavedEvent({ ...record, observedRating: rating })
                                }
                                className={`w-7 h-7 text-xs font-mono border transition-colors ${
                                  record.observedRating === rating
                                    ? 'border-[#D4AF6A] text-[#D4AF6A]'
                                    : 'border-white/[0.1] text-[#7D869E] hover:text-white'
                                }`}
                              >
                                {rating}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : record.notes ? (
                      <p className="text-sm text-[#C4CBE0] leading-relaxed max-w-[65ch]">
                        {record.notes}
                      </p>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-[#8E96AC]">
              Record field observations, seeing conditions, and personal reflections.
            </p>
            <button
              type="button"
              onClick={() => setShowNewJournal((s) => !s)}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full border border-white/[0.2] hover:border-[#D4AF6A] text-xs text-white whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New entry
            </button>
          </div>

          {showNewJournal ? (
            <form
              onSubmit={handleJournalSubmit}
              className="py-8 border-t border-b border-white/[0.12] space-y-6 max-w-2xl"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-[11px] text-[#7D869E] mb-1">Title</label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={jTitle}
                    onChange={(e) => setJTitle(e.target.value)}
                    placeholder="Clear winter sky over Orion"
                    className="w-full bg-transparent border-b border-white/[0.18] focus:border-[#D4AF6A] py-2 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#7D869E] mb-1">Sky condition</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={jSky}
                    onChange={(e) => setJSky(e.target.value)}
                    placeholder="Clear, steady seeing"
                    className="w-full bg-transparent border-b border-white/[0.18] focus:border-[#D4AF6A] py-2 text-sm text-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[#7D869E] mb-1">
                  Linked event (optional)
                </label>
                <select
                  value={jEventId}
                  onChange={(e) => setJEventId(e.target.value)}
                  className="w-full bg-[#05070B] border-b border-white/[0.18] py-2 text-sm text-[#E2E6F0] outline-none"
                >
                  <option value="">General session</option>
                  {savedEvents.map((s) => (
                    <option key={s.eventId} value={s.eventId}>
                      {s.eventName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#7D869E] mb-1">Notes</label>
                <textarea
                  required
                  rows={4}
                  maxLength={4000}
                  value={jBody}
                  onChange={(e) => setJBody(e.target.value)}
                  placeholder="Describe what you saw and the optics you used..."
                  className="w-full bg-transparent border-b border-white/[0.18] focus:border-[#D4AF6A] py-2 text-sm text-white outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-5">
                <button
                  type="button"
                  onClick={() => setShowNewJournal(false)}
                  className="text-xs text-[#7D869E] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 rounded-full bg-[#F2F4F8] hover:bg-white text-[#05070B] text-xs font-medium"
                >
                  Save entry
                </button>
              </div>
            </form>
          ) : null}

          {journalEntries.length === 0 ? (
            <div className="py-20 text-center border-t border-white/[0.08] space-y-2">
              <p className="font-serif text-3xl text-white">Your journal is empty</p>
              <p className="text-sm text-[#8E96AC]">
                Begin documenting your nights under the stars.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
              {journalEntries.map((entry) => (
                <article key={entry.id} className="py-8 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-mono text-[11px] text-[#8E96AC] tabular-nums">
                        {formatLocalDate(entry.observedDateIso, prefs.timezone)} ·{' '}
                        {entry.locationName} · {entry.skyCondition}
                      </p>
                      <h3 className="font-serif text-3xl text-white mt-1">{entry.title}</h3>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${entry.title}`}
                      onClick={() => onDeleteJournalEntry(entry.id)}
                      className="text-[#6D758B] hover:text-[#D4AF6A] mt-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[15px] text-[#C4CBE0] leading-[1.75] max-w-[68ch] whitespace-pre-wrap">
                    {entry.body}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
