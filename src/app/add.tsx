import { router } from 'expo-router';

import { useAppStore } from '../stores/appStore';
import { Card, Divider, Icon, ListRow, Screen, space, useColors, type IconName } from '../ui';
import { View } from 'react-native';

function Option({ icon, title, body, onPress, disabled }: { icon: IconName; title: string; body: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <View style={{ opacity: disabled ? 0.5 : 1 }}>
      <ListRow
        onPress={disabled ? undefined : onPress}
        left={
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icon} color="primary" />
          </View>
        }
        title={title}
        subtitle={body}
      />
    </View>
  );
}

export default function AddScreen() {
  const hasActive = useAppStore((s) => s.loans.some((l) => l.loan.status === 'active'));
  const go = (path: '/loan/new' | '/payment/new' | '/prepayment/new' | '/simulator') => {
    router.back();
    router.push(path);
  };
  return (
    <Screen>
      <Card padded={false} style={{ paddingHorizontal: space.md }}>
        <Option icon="add-circle-outline" title="Add a loan" body="Personal loan, credit card EMI, consumer loan" onPress={() => go('/loan/new')} />
        <Divider />
        <Option
          icon="checkmark-circle-outline"
          title="Record an EMI payment"
          body={hasActive ? 'Full or partial payment against an EMI' : 'Add a loan first'}
          onPress={() => go('/payment/new')}
          disabled={!hasActive}
        />
        <Divider />
        <Option
          icon="trending-down-outline"
          title="Record a prepayment"
          body={hasActive ? 'Extra payment toward principal' : 'Add a loan first'}
          onPress={() => go('/prepayment/new')}
          disabled={!hasActive}
        />
        <Divider />
        <Option icon="calculator-outline" title="Prepayment simulator" body="Compare reducing EMI vs tenure" onPress={() => go('/simulator')} />
      </Card>
    </Screen>
  );
}
