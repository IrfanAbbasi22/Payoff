'use client';

import { useSyncExternalStore } from 'react';

import type { DateFormatPreference, ThemePreference } from '@/lib/db/queries/settings';
import { useExport } from '@/hooks/useExport';
import { fileStamp, pickTextFile, saveFile } from '@/lib/files';
import { formatDate } from '@/utils/format';
import { to } from '@/config/routes';
import { createBackup, parseBackup, restoreBackup, summarizeBackup } from '@/features/settings/services/backupService';
import { isIos, promptInstall, useInstallStore } from '@/lib/pwa/install';
import { Page } from '@/components/layout/Page';
import { notifyLocalChange, useAppStore, useServiceContext } from '@/hooks/useAppStore';
import { useSyncStore } from '@/features/sync/hooks/useSyncStore';
import { Alert, Button, Card, ChipSelect, Divider, KeyValue, ListRow, Row, SectionHeader, Stack, Text, space } from '@/components/ui';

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
  const { status, message, pending, connect, disconnect } = useSyncStore();
  const runSync = useSyncStore((s) => s.sync);
  const busy = status === 'syncing';

  if (status === 'unavailable') {
    return (
      <Card>
        <Text variant="label" color="textMuted">
          Google Drive isn&apos;t set up for this copy of Payoff (no Google client ID was configured when it was built). See the setup guide. Backups below still
          work for moving data between devices.
        </Text>
      </Card>
    );
  }
  if (!sync.enabled) {
    return (
      <Card>
        <Stack gap={space.sm}>
          <Text variant="label" color="textMuted">
            Save your loans to your own Google Drive and use Payoff on your phone and computer. Payoff keeps one private file in a hidden app folder and
            can&apos;t see any of your other files.
          </Text>
          <Text variant="caption" color="textFaint">
            Data already on this device is combined with what&apos;s in Drive; nothing is overwritten.
          </Text>
          {message ? (
            <Text variant="caption" color="danger">
              {message}
            </Text>
          ) : null}
          <Button title="Connect Google Drive" loading={busy} onClick={() => void connect()} />
        </Stack>
      </Card>
    );
  }
  const statusText =
    status === 'syncing'
      ? 'Syncing…'
      : status === 'needs_sign_in'
        ? pending
          ? 'Changes not saved to Drive yet'
          : 'Sign in again to keep syncing'
        : status === 'error'
          ? 'Last sync failed'
          : pending
            ? 'Saving…'
            : sync.lastSyncedAt
              ? `Saved ${timeAgo(sync.lastSyncedAt)}`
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
      <Text variant="caption" color="textFaint" style={{ margin: `${space.sm}px 0` }}>
        Saves to Drive a few seconds after each change, and checks for changes from your other devices whenever Payoff opens. Google sign-in lasts about an
        hour; after that, tap Sync now to continue.
      </Text>
      <Row gap={space.sm}>
        <Button title="Sync now" style={{ flex: 1 }} loading={busy} onClick={() => void runSync(true)} />
        <Button
          title="Disconnect"
          variant="secondary"
          style={{ flex: 1 }}
          onClick={() =>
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

const subscribeNothing = () => () => undefined;

function InstallCard() {
  const prompt = useInstallStore((s) => s.prompt);
  const installed = useInstallStore((s) => s.installed);
  const ios = useSyncExternalStore(subscribeNothing, isIos, () => false);
  if (installed) return null;
  return (
    <>
      <SectionHeader title="Install app" />
      <Card>
        {prompt ? (
          <Stack gap={space.sm}>
            <Text variant="label" color="textMuted">
              Add Payoff to your home screen or desktop. It opens in its own window and works offline.
            </Text>
            <Button title="Install Payoff" onClick={() => void promptInstall()} />
          </Stack>
        ) : ios ? (
          <Text variant="label" color="textMuted">
            In Safari, tap the Share button, then <Text variant="label">Add to Home Screen</Text>. Payoff then opens full screen from its own icon and works offline.
          </Text>
        ) : (
          <Text variant="label" color="textMuted">
            Use your browser&apos;s menu: <Text variant="label">Install app</Text> (Chrome, Edge) or <Text variant="label">Add to Home Screen</Text> (Android).
          </Text>
        )}
      </Card>
    </>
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

  const backup = () =>
    run('backup', async () => {
      const data = await createBackup(ctx);
      await saveFile(`payoff-backup-${fileStamp(new Date())}.json`, JSON.stringify(data), 'application/json');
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
        `Backup from ${formatDate(s.exportedAt.slice(0, 10))}: ${s.loans} loan${s.loans === 1 ? '' : 's'}, ${s.payments} payments, ${s.prepayments} prepayments.\n\nEverything currently in Payoff on this device will be replaced. Export a backup first if unsure.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            style: 'destructive',
            onPress: () =>
              void restoreBackup(ctx, parsed)
                .then(() => reload())
                .then(() => notifyLocalChange())
                .then(() => Alert.alert('Restored', 'Your data has been restored.'))
                .catch((e: unknown) => Alert.alert('Restore failed', `${e instanceof Error ? e.message : String(e)}\n\nNothing was changed.`)),
          },
        ],
      );
    });

  return (
    <Page title="Settings" back={to.more}>
      <SectionHeader title="Google Drive" />
      <SyncCard />

      <InstallCard />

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
      <Card list>
        <ListRow title="Reports and export" subtitle="Monthly outflow, PDF report, CSV files" href={to.reports} />
        <Divider />
        <ListRow title="Prepayment simulator" subtitle="Compare reducing EMI vs tenure" href={to.simulator} />
      </Card>

      <SectionHeader title="Backup file" />
      <Card>
        <KeyValue label="Loans" value={String(loans.length)} />
        <KeyValue label="Payments / prepayments" value={`${payments} / ${prepayments}`} />
        <KeyValue label="Last backup" value={settings.lastBackupAt ? formatDate(settings.lastBackupAt.slice(0, 10)) : 'Never'} />
        <Text variant="caption" color="textMuted" style={{ margin: `${space.sm}px 0` }}>
          An extra copy you keep yourself, separate from Google Drive sync. Restoring one replaces everything on this device.
        </Text>
        <Stack gap={space.sm}>
          <Button title="Back up now" loading={busy === 'backup'} onClick={() => void backup()} />
          <Button title="Restore from backup" variant="secondary" loading={busy === 'restore'} onClick={() => void restore()} />
        </Stack>
      </Card>

      <SectionHeader title="About" />
      <Card>
        <KeyValue label="Payoff" value={process.env.NEXT_PUBLIC_APP_VERSION ? `v${process.env.NEXT_PUBLIC_APP_VERSION}` : '—'} />
        <Text variant="caption" color="textMuted" style={{ marginTop: space.sm }}>
          Your data stays on this device and in your own Google Drive. There is no Payoff server. Figures are calculated from what you enter and are estimates;
          when your lender&apos;s balance differs, the lender&apos;s figure is the one that counts.
        </Text>
      </Card>
    </Page>
  );
}
