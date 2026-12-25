import type { SqlDb } from '../sql';

export type ThemePreference = 'system' | 'light' | 'dark';
export type DateFormatPreference = 'dd MMM yyyy' | 'dd/MM/yyyy' | 'yyyy-MM-dd';

export interface ReminderSettings {
  enabled: boolean;
  /** Local hour (0-23) reminders fire at. */
  hour: number;
  threeDaysBefore: boolean;
  dayBefore: boolean;
  dueDay: boolean;
  overdue: boolean;
}

/** Google Drive sync on this device. Not synced itself: each device connects separately. */
export interface SyncSettings {
  enabled: boolean;
  account: string | null;
  lastSyncedAt: string | null;
}

export interface AppSettings {
  theme: ThemePreference;
  dateFormat: DateFormatPreference;
  currency: 'INR';
  reminders: ReminderSettings;
  /** ISO timestamp of the last backup the user exported. */
  lastBackupAt: string | null;
  sync: SyncSettings;
  /** The most the user can save in a month (paise), for the savings target preview's warning; null when not set. */
  targetMonthlyCap: number | null;
}

export const DEFAULT_SYNC: SyncSettings = { enabled: false, account: null, lastSyncedAt: null };

export const DEFAULT_REMINDERS: ReminderSettings = {
  enabled: false,
  hour: 9,
  threeDaysBefore: true,
  dayBefore: true,
  dueDay: true,
  overdue: true,
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  dateFormat: 'dd MMM yyyy',
  currency: 'INR',
  reminders: DEFAULT_REMINDERS,
  lastBackupAt: null,
  sync: DEFAULT_SYNC,
  targetMonthlyCap: null,
};

export const settingsRepo = {
  async load(db: SqlDb): Promise<AppSettings> {
    const rows = await db.all<{ key: string; value_json: string }>('SELECT key, value_json FROM app_settings');
    const stored: Record<string, unknown> = {};
    for (const r of rows) {
      try {
        stored[r.key] = JSON.parse(r.value_json) as unknown;
      } catch {
        // Ignore a corrupt value and fall back to the default.
      }
    }
    const merged = { ...DEFAULT_SETTINGS, ...(stored as Partial<AppSettings>) };
    return { ...merged, reminders: { ...DEFAULT_REMINDERS, ...merged.reminders }, sync: { ...DEFAULT_SYNC, ...merged.sync } };
  },

  async set<K extends keyof AppSettings>(db: SqlDb, key: K, value: AppSettings[K]): Promise<void> {
    await db.run(
      'INSERT INTO app_settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json',
      [key, JSON.stringify(value)],
    );
  },
};
