import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Switch } from 'react-native';

import type { DateFormatPreference, ReminderSettings, ThemePreference } from '../../db/repositories/settings';
import { useExport } from '../../features/useExport';
import { formatDate } from '../../lib/format';
import { fileStamp, pickTextFile, shareTextFile } from '../../platform/files';
import { remindersSupported, requestNotificationPermission } from '../../platform/notifications';
import { scheduleSync, useSyncStore } from '../../stores/syncStore';
import { createBackup, parseBackup, restoreBackup, summarizeBackup } from '../../services';
import { useAppStore, useServiceContext } from '../../stores/appStore';
import { Button, Card, ChipSelect, Divider, KeyValue, ListRow, Row, ScrollPage, SectionHeader, Stack, Text, space, useColors } from '../../ui';
import { Alert } from '../../platform/alert';

const HOURS = [7, 9, 12, 18, 21];

function hourLabel(h: number): string {
  const suffix = h < 12 ? 'AM' : 'PM';
  return `${h % 12 === 0 ? 12 : h % 12} ${suffix}`;
}

function ToggleRow({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Row justify="space-between" style={{ paddingVertical: space.sm, opacity: disabled ? 0.5 : 1 }}>
      <Stack gap={2} style={{ flex: 1, paddingRight: space.md }}>
        <Text>{label}</Text>
        {hint ? (
          <Text variant="caption" color="textMuted">
            {hint}
          </Text>
        ) : null}
      </Stack>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: c.primary, false: c.borderStrong }}
        accessibilityLabel={label}
      />
    </Row>
  );
}

function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return formatDate(iso.slice(0, 10));
}

function SyncCard() {
  const sync = useAppStore((s) => s.settings.sync);
  const { status, message, connect, disconnect } = useSyncStore();
  const runSync = useSyncStore((s) => s.sync);
  const busy = status === 'syncing';

  if (status === 'unavailable') {
    return (
      <Card>
        <Text variant="label" color="textMuted">
          Sync isn't available in this version of the app (Expo Go, or a build without Google sign-in). Backups below still work for moving data between devices.
        </Text>
      </Card>
    );
  }
  if (!sync.enabled) {
    return (
      <Card>
        <Stack gap={space.sm}>
          <Text variant="label" color="textMuted">
            Keep your phone and computer in step through your own Google Drive. Payoff stores one private file in a hidden app folder and cannot see your other files.
          </Text>
          <Text variant="caption" color="textFaint">
            Data already on this device is combined with what's in Drive; nothing is overwritten.
          </Text>
          {message ? <Text variant="caption" color="danger">{message}</Text> : null}
          <Button title="Connect Google Drive" loading={busy} onPress={() => void connect()} />
        </Stack>
      </Card>
    );
  }
  const statusText =
    status === 'syncing'
      ? 'Syncing…'
      : status === 'needs_sign_in'
        ? 'Sign in again to keep syncing'
        : status === 'error'
          ? 'Last sync failed'
          : sync.lastSyncedAt
            ? `Synced ${timeAgo(sync.lastSyncedAt)}`
            : 'Not synced yet';
  return (
    <Card>
      <KeyValue label="Google account" value={sync.account ?? 'Connected'} />
      <KeyValue label="Status" value={statusText} valueColor={status === 'error' || status === 'needs_sign_in' ? 'warning' : 'text'} />
      {message ? (
        <Text variant="caption" color="textMuted" style={{ marginTop: space.xs }}>
          {message}
        </Text>
      ) : null}
      <Text variant="caption" color="textFaint" style={{ marginVertical: space.sm }}>
        Syncs when the app opens and a few seconds after each change.
      </Text>
      <Row gap={space.sm}>
        <Button title="Sync now" style={{ flex: 1 }} loading={busy} onPress={() => void runSync(true)} />
        <Button
          title="Disconnect"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() =>
            Alert.alert('Disconnect Google Drive?', 'Your data stays on this device and in Drive. This device just stops syncing.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Disconnect', onPress: () => void disconnect() },
            ])
          }
        />
      </Row>
    </Card>
  );
}

