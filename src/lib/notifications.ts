export function getNotificationSupport(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  'granted' | 'denied' | 'default' | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function sendBrowserNotification(title: string, body: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    new Notification(title, {
      body,
      tag: `skycast-${title.slice(0, 24)}`,
    });
    return true;
  } catch {
    return false;
  }
}

export function formatReminderLead(minutes: number): string {
  if (minutes < 0) return 'No reminder';
  if (minutes === 0) return 'At event time';
  if (minutes < 60) return `${minutes} min before`;
  if (minutes < 1440) {
    const hrs = Math.round(minutes / 60);
    return `${hrs} ${hrs === 1 ? 'hour' : 'hours'} before`;
  }
  const days = Math.round(minutes / 1440);
  return `${days} ${days === 1 ? 'day' : 'days'} before`;
}
