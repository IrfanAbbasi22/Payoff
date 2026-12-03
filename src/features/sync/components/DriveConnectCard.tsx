'use client';

import { useAppStore } from '@/hooks/useAppStore';
import { useSyncStore } from '../hooks/useSyncStore';
import { Button, Callout, Stack, Text } from '@/components/ui';

/**
 * Nudge to connect Google Drive, shown while this device keeps the only copy.
 * `welcome` is the first-run version: connecting on a new device brings the
 * loans over from Drive.
 */
export function DriveConnectCard({ welcome }: { welcome?: boolean }) {
  const enabled = useAppStore((s) => s.settings.sync.enabled);
  const status = useSyncStore((s) => s.status);
  const message = useSyncStore((s) => s.message);
  const connect = useSyncStore((s) => s.connect);
  if (enabled || status === 'unavailable') return null;
  const busy = status === 'syncing';

  if (welcome) {
    return (
      <Stack gap={8} style={{ alignSelf: 'stretch' }}>
        <Button title="Connect Google Drive" variant="secondary" loading={busy} onClick={() => void connect()} />
        <Text variant="caption" color="textFaint" align="center">
          Used Payoff before? Connect the same Google account to bring your loans here.
        </Text>
        {message ? (
          <Text variant="caption" color="danger" align="center">
            {message}
          </Text>
        ) : null}
      </Stack>
    );
  }
  return (
    <Callout tone="warning" title="Only saved on this device" icon="cloud-alert">
      <Stack gap={8}>
        <Text variant="label" color="textMuted">
          Connect Google Drive to keep a copy in your own Drive and use Payoff on your phone and computer.
        </Text>
        {message ? (
          <Text variant="caption" color="danger">
            {message}
          </Text>
        ) : null}
        <Button title="Connect Google Drive" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} loading={busy} onClick={() => void connect()} />
      </Stack>
    </Callout>
  );
}
