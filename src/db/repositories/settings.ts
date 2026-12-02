import type { SqlDb } from '../sql';

export type ThemePreference = 'system' | 'light' | 'dark';
export type DateFormatPreference = 'dd MMM yyyy' | 'dd/MM/yyyy' | 'yyyy-MM-dd';

export interface AppSettings {
  theme: ThemePreference;
  dateFormat: DateFormatPreference;
  currency: 'INR';
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  dateFormat: 'dd MMM yyyy',
  currency: 'INR',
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
    return { ...DEFAULT_SETTINGS, ...(stored as Partial<AppSettings>) };
  },

  async set<K extends keyof AppSettings>(db: SqlDb, key: K, value: AppSettings[K]): Promise<void> {
    await db.run(
      'INSERT INTO app_settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json',
      [key, JSON.stringify(value)],
    );
  },
};
