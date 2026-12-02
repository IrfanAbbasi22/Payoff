import Constants from 'expo-constants';
import { router } from 'expo-router';

import type { DateFormatPreference, ThemePreference } from '../../db/repositories/settings';
import { formatDate } from '../../lib/format';
import { useAppStore } from '../../stores/appStore';
import { Card, ChipSelect, Divider, KeyValue, ListRow, ScrollPage, SectionHeader, Stack, Text, space } from '../../ui';

export default function SettingsScreen() {
  const settings = useAppStore((s) => s.settings);
  const setSetting = useAppStore((s) => s.setSetting);
  const asOf = useAppStore((s) => s.asOf);
  const loans = useAppStore((s) => s.loans);
  const payments = loans.reduce((s, l) => s + l.facts.payments.length, 0);
  return (
    <ScrollPage>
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
        <ListRow title="Prepayment simulator" subtitle="Compare reducing EMI vs tenure" onPress={() => router.push('/simulator')} />
      </Card>

      <SectionHeader title="Your data" />
      <Card>
        <KeyValue label="Loans" value={String(loans.length)} />
        <KeyValue label="Payments recorded" value={String(payments)} />
        <Divider style={{ marginVertical: space.sm }} />
        <Text variant="caption" color="textMuted">
          Everything is stored only on this phone, works offline, and needs no account. Backup, restore and CSV/PDF export arrive in a later update.
        </Text>
      </Card>

      <SectionHeader title="About" />
      <Card>
        <KeyValue label="Payoff" value={`v${Constants.expoConfig?.version ?? '1.0.0'}`} />
        <Text variant="caption" color="textMuted" style={{ marginTop: space.sm }}>
          Figures are calculated from what you enter and are estimates. When your lender's balance differs, the lender's figure is the one that counts.
        </Text>
      </Card>
    </ScrollPage>
  );
}