export default function SettingsScreen() {
  const settings = useAppStore((s) => s.settings);
  const setSetting = useAppStore((s) => s.setSetting);
  const reload = useAppStore((s) => s.reload);
  const asOf = useAppStore((s) => s.asOf);
  const loans = useAppStore((s) => s.loans);
  const ctx = useServiceContext();
  const { busy, run } = useExport();
  const payments = loans.reduce((s, l) => s + l.facts.payments.length, 0);
  const prepayments = loans.reduce((s, l) => s + l.facts.prepayments.length, 0);
  const r = settings.reminders;

  const setReminders = (patch: Partial<ReminderSettings>) => void setSetting('reminders', { ...r, ...patch });

  const toggleReminders = async (on: boolean) => {
    if (!on) return setReminders({ enabled: false });
    const ok = await requestNotificationPermission().catch(() => false);
    if (!ok) {
      Alert.alert('Notifications are off', 'Allow notifications for Payoff in your phone settings to get EMI reminders.');
      return;
    }
    setReminders({ enabled: true });
  };

  const backup = () =>
    run('backup', async () => {
      const data = await createBackup(ctx);
      await shareTextFile(`payoff-backup-${fileStamp(new Date())}.json`, JSON.stringify(data), 'application/json', 'public.json');
      await setSetting('lastBackupAt', data.exportedAt);
    });

  const restore = () =>
    run('restore', async () => {
      const text = await pickTextFile();
      if (text === null) return;
      const parsed = await parseBackup(ctx, text);
      const s = summarizeBackup(parsed);
      Alert.alert(
        'Replace all data with this backup?',
        `Backup from ${formatDate(s.exportedAt.slice(0, 10))}: ${s.loans} loan${s.loans === 1 ? '' : 's'}, ${s.payments} payments, ${s.prepayments} prepayments.\n\nEverything currently in Payoff on this phone will be replaced. Export a backup first if unsure.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            style: 'destructive',
            onPress: () =>
              void restoreBackup(ctx, parsed)
                .then(() => reload())
                .then(() => scheduleSync(0))
                .then(() => Alert.alert('Restored', 'Your data has been restored.'))
                .catch((e: unknown) => Alert.alert('Restore failed', `${e instanceof Error ? e.message : String(e)}\n\nNothing was changed.`)),
          },
        ],
      );
    });

  return (
    <ScrollPage>
      <SectionHeader title="Sync" />
      <SyncCard />

      <SectionHeader title="EMI reminders" />
      {!remindersSupported ? (
        <Card>
          <Text variant="label" color="textMuted">
            Reminders come from the phone app. Turn them on there under Settings.
          </Text>
        </Card>
      ) : (
      <Card>
        <ToggleRow label="Remind me about EMIs" hint="Local notifications; nothing leaves your phone" value={r.enabled} onChange={(v) => void toggleReminders(v)} />
        <Divider />
        <ToggleRow label="3 days before" value={r.threeDaysBefore} onChange={(v) => setReminders({ threeDaysBefore: v })} disabled={!r.enabled} />
        <ToggleRow label="1 day before" value={r.dayBefore} onChange={(v) => setReminders({ dayBefore: v })} disabled={!r.enabled} />
        <ToggleRow label="On the due date" value={r.dueDay} onChange={(v) => setReminders({ dueDay: v })} disabled={!r.enabled} />
        <ToggleRow label="When overdue" hint="1, 3 and 7 days after the due date" value={r.overdue} onChange={(v) => setReminders({ overdue: v })} disabled={!r.enabled} />
        <Divider style={{ marginVertical: space.sm }} />
        <ChipSelect
          label="Time"
          value={String(r.hour)}
          onChange={(h) => setReminders({ hour: Number(h) })}
          options={HOURS.map((h) => ({ value: String(h), label: hourLabel(h) }))}
        />
        <Text variant="caption" color="textFaint" style={{ marginTop: space.sm }}>
          Reminders stop once you record the EMI as paid. Payoff never marks an EMI paid on its own.
        </Text>
      </Card>
      )}

      <SectionHeader title="Appearance" />
      <Card>
        <ChipSelect<ThemePreference>
          label="Theme"
          value={settings.theme}
          onChange={(v) => void setSetting('theme', v)}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </Card>

      <SectionHeader title="Formats" />
      <Card>
        <Stack gap={space.lg}>
          <ChipSelect label="Currency" value="INR" onChange={() => undefined} options={[{ value: 'INR', label: '₹ Indian Rupee' }]} />
          <ChipSelect<DateFormatPreference>
            label="Date format"
            value={settings.dateFormat}
            onChange={(v) => void setSetting('dateFormat', v)}
            options={(['dd MMM yyyy', 'dd/MM/yyyy', 'yyyy-MM-dd'] as const).map((f) => ({ value: f, label: formatDate(asOf, f) }))}
          />
          <Text variant="caption" color="textFaint">
            Amounts use Indian grouping (₹2,00,000).
          </Text>
        </Stack>
      </Card>

      <SectionHeader title="Tools" />
      <Card padded={false} style={{ paddingHorizontal: space.md }}>
        <ListRow title="Reports and export" subtitle="Monthly outflow, PDF report, CSV files" onPress={() => router.push('/reports')} />
        <Divider />
        <ListRow title="Prepayment simulator" subtitle="Compare reducing EMI vs tenure" onPress={() => router.push('/simulator')} />
      </Card>

      <SectionHeader title="Backup" />
      <Card>
        <KeyValue label="Loans" value={String(loans.length)} />
        <KeyValue label="Payments / prepayments" value={`${payments} / ${prepayments}`} />
        <KeyValue label="Last backup" value={settings.lastBackupAt ? formatDate(settings.lastBackupAt.slice(0, 10)) : 'Never'} />
        <Text variant="caption" color="textMuted" style={{ marginVertical: space.sm }}>
          Data lives only on this phone. Save a backup file to Google Drive, Files or email so you can restore it on a new phone.
        </Text>
        <Stack gap={space.sm}>
          <Button title="Back up now" loading={busy === 'backup'} onPress={() => void backup()} />
          <Button title="Restore from backup" variant="secondary" loading={busy === 'restore'} onPress={() => void restore()} />
        </Stack>
      </Card>

      <SectionHeader title="About" />
      <Card>
        <KeyValue label="Payoff" value={`v${Constants.expoConfig?.version ?? '1.0.0'}`} />
        <Text variant="caption" color="textMuted" style={{ marginTop: space.sm }}>
          Works offline with no account. Figures are calculated from what you enter and are estimates. When your lender's balance differs, the lender's figure is the one that counts.
        </Text>
      </Card>
    </ScrollPage>
  );
}
