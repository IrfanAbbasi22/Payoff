import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { LoanCard } from '../../features/LoanCard';
import { useAppStore } from '../../stores/appStore';
import { Button, EmptyState, Fab, ScrollPage, Segmented, space } from '../../ui';

type Filter = 'active' | 'closed' | 'archived';

export default function LoansScreen() {
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const [filter, setFilter] = useState<Filter>('active');
  const shown = useMemo(
    () =>
      loans
        .filter((l) => l.loan.status === filter)
        .sort((a, b) => b.snapshot.outstanding - a.snapshot.outstanding),
    [loans, filter],
  );
  const counts = useMemo(() => {
    const c = { active: 0, closed: 0, archived: 0 };
    for (const l of loans) c[l.loan.status]++;
    return c;
  }, [loans]);

  return (
    <View style={{ flex: 1 }}>
      <ScrollPage>
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'active', label: `Active (${counts.active})` },
            { value: 'closed', label: `Closed (${counts.closed})` },
            { value: 'archived', label: `Archived (${counts.archived})` },
          ]}
        />
        {shown.length === 0 ? (
          <EmptyState
            icon={filter === 'active' ? 'wallet-outline' : filter === 'closed' ? 'checkmark-done-outline' : 'archive-outline'}
            title={filter === 'active' ? 'No active loans' : filter === 'closed' ? 'No closed loans yet' : 'Nothing archived'}
            body={
              filter === 'active'
                ? 'Add a loan to start tracking EMIs and your progress.'
                : filter === 'closed'
                  ? 'Loans you finish paying off will appear here with their full history.'
                  : 'Archived loans are hidden from the dashboard but keep all their records.'
            }
            action={filter === 'active' ? <Button title="Add a loan" onPress={() => router.push('/loan/new')} /> : undefined}
          />
        ) : (
          <View style={{ gap: space.md }}>
            {shown.map((l) => (
              <LoanCard key={l.loan.id} state={l} asOf={asOf} />
            ))}
          </View>
        )}
      </ScrollPage>
      <Fab onPress={() => router.push('/loan/new')} label="Add loan" />
    </View>
  );
}
