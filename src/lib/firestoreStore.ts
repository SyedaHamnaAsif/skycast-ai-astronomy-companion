import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { JournalEntryRecord, SavedEventRecord, UserPreferences } from '../types/skycast';
import { sanitizeId } from './format';

function truncate(str: string, max: number): string {
  return (str ?? '').trim().slice(0, max);
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export async function fetchUserProfile(uid: string): Promise<UserPreferences | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    const rawLat = typeof d.latitude === 'number' ? d.latitude : NaN;
    const rawLon = typeof d.longitude === 'number' ? d.longitude : NaN;
    return {
      displayName: String(d.displayName ?? 'Observer'),
      locationName: typeof d.locationName === 'string' ? d.locationName.trim() : '',
      latitude: Number.isFinite(rawLat) ? rawLat : 0,
      longitude: Number.isFinite(rawLon) ? rawLon : 0,
      timezone: String(d.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone),
      interests: Array.isArray(d.interests) ? d.interests.slice(0, 10).map(String) : [],
      preferredCategories: Array.isArray(d.preferredCategories)
        ? (d.preferredCategories.slice(0, 10) as UserPreferences['preferredCategories'])
        : [],
      explanationLevel:
        d.explanationLevel === 'intermediate' || d.explanationLevel === 'advanced'
          ? d.explanationLevel
          : 'beginner',
      remindersEnabled: Boolean(d.remindersEnabled),
      reminderLeadMinutes: clamp(Number(d.reminderLeadMinutes ?? 60), 0, 10080),
      onboardingCompleted: Boolean(d.onboardingCompleted),
      viewedEventIds: Array.isArray(d.viewedEventIds) ? d.viewedEventIds.slice(0, 50).map(String) : [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function upsertUserProfile(uid: string, prefs: UserPreferences): Promise<void> {
  const path = `users/${uid}`;
  const cleanPayload = {
    displayName: truncate(prefs.displayName, 80) || 'Observer',
    locationName: truncate(prefs.locationName, 120) || 'Unknown Location',
    latitude: clamp(prefs.latitude, -90, 90),
    longitude: clamp(prefs.longitude, -180, 180),
    timezone: truncate(prefs.timezone, 64) || 'UTC',
    interests: prefs.interests.slice(0, 10).map((s) => truncate(String(s), 60)).filter(Boolean),
    preferredCategories: prefs.preferredCategories
      .slice(0, 10)
      .map((s) => truncate(String(s), 40))
      .filter(Boolean),
    explanationLevel: prefs.explanationLevel,
    remindersEnabled: Boolean(prefs.remindersEnabled),
    reminderLeadMinutes: clamp(Math.round(prefs.reminderLeadMinutes), 0, 10080),
    onboardingCompleted: Boolean(prefs.onboardingCompleted),
    viewedEventIds: prefs.viewedEventIds
      .slice(0, 50)
      .map((s) => truncate(String(s), 120))
      .filter(Boolean),
  };

  try {
    const ref = doc(db, 'users', uid);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        userId: uid,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...cleanPayload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchSavedEvents(uid: string): Promise<SavedEventRecord[]> {
  const path = `users/${uid}/savedEvents`;
  try {
    const q = query(collection(db, 'users', uid, 'savedEvents'), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        userId: String(d.userId ?? uid),
        eventId: String(d.eventId ?? docSnap.id),
        eventName: String(d.eventName ?? 'Celestial Event'),
        category: d.category as SavedEventRecord['category'],
        eventDateIso: String(d.eventDateIso ?? ''),
        status: d.status === 'planned' || d.status === 'observed' ? d.status : 'saved',
        notes: String(d.notes ?? ''),
        equipment: String(d.equipment ?? ''),
        observedRating: clamp(Number(d.observedRating ?? 0), 0, 5),
        observedAtIso: String(d.observedAtIso ?? ''),
        reminderMinutesBefore: clamp(Number(d.reminderMinutesBefore ?? -1), -1, 10080),
        reminderFired: Boolean(d.reminderFired),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveEventRecord(uid: string, record: SavedEventRecord): Promise<void> {
  const safeEventId = sanitizeId(record.eventId);
  const path = `users/${uid}/savedEvents/${safeEventId}`;
  const ref = doc(db, 'users', uid, 'savedEvents', safeEventId);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        userId: uid,
        eventId: safeEventId,
        eventName: truncate(record.eventName, 160) || 'Celestial Event',
        category: truncate(record.category, 40) || 'conjunction',
        eventDateIso: truncate(record.eventDateIso, 40) || new Date().toISOString(),
        status: record.status,
        notes: truncate(record.notes, 2000),
        equipment: truncate(record.equipment, 300),
        observedRating: clamp(Math.round(record.observedRating), 0, 5),
        observedAtIso: truncate(record.observedAtIso, 40),
        reminderMinutesBefore: clamp(Math.round(record.reminderMinutesBefore), -1, 10080),
        reminderFired: Boolean(record.reminderFired),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        status: record.status,
        notes: truncate(record.notes, 2000),
        equipment: truncate(record.equipment, 300),
        observedRating: clamp(Math.round(record.observedRating), 0, 5),
        observedAtIso: truncate(record.observedAtIso, 40),
        reminderMinutesBefore: clamp(Math.round(record.reminderMinutesBefore), -1, 10080),
        reminderFired: Boolean(record.reminderFired),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteEventRecord(uid: string, eventId: string): Promise<void> {
  const safeEventId = sanitizeId(eventId);
  const path = `users/${uid}/savedEvents/${safeEventId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'savedEvents', safeEventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchJournalEntries(uid: string): Promise<JournalEntryRecord[]> {
  const path = `users/${uid}/journalEntries`;
  try {
    const q = query(collection(db, 'users', uid, 'journalEntries'), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId ?? uid),
          eventId: String(d.eventId ?? ''),
          title: String(d.title ?? ''),
          body: String(d.body ?? ''),
          observedDateIso: String(d.observedDateIso ?? ''),
          skyCondition: String(d.skyCondition ?? ''),
          locationName: String(d.locationName ?? ''),
        };
      })
      .sort((a, b) => b.observedDateIso.localeCompare(a.observedDateIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveJournalEntry(uid: string, entry: JournalEntryRecord): Promise<void> {
  const safeId = sanitizeId(entry.id);
  const path = `users/${uid}/journalEntries/${safeId}`;
  const ref = doc(db, 'users', uid, 'journalEntries', safeId);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        userId: uid,
        eventId: truncate(entry.eventId, 128),
        title: truncate(entry.title, 140) || 'Observation Entry',
        body: truncate(entry.body, 4000) || ' ',
        observedDateIso: truncate(entry.observedDateIso, 40) || new Date().toISOString(),
        skyCondition: truncate(entry.skyCondition, 80),
        locationName: truncate(entry.locationName, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        eventId: truncate(entry.eventId, 128),
        title: truncate(entry.title, 140) || 'Observation Entry',
        body: truncate(entry.body, 4000) || ' ',
        observedDateIso: truncate(entry.observedDateIso, 40) || new Date().toISOString(),
        skyCondition: truncate(entry.skyCondition, 80),
        locationName: truncate(entry.locationName, 120),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteJournalEntry(uid: string, entryId: string): Promise<void> {
  const safeId = sanitizeId(entryId);
  const path = `users/${uid}/journalEntries/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'journalEntries', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
