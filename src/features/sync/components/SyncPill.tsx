'use client';

import { useSyncExternalStore } from 'react';

import { useAppStore } from '@/hooks/useAppStore';
import { useSyncStore } from '../hooks/useSyncStore';
import { Icon, Spinner, color, type ColorKey, type IconName } from '@/components/ui';

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/**
 * Where the data stands with Google Drive, always one tap from "save now".
 * A tap is also what lets Google hand out a fresh sign-in after the hourly
 * token expires, so "Tap to sync" doubles as "sign in again". Offline, it says
 * so: changes stay on the device until the connection is back.
 * Quiet (no fill) while all is well; filled only when something needs a tap.
 */
export function SyncPill() {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const enabled = useAppStore((s) => s.settings.sync.enabled);
  const status = useSyncStore((s) => s.status);
  const pending = useSyncStore((s) => s.pending);
  const sync = useSyncStore((s) => s.sync);
  if (!enabled || status === 'unavailable' || status === 'off') return null;

  let label: string;
  let icon: IconName | null;
  let fg: ColorKey;
  let bg: ColorKey;
  let quiet = false;
  if (!online) {
    [label, icon, fg, bg, quiet] = [pending ? 'Offline, saved here' : 'Offline', 'cloud', 'textMuted', 'surfaceAlt', true];
  } else if (status === 'syncing') {
    [label, icon, fg, bg, quiet] = ['Syncing', null, 'textMuted', 'surfaceAlt', true];
  } else if (status === 'needs_sign_in') {
    [label, icon, fg, bg] = [pending ? 'Not saved, tap to sync' : 'Tap to sync', 'cloud-alert', 'warning', 'warningSoft'];
  } else if (status === 'error') {
    [label, icon, fg, bg] = ['Sync failed', 'cloud-alert', 'danger', 'dangerSoft'];
  } else if (pending) {
    [label, icon, fg, bg, quiet] = ['Saving', 'cloud-upload', 'textMuted', 'surfaceAlt', true];
  } else {
    [label, icon, fg, bg, quiet] = ['Saved', 'cloud-done', 'textMuted', 'surfaceAlt', true];
  }

  return (
    <button
      type="button"
      className={`sync-pill${quiet ? ' quiet' : ''}`}
      style={{ color: color(fg), background: color(bg) }}
      onClick={() => void sync(true)}
      disabled={status === 'syncing' || !online}
      aria-label={online ? `Google Drive: ${label}. Sync now` : 'Offline. Changes are saved on this device and sync when you are back online.'}
      title="Sync with Google Drive now"
    >
      {icon ? <Icon name={icon} size={18} /> : <Spinner size={12} />}
      {label}
    </button>
  );
}
