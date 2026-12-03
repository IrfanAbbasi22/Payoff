import { settingsRepo, type AppSettings } from '@/lib/db/queries/settings';
import type { ServiceContext } from '@/lib/serviceContext';

export function loadSettings(ctx: ServiceContext): Promise<AppSettings> {
  return settingsRepo.load(ctx.db);
}

export function saveSetting<K extends keyof AppSettings>(ctx: ServiceContext, key: K, value: AppSettings[K]): Promise<void> {
  return settingsRepo.set(ctx.db, key, value);
}
