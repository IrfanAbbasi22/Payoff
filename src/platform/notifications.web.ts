import type { PlannedReminder } from '../lib/reminderPlan';

/** Browser build: EMI reminders stay on the phone, where they are reliable. */
export const remindersSupported = false;

export function configureNotifications(): void {}

export async function notificationPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  return 'denied';
}

export async function requestNotificationPermission(): Promise<boolean> {
  return false;
}

export async function syncReminders(_plan: readonly PlannedReminder[]): Promise<void> {}

export function onReminderTapped(_open: (url: string) => void): () => void {
  return () => undefined;
}
